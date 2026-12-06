/**
 * LOCAL DEVELOPMENT tools image (C4): build, verify, run, probe, destroy. Never used for production; see docs/architecture/c4-tools-image.md.
 *
 *   scripts/tools-image.sh build [--record-trees]  download every artifact of deploy/tools/tools.lock.json, REFUSE on any sha256 mismatch,
 *                                                  install into $AGENTSMITH_TOOLS_HOME/lock-<lock sha12> (default ~/.cache/agentsmith-tools),
 *                                                  check the installed trees against the lock (reproducibility); --record-trees writes
 *                                                  them into the lock on the FIRST build only (they are null until then)
 *   scripts/tools-image.sh verify                  re-hash every installed byte against the lock; scan the image for credentials
 *   scripts/tools-image.sh path                    print the image directory (for AGENTSMITH_TOOLS_ROOT)
 *   scripts/tools-image.sh run [--src DIR] -- CMD  run one command in the sandbox (no network, non-root, read-only DIR, fresh workspace)
 *   scripts/tools-image.sh destroy                 delete the image and any leftover sandbox cgroup
 *   --lock <path> (any command, before `--`)       use another lock than deploy/tools/tools.lock.json, for an image installed SIDE BY
 *                                                  SIDE (Q-018 wide); that lock must name its own image_root (tools-image-lock.ts)
 *
 * Network is used ONLY by `build` (curl for the lock's URLs, uv for PyPI), with a scrubbed environment: proxy and CA variables only,
 * no token of any kind. The hub image's registry credentials (FLY_API_TOKEN, crane config) are never read.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileSha256, readToolsLock, TOOLS_LOCK_PATH, treeDigest, verifyToolsImage } from "../apps/api/src/engine/tools/tools-image.js";
import "../apps/api/src/engine/tools/tool-host/register.js";
import { runFixed } from "../apps/api/src/engine/tools/run-tool.js";
import { lockArg, sideBySideRefusal } from "./tools-image-lock.js";

const REPO = join(TOOLS_LOCK_PATH, "..", "..", "..");
const cmd = process.argv[2] ?? "";
const flag = (n: string) => process.argv.includes(n);
const LOCK_PATH = lockArg(process.argv.slice(3), process.cwd()) ?? TOOLS_LOCK_PATH;
const { lock, sha256: lockSha } = readToolsLock(LOCK_PATH);
const HOME_DIR = process.env.AGENTSMITH_TOOLS_HOME ?? join(homedir(), ".cache", "agentsmith-tools");
/** the image is named by the lock's INPUTS (every field except the recorded tree digests), so recording them keeps the name */
const imageId = (() => { const raw = JSON.parse(readFileSync(LOCK_PATH, "utf8")); for (const a of raw.artifacts) if ("tree_sha256" in a.install) a.install.tree_sha256 = null; raw.python_packages.install.tree_sha256 = null;
  return createHash("sha256").update(JSON.stringify(raw)).digest("hex").slice(0, 16); })();
// the install path is FIXED by the lock (the virtualenv's tree digest depends on it); AGENTSMITH_TOOLS_HOME is no longer honoured
const ROOT = (lock as unknown as { image_root: string }).image_root;
if (process.env.AGENTSMITH_TOOLS_HOME) { console.error("tools-image: AGENTSMITH_TOOLS_HOME is not supported: the image path is fixed by the lock (image_root)"); process.exit(2); }
void HOME_DIR;
const die = (msg: string, code = 1): never => { console.error(`tools-image: ${msg}`); process.exit(code); };
{ const refusal = sideBySideRefusal(LOCK_PATH, TOOLS_LOCK_PATH, ROOT, (readToolsLock().lock as unknown as { image_root: string }).image_root); if (refusal) die(refusal, 2); }
if (LOCK_PATH !== TOOLS_LOCK_PATH) console.error(`tools-image: lock ${LOCK_PATH} (sha256 ${lockSha.slice(0, 12)}…), image ${ROOT}`);
const NET_ENV = () => { const e: Record<string, string> = { PATH: "/usr/local/bin:/usr/bin:/bin:" + join(homedir(), ".local", "bin"), HOME: mkdtempSync(join(tmpdir(), "tools-build-home-")), LANG: "C.UTF-8" };
  for (const k of ["HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy", "NO_PROXY", "no_proxy", "SSL_CERT_FILE", "CURL_CA_BUNDLE", "REQUESTS_CA_BUNDLE"]) if (process.env[k]) e[k] = process.env[k]!;
  return e; };
const run = (bin: string, args: string[], env: Record<string, string>, cwd = tmpdir()) => {
  const r = spawnSync(bin, args, { env, cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) die(`${bin} ${args.slice(0, 3).join(" ")} failed (${r.status}): ${(r.stderr || r.stdout || String(r.error)).slice(-1500)}`);
  return r.stdout;
};
const chmodTree = (dir: string, mode: "ro" | "rw") => run("chmod", ["-R", mode === "ro" ? "a+rX,a-w" : "u+w", dir], { PATH: "/usr/bin:/bin" });

function build() {
  if (existsSync(join(ROOT, "manifest.json"))) {
    const v = verifyToolsImage(ROOT, LOCK_PATH); if (v.ok) { console.log(`already built and verified: ${ROOT}`); return; }
    die(`${ROOT} exists but does not verify against this lock (${v.reason}); it may be an image of another lock: run destroy first`);
  }
  if (existsSync(ROOT)) { chmodTree(ROOT, "rw"); rmSync(ROOT, { recursive: true, force: true }); } // an incomplete earlier build
  const uv = run("uv", ["--version"], NET_ENV()).trim();
  if (!uv.startsWith(`uv ${lock.build_tools.uv}`)) die(`uv ${lock.build_tools.uv} is required for a reproducible virtualenv; found "${uv}"`);
  const req = join(REPO, lock.python_packages.requirements);
  if (fileSha256(req) !== lock.python_packages.requirements_sha256) die(`checksum mismatch: ${lock.python_packages.requirements} is not the locked requirements file`, 3);
  mkdirSync(ROOT, { recursive: true });
  const dl = mkdtempSync(join(tmpdir(), "tools-download-"));
  const record: Array<{ name: string; version: string; url: string; downloaded_sha256: string; installed: string; bytes: number }> = [];
  try {
    for (const a of lock.artifacts) {
      const f = join(dl, `${a.name}-${a.version}`);
      if (a.kind === "git") { // a pinned git commit: the tag must resolve to the locked commit, and src/ to the locked git tree
        const g = a as unknown as { url: string; ref: string; commit: string; git_tree_src: string; install: { to: string; copy: string[] } };
        console.log(`clone ${a.name} ${g.ref} ${g.url}`);
        run("git", ["clone", "-q", "--depth", "1", "--branch", g.ref, "-c", "advice.detachedHead=false", g.url, f], NET_ENV());
        const head = run("git", ["-C", f, "rev-parse", "HEAD"], NET_ENV()).trim(); const tree = run("git", ["-C", f, "rev-parse", "HEAD:src"], NET_ENV()).trim();
        if (head !== g.commit || tree !== g.git_tree_src) { chmodTree(ROOT, "rw"); rmSync(ROOT, { recursive: true, force: true }); die(`CHECKSUM MISMATCH for ${a.name}: ${g.ref} is commit ${head} / src tree ${tree}, the lock says ${g.commit} / ${g.git_tree_src}; nothing installed`, 3); }
        const to = join(ROOT, g.install.to); mkdirSync(to, { recursive: true });
        for (const c of g.install.copy) cpSync(join(f, c), join(to, c), { recursive: true });
        record.push({ name: a.name, version: a.version, url: `${g.url}@${g.commit}`, downloaded_sha256: `git:${head}`, installed: g.install.to, bytes: 0 });
        continue;
      }
      console.log(`download ${a.name} ${a.version} ${a.url}`);
      run("curl", ["-sSfL", "--proto", "=https", "--proto-redir", "=https", "--max-filesize", String(300 * 1024 * 1024), "-o", f, a.url], NET_ENV());
      const got = fileSha256(f);
      if (got !== a.sha256) { chmodTree(ROOT, "rw"); rmSync(ROOT, { recursive: true, force: true }); die(`CHECKSUM MISMATCH for ${a.name} ${a.version}: downloaded ${got}, lock ${a.sha256}; nothing installed`, 3); }
      const to = join(ROOT, a.install.to);
      if (a.kind === "file") { mkdirSync(join(to, ".."), { recursive: true }); cpSync(f, to); chmodSync(to, 0o555); }
      else if (a.install.member) { const x = mkdtempSync(join(dl, "x-")); run("tar", ["-xzf", f, "-C", x, a.install.member], { PATH: "/usr/bin:/bin" }); mkdirSync(join(to, ".."), { recursive: true }); cpSync(join(x, a.install.member), to); chmodSync(to, 0o555); }
      else { run("tar", ["-xzf", f, "-C", join(to, ".."), "--no-same-owner"], { PATH: "/usr/bin:/bin" }); if (!existsSync(to)) die(`${a.name} archive did not create ${a.install.to}`); }
      if (a.install.sha256 && fileSha256(to) !== a.install.sha256) die(`CHECKSUM MISMATCH for installed ${a.install.to}`, 3);
      record.push({ name: a.name, version: a.version, url: a.url, downloaded_sha256: got, installed: a.install.to, bytes: statSync(f).size });
    }
    const py = lock.artifacts.find((a) => a.name === "python")!; const venv = join(ROOT, lock.python_packages.install.to);
    const env: Record<string, string> = { ...NET_ENV(), UV_CACHE_DIR: mkdtempSync(join(tmpdir(), "tools-uv-cache-")), UV_NO_CONFIG: "1", UV_PYTHON_DOWNLOADS: "never" };
    run("uv", ["venv", "--python", join(ROOT, py.install.to, "bin", "python3"), "--no-project", venv], env);
    run("uv", ["pip", "install", "--python", join(venv, "bin", "python"), "--require-hashes", "--no-deps", "--only-binary", ":all:", "--no-cache", "-r", req], env);
    rmSync(env["UV_CACHE_DIR"]!, { recursive: true, force: true }); rmSync(env["HOME"]!, { recursive: true, force: true });
    // Reproducibility (found 2026-11-29 by the benchvm/3 kit test): eth_abi, eth_rlp and hexbytes each ship a stray top-level
    // site-packages/docs/ directory (documentation, not importable code); which copy survives depends on uv's parallel install order,
    // so the venv tree digest varied between builds. It is removed after install, so the tree no longer depends on install order.
    for (const lib of readdirSync(join(venv, "lib"))) { const d = join(venv, "lib", lib, "site-packages", "docs"); if (existsSync(d)) { console.log(`remove stray ${d}`); rmSync(d, { recursive: true, force: true }); } }
  } finally { rmSync(dl, { recursive: true, force: true }); }
  chmodTree(ROOT, "ro");
  // reproducibility: the installed trees must be exactly the lock's
  const trees: Record<string, string> = {};
  const raw = JSON.parse(readFileSync(LOCK_PATH, "utf8"));
  let changed = false;
  for (const a of raw.artifacts as Array<{ name: string; version: string; install: { to: string; tree_sha256?: string | null } }>) {
    if (a.install.tree_sha256 === undefined) continue;
    const d = treeDigest(join(ROOT, a.install.to)); trees[a.install.to] = d;
    if (a.install.tree_sha256 === null && flag("--record-trees")) { a.install.tree_sha256 = d; changed = true; }
    else if (a.install.tree_sha256 !== d) die(`NOT REPRODUCIBLE: ${a.install.to} tree ${d}, lock ${a.install.tree_sha256}`, 3);
  }
  const vd = treeDigest(join(ROOT, raw.python_packages.install.to)); trees[raw.python_packages.install.to] = vd;
  if (raw.python_packages.install.tree_sha256 === null && flag("--record-trees")) { raw.python_packages.install.tree_sha256 = vd; changed = true; }
  else if (raw.python_packages.install.tree_sha256 !== vd) die(`NOT REPRODUCIBLE: virtualenv tree ${vd}, lock ${raw.python_packages.install.tree_sha256}`, 3);
  if (changed) {
    writeFileSync(LOCK_PATH, JSON.stringify(raw, null, 2) + "\n");
    console.log("recorded the tree digests in the lock (first build): run destroy, then build again, to check that a second build reproduces them");
  }
  const versions = { forge: run(join(ROOT, "bin", "forge"), ["--version"], { PATH: "/usr/bin:/bin", HOME: tmpdir() }).split("\n")[0], slither: run(join(ROOT, "venv", "bin", "slither"), ["--version"], { PATH: "/usr/bin:/bin", HOME: tmpdir(), PYTHONDONTWRITEBYTECODE: "1" }).trim(),
    solc: Object.fromEntries(lock.artifacts.filter((a) => a.name === "solc").map((a) => [a.version, /Version: (\S+)/.exec(run(join(ROOT, a.install.to), ["--version"], { PATH: "/usr/bin:/bin" }))?.[1] ?? "?"])),
    // FUZZ-TOOLS: the invariant fuzzers, when the lock has them (tools.lock.fuzz.json); a lock without them records nothing more
    ...Object.fromEntries(lock.artifacts.filter((a) => a.name === "medusa" || a.name === "echidna").map((a) => [a.name, run(join(ROOT, a.install.to), ["--version"], { PATH: "/usr/bin:/bin", HOME: tmpdir() }).trim().split("\n")[0]])) };
  chmodTree(ROOT, "rw");
  writeFileSync(join(ROOT, "manifest.json"), JSON.stringify({ schema: "agentsmith-tools-image/1", image_id: imageId, lock_sha256: readToolsLock(LOCK_PATH).sha256, built_at: new Date().toISOString(), artifacts: record, trees, versions, note: "the hashes here are informational: verify re-hashes every byte against the lock" }, null, 1) + "\n");
  chmodTree(ROOT, "ro");
  console.log(JSON.stringify({ root: ROOT, versions, trees }, null, 1));
}

/** credentials: no file a credential store would use, and no value of a credential-looking variable of THIS environment in any file */
function secretScan(root: string): string[] {
  const values = Object.entries(process.env).filter(([k, v]) => /TOKEN|SECRET|PASSWORD|PASSWD|API_KEY|PRIVATE|CREDENTIAL|AUTH/i.test(k) && v && v.length >= 12).map(([, v]) => Buffer.from(v!));
  const badNames = /^(\.netrc|\.npmrc|\.pypirc|\.git-credentials|credentials(\.json)?|config\.json|\.dockercfg|id_rsa|id_ed25519|ca-bundle\.crt)$/;
  const found: string[] = []; let files = 0;
  const walk = (d: string) => { for (const n of readdirSync(d)) { const p = join(d, n); const st = statSync(p, { throwIfNoEntry: false }); if (!st) continue;
    if (st.isDirectory()) walk(p); else if (st.isFile()) { files++; if (badNames.test(n)) found.push(`credential-store file name: ${p}`); if (values.length && st.size < 200 * 1024 * 1024) { const b = readFileSync(p); for (const v of values) if (b.includes(v)) found.push(`a credential value of this environment appears in ${p}`); } } } };
  walk(root);
  console.log(`secret scan: ${files} files, ${values.length} credential-looking environment values checked, ${found.length} hits`);
  return found;
}

async function sandboxRun() {
  const i = process.argv.indexOf("--"); if (i < 0) die("usage: run [--src DIR] -- CMD ARGS");
  const srcI = process.argv.indexOf("--src");
  const src = srcI > 0 && srcI < i ? process.argv[srcI + 1]! : mkdtempSync(join(tmpdir(), "tools-empty-src-"));
  const v = verifyToolsImage(ROOT, LOCK_PATH); if (!v.ok) die(`image does not verify: ${v.reason}`);
  const [bin, ...args] = process.argv.slice(i + 1);
  const r = await runFixed(bin!, args, { cwd: src, timeoutMs: Number(process.env.TOOLS_RUN_TIMEOUT_MS ?? 600_000), home: tmpdir(), sandbox: { image: ROOT } });
  process.stdout.write(r.stdout); process.stderr.write(r.stderr);
  console.error(JSON.stringify({ exitCode: r.exitCode, signal: r.signal, timedOut: r.timedOut, spawnError: r.spawnError, durationMs: r.durationMs, sandbox: r.sandbox }));
  process.exitCode = r.exitCode ?? 1;
}

if (cmd === "build") build();
else if (cmd === "verify") {
  const t = Date.now(); const v = verifyToolsImage(ROOT, LOCK_PATH);
  if (!v.ok) { die(`NOT VERIFIED: ${v.reason}`, 3); throw new Error("unreachable"); }
  console.log(`verified ${ROOT} against lock ${lockSha.slice(0, 12)}… in ${Date.now() - t} ms`); for (const m of v.manifest) console.log(`  ${m.name.padEnd(8)} ${m.version.padEnd(8)} ${m.kind.padEnd(4)} ${m.sha256}  (${m.checksum_source})`);
  const hits = secretScan(ROOT); if (hits.length) die(hits.join("\n"), 4);
  const du = spawnSync("du", ["-sb", ROOT], { encoding: "utf8" }).stdout.split("\t")[0]; console.log(`size: ${du} bytes`);
} else if (cmd === "path") console.log(ROOT);
else if (cmd === "run") await sandboxRun();
else if (cmd === "destroy") {
  if (existsSync(ROOT)) { chmodTree(ROOT, "rw"); rmSync(ROOT, { recursive: true, force: true }); console.log(`removed ${ROOT}`); } else console.log(`nothing at ${ROOT}`);
  // leftover per-run cgroups (v1: one per controller; v2: the unified hierarchy); a busy one (processes left) stays and is reported.
  // The cgroups are shared by every image on this machine, so destroying a side-by-side image (--lock) leaves them alone: an idle
  // cgroup may be one the active image's runner has just created and not yet entered.
  if (LOCK_PATH !== TOOLS_LOCK_PATH) console.log("side-by-side image: sandbox cgroups left in place (shared with the active image)");
  else for (const d of ["memory", "pids", "cpu", ""].map((c) => join("/sys/fs/cgroup", c, "agentsmith-tools"))) { if (existsSync(d)) { for (const n of readdirSync(d).filter((x) => x.startsWith("run-"))) { try { rmdirSync(join(d, n)); } catch { console.log(`busy, not removed: ${join(d, n)}`); } } } }
} else die("usage: build [--record-trees] | verify | path | run [--src DIR] -- CMD | destroy, each with an optional --lock <path>", 2);
