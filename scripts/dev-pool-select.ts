/**
 * Applies the development pool's selection (eval/dev-pool/POOL.md) and writes eval/dev-pool/pool.json. Then it stops: it never runs
 * the Brain, a hypothesis rule or an experiment. S7 is the only tool run, and it keeps pass/fail and the failure text only.
 *
 *   AGENTSMITH_TOOLS_ROOT=<image> npx tsx scripts/dev-pool-select.ts <work-dir outside this repository>
 *
 * Read-only: clones go to <work-dir> (`git clone --no-checkout`; nothing is checked out, nothing is pushed); file contents are read
 * from git's objects (`git cat-file`). Every repository name passes through `poolHalf` (selection.ts) BEFORE any fetch, and a name in
 * the reserved half is never cloned. Contest findings, judging and report repositories are never fetched.
 *
 * The pure checks are in apps/api/src/brain/forge/selection.ts and unit-tested there; this file is I/O.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseFoundryRemappings, parseGitmodulesFull, parseRemappingsTxt, submoduleRepository } from "../apps/api/src/acquisition/dependencies.js";
import {
  autoLibRemappings, checkCompiler, checkDependencies, checkEnginesCanAnalyse, checkLicence, checkNotACopy, checkNotSeen, checkRealCode, declaredScope, importGraph,
  inScopeProduction, isSealed, s7Remappings, S1_ADMIN_RECORDS, S1_EXCLUDED, candidateCodeIn, poolHalf, poolOrder, repositoryKey, S2_COMPARISON_SET, searchNames, SELECTION_VERSION, sha256Hex, slitherCompileCheck,
  type CheckResult, type ForkInfo, type Remap,
} from "../apps/api/src/brain/forge/selection.js";
import { isSafeRemapping } from "../apps/api/src/engine/tools/slither.js";
import { deriveCompileProfile } from "../apps/api/src/research-compile-profiles.js";
import { verifyToolsImage } from "../apps/api/src/engine/tools/tools-image.js";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const WINDOW_AFTER = "2026-06-30";

/** How the sources were enumerated, and the fork metadata obtained: eval/dev-pool/enumeration.json (a record of this procedure). */
type Enumeration = { orgs: Array<{ org: string; development_half: string[] }>; fork_info: Record<string, ForkInfo> } & Record<string, unknown>;
const ENUMERATION = JSON.parse(readFileSync(join(ROOT, "eval/dev-pool/enumeration.json"), "utf8")) as Enumeration;
const FORK_INFO = ENUMERATION.fork_info;

const git = (dir: string, args: string[], input?: string): string => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", maxBuffer: 512 * 1024 * 1024, ...(input !== undefined ? { input } : {}), stdio: ["pipe", "pipe", "pipe"] });
function cloneOnce(fullName: string, dir: string, blobless: boolean): void {
  const ph = poolHalf(fullName); // refused names throw here, before any fetch
  if (/^(code-423n4|sherlock-audit)\//.test(ph.key) && ph.side !== "development") throw new Error(`refused: ${fullName} is in the reserved half`);
  if (existsSync(join(dir, "HEAD")) || existsSync(join(dir, ".git"))) return;
  mkdirSync(dir, { recursive: true });
  execFileSync("git", ["clone", "-q", "--no-checkout", ...(blobless ? ["--filter=blob:none"] : []), `https://github.com/${ph.key}.git`, dir], { stdio: ["ignore", "pipe", "pipe"] });
}
type Entry = { mode: string; type: string; oid: string; path: string };
const lsTree = (dir: string, rev: string): Entry[] => git(dir, ["ls-tree", "-r", "-z", "--full-tree", rev]).split("\0").filter(Boolean).map((l) => {
  const tab = l.indexOf("\t"); const [mode, type, oid] = l.slice(0, tab).split(" "); return { mode: mode!, type: type!, oid: oid!, path: l.slice(tab + 1) };
});
/** blob contents by object id, in one `cat-file --batch` */
function readBlobs(dir: string, oids: string[]): Map<string, Buffer> {
  const out = new Map<string, Buffer>(); if (!oids.length) return out;
  const buf = execFileSync("git", ["-C", dir, "cat-file", "--batch"], { input: [...new Set(oids)].join("\n") + "\n", maxBuffer: 1024 * 1024 * 1024 });
  let i = 0;
  while (i < buf.length) {
    const nl = buf.indexOf(10, i); const head = buf.subarray(i, nl).toString("utf8").split(" "); i = nl + 1;
    if (head[1] === "missing") continue; const size = Number(head[2]); out.set(head[0]!, buf.subarray(i, i + size)); i += size + 1;
  }
  return out;
}
const isFile = (e: Entry) => e.type === "blob" && (e.mode === "100644" || e.mode === "100755");
const slug = (k: string) => k.replace("/", "__");

const MONTHS: Record<string, string> = { january: "01", february: "02", march: "03", april: "04", may: "05", june: "06", july: "07", august: "08", september: "09", october: "10", november: "11", december: "12" };
/** the contest end from the README (`Ends <Month> <D>, <YYYY>`), else a lower bound, else the name's month */
function contestEnd(dir: string, key: string): { date: string | null; lower_bound: string | null; source: string } {
  let readme = ""; try { readme = git(dir, ["show", "HEAD:README.md"]); } catch { /* none */ }
  const m = /^\s*-?\s*Ends?\s+([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})/m.exec(readme);
  if (m && MONTHS[m[1]!.toLowerCase()]) return { date: `${m[3]}-${MONTHS[m[1]!.toLowerCase()]}-${m[2]!.padStart(2, "0")}`, lower_bound: null, source: "README `Ends` line" };
  const month = /\/(\d{4}-\d{2})-/.exec(key)?.[1] ?? null;
  const last = git(dir, ["log", "-1", "--format=%cs", "--", "README.md"]).trim() || null;
  return { date: null, lower_bound: last, source: `README states no end date; contest month from the name: ${month ?? "none"}; README last changed ${last ?? "never"} (the contest README is final no later than the contest's start, so the end is on or after that day)` };
}

async function main(): Promise<void> {
  const work = process.argv[2]; if (!work) throw new Error("usage: dev-pool-select.ts <work-dir>");
  const W = resolve(work); if (W.startsWith(ROOT + "/") || W === ROOT) throw new Error("the work directory must be outside this repository");
  mkdirSync(W, { recursive: true });
  const toolsRoot = process.env.AGENTSMITH_TOOLS_ROOT?.trim() || join(homedir(), ".cache", "agentsmith-tools", "image");
  const image = verifyToolsImage(toolsRoot); if (!image.ok) throw new Error(`no verified tools image: ${image.reason}`);
  await import("../apps/api/src/engine/tools/tool-host/register.js"); // tool execution in this process only (S7)
  const pinned = [...image.solc.keys()].sort();

  // ---- candidate list: development half, contest end after the window, ordered
  const all = ENUMERATION.orgs.flatMap((o) => o.development_half);
  const listed: Array<{ repository: string; half: string; contest_end: string; end: ReturnType<typeof contestEnd>; in_window: boolean; dir: string }> = [];
  for (const name of all) {
    const ph = poolHalf(name); if (ph.side !== "development") throw new Error(`refused: ${name} is reserved`);
    if (/-(judging|findings)$/.test(ph.key)) continue;
    const dir = join(W, "meta", slug(ph.key)); cloneOnce(ph.key, dir, true);
    const end = contestEnd(dir, ph.key);
    const nameMonth = /\/(\d{4}-\d{2})-/.exec(ph.key)?.[1] ?? "0000-00";
    const effective = end.date ?? (end.lower_bound && end.lower_bound > WINDOW_AFTER ? end.lower_bound : `${nameMonth}-28`);
    listed.push({ repository: ph.key, half: ph.half, contest_end: effective, end, in_window: effective > WINDOW_AFTER, dir });
  }
  const ordered = poolOrder(listed.filter((c) => c.in_window));

  // ---- S1 inputs: this repository's files (sealed and the pool record excluded, never opened)
  const ownPaths = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { cwd: ROOT, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 }).split("\0").filter(Boolean)
    .filter((p) => !isSealed(p) && !S1_EXCLUDED.includes(p) && !p.startsWith("node_modules"));
  const ownFiles = ownPaths.flatMap((p) => { const a = join(ROOT, p); try { const s = statSync(a); if (!s.isFile() || s.size > 64 * 1024 * 1024) return []; return [{ path: p, text: readFileSync(a, "latin1") }]; } catch { return []; } });
  const exposureText = readFileSync(join(ROOT, "eval/exposure.json"), "utf8");
  const used = JSON.parse(readFileSync(join(ROOT, "eval/dev-pool/used.json"), "utf8")) as { used?: Array<{ repository?: string }> };

  // ---- S2 comparison set
  const seen: Array<{ source: string; digests: Map<string, string> }> = [];
  const own = new Map<string, string>(); for (const f of ownPaths.filter((p) => p.endsWith(".sol"))) { try { own.set(sha256Hex(readFileSync(join(ROOT, f))), f); } catch { /* unreadable */ } }
  seen.push({ source: "this repository", digests: own });
  for (const s of S2_COMPARISON_SET.cloned) {
    const dir = join(W, "seen", slug(repositoryKey(s.repository))); cloneOnce(s.repository, dir, false);
    const files = lsTree(dir, s.commit).filter((e) => isFile(e) && e.path.endsWith(".sol")); const blobs = readBlobs(dir, files.map((e) => e.oid));
    seen.push({ source: `${s.repository}@${s.commit.slice(0, 7)}`, digests: new Map(files.map((e) => [sha256Hex(blobs.get(e.oid)!), e.path])) });
  }
  const isSeenRepo = (r: string) => { const k = repositoryKey(r); return S2_COMPARISON_SET.cloned.some((s) => repositoryKey(s.repository) === k) || S2_COMPARISON_SET.not_compared.some((s) => s.repository.includes("/") && !s.repository.includes("*") && repositoryKey(s.repository) === k)
    || exposureText.toLowerCase().includes(k) || (used.used ?? []).some((u) => u.repository && repositoryKey(u.repository) === k); };

  const examined: unknown[] = []; let selected: string | null = null;
  for (const [i, c] of ordered.entries()) {
    const checks: CheckResult[] = []; const facts: Record<string, unknown> = {};
    const dir = join(W, "full", slug(c.repository)); cloneOnce(c.repository, dir, false);
    const head = git(dir, ["rev-parse", "HEAD"]).trim(); const tree = git(dir, ["rev-parse", "HEAD^{tree}"]).trim();
    const entries = lsTree(dir, "HEAD"); const files = entries.filter(isFile); const sol = files.filter((e) => e.path.endsWith(".sol"));
    const solBlobs = readBlobs(dir, sol.map((e) => e.oid)); const text = (p: string) => { const e = files.find((x) => x.path === p); if (!e) return null; const b = solBlobs.get(e.oid) ?? readBlobs(dir, [e.oid]).get(e.oid); return b ? b.toString("utf8") : null; };
    const solDigests = sol.map((e) => ({ path: e.path, sha256: sha256Hex(solBlobs.get(e.oid)!) }));
    facts.head = head; facts.tree = tree; facts.sol_files = sol.length;
    facts.sol_manifest_sha256 = sha256Hex([...solDigests].sort((a, b) => (Buffer.from(a.path) < Buffer.from(b.path) ? -1 : 1)).map((d) => `${d.path}\t${d.sha256}\n`).join(""));

    // S1
    const hits = searchNames(ownFiles, c.repository);
    const candidateSol = sol.map((e) => ({ path: e.path, text: solBlobs.get(e.oid)!.toString("utf8") }));
    const admin = hits.filter((h) => S1_ADMIN_RECORDS.includes(h)).map((h) => { const t = ownFiles.find((f) => f.path === h)!.text; return { path: h, sha256: sha256Hex(Buffer.from(t, "latin1")), codeLines: candidateCodeIn(t, candidateSol) }; });
    checks.push(checkNotSeen(c.repository, { exposureText, used, hits, admin }));
    // S2
    checks.push(checkNotACopy(solDigests, seen, FORK_INFO[c.repository] ?? { fork: null, parent: null, source: null, method: "no fork metadata was obtained" }, isSeenRepo));
    // scope, S3
    const scope = declaredScope(sol.map((e) => e.path), text("README.md"), text("scope.txt"));
    const sp = inScopeProduction(sol.map((e) => e.path), scope);
    const inScope = sp.production.map((p) => ({ path: p, text: text(p) ?? "" }));
    facts.scope = { source: scope?.source ?? "no declared scope: all production files", declared: sp.inScope.length, production: sp.production.length, non_production_excluded: sp.excluded };
    checks.push(checkRealCode(inScope, scope?.source ?? "all production files", sp.excluded));

    // project root: nearest ancestor with foundry.toml or remappings.txt
    const has = new Set(files.map((e) => e.path));
    const rootOf = (p: string) => { let d = posix.dirname(p); for (;;) { const pre = d === "." ? "" : `${d}/`; if (has.has(`${pre}foundry.toml`) || has.has(`${pre}remappings.txt`)) return d === "." ? "" : d; if (d === "." || d === "") return ""; d = posix.dirname(d); } };
    const roots = [...new Set(sp.production.map(rootOf))]; const project = roots.length === 1 ? roots[0]! : "";
    const pre = project ? `${project}/` : ""; facts.project_root = project || "(repository root)"; if (roots.length > 1) facts.project_roots = roots;

    // submodules (read-only), recursively; the universe of paths relative to the repository root
    const universe = new Map<string, { dir: string; oid: string }>(); for (const e of files) universe.set(e.path, { dir, oid: e.oid });
    const fetched: string[] = []; const refusedSubs: string[] = [];
    const addSubmodules = (repoDir: string, rev: string, parentRepo: string, prefix: string, depth: number) => {
      const ents = lsTree(repoDir, rev); const gm = ents.find((e) => e.path === ".gitmodules"); if (!gm) return;
      const decl = parseGitmodulesFull(readBlobs(repoDir, [gm.oid]).get(gm.oid)!.toString("utf8"));
      for (const link of ents.filter((e) => e.mode === "160000")) {
        const d = decl.find((x) => x.path === link.path); const where = `${prefix}${link.path}`;
        if (!d?.url) { refusedSubs.push(`${where}: no url in .gitmodules`); continue; }
        const r = submoduleRepository(d.url, parentRepo); if (!r.ok) { refusedSubs.push(`${where}: ${r.reason}`); continue; }
        let ph; try { ph = poolHalf(r.repository); } catch (e) { refusedSubs.push(`${where}: ${(e as Error).message}`); continue; }
        if (/^(code-423n4|sherlock-audit)\//.test(ph.key) && ph.side !== "development") { refusedSubs.push(`${where}: reserved half, not fetched`); continue; }
        const sdir = join(W, "deps", slug(ph.key));
        try { cloneOnce(ph.key, sdir, false); try { git(sdir, ["cat-file", "-e", `${link.oid}^{commit}`]); } catch { git(sdir, ["fetch", "-q", "origin", link.oid]); } }
        catch (e) { refusedSubs.push(`${where}: ${ph.key}@${link.oid.slice(0, 7)} could not be fetched: ${String((e as Error).message).slice(0, 120)}`); continue; }
        fetched.push(`${where} = ${ph.key}@${link.oid}`);
        for (const e of lsTree(sdir, link.oid).filter(isFile)) universe.set(`${where}/${e.path}`, { dir: sdir, oid: e.oid });
        if (depth < 3) addSubmodules(sdir, link.oid, ph.key, `${where}/`, depth + 1);
      }
    };
    addSubmodules(dir, "HEAD", c.repository, "", 0);
    facts.submodules = { fetched, not_fetched: refusedSubs };
    const cache = new Map<string, string | null>();
    const readAbs = (p: string): string | null => { if (cache.has(p)) return cache.get(p)!; const u = universe.get(p); const t = u ? (readBlobs(u.dir, [u.oid]).get(u.oid)?.toString("utf8") ?? null) : null; cache.set(p, t); return t; };
    const projPaths = [...universe.keys()].filter((p) => p.startsWith(pre)).map((p) => p.slice(pre.length));
    const projSet = new Set(projPaths);
    const declared: Remap[] = [];
    const rt = readAbs(`${pre}remappings.txt`); if (rt) for (const r of parseRemappingsTxt(rt).remappings) declared.push({ context: r.context, prefix: r.prefix, target: r.target, source: "remappings.txt" });
    const ft = readAbs(`${pre}foundry.toml`); if (ft) for (const r of parseFoundryRemappings(ft).remappings) declared.push({ context: r.context, prefix: r.prefix, target: r.target, source: "foundry.toml" });
    const auto = autoLibRemappings(projPaths);
    facts.remappings = { declared: declared.map((r) => `${r.context ? `${r.context}:` : ""}${r.prefix}=${r.target} (${r.source})`), automatic: auto.map((r) => `${r.prefix}=${r.target}`) };
    // S4
    const rel = (p: string) => p.slice(pre.length);
    const g = importGraph(sp.production.map(rel), (p) => readAbs(pre + p), (p) => projSet.has(p), declared, auto);
    checks.push(checkDependencies(g, `${fetched.length} submodule(s) fetched read-only${refusedSubs.length ? `, ${refusedSubs.length} not fetched` : ""}; ${declared.length} declared and ${auto.length} automatic remappings`));
    // S5
    const s5 = checkCompiler(inScope, pinned); facts.solc_admitted = s5.versions; checks.push({ id: s5.id, pass: s5.pass, reason: s5.reason });
    // S6
    const licenceFiles = [...new Set(["", pre])].flatMap((d) => files.filter((e) => e.path.startsWith(d) && !e.path.slice(d.length).includes("/") && /^(LICEN[CS]E|COPYING)(\.[A-Za-z]+)?$/i.test(e.path.slice(d.length))))
      .map((e) => ({ path: e.path, text: readBlobs(dir, [e.oid]).get(e.oid)!.toString("utf8") }));
    checks.push(checkLicence(inScope, licenceFiles));
    // S7: only when S1 to S6 passed (it runs tools); nothing but pass/fail and the failure text is kept
    if (checks.every((x) => x.pass)) {
      const inScopeRel = inScope.map((f) => ({ path: rel(f.path), text: f.text })); const own = new Set(inScopeRel.map((f) => f.path));
      const deps = g.closure.filter((p) => !own.has(p) && p.endsWith(".sol")).map((p) => ({ path: p, text: readAbs(pre + p) ?? "" }));
      const remaps = s7Remappings(declared, auto).filter(isSafeRemapping);
      const prof = deriveCompileProfile({ foundryToml: ft ?? "" });
      const settings = { via_ir: prof.via_ir, optimizer_enabled: prof.optimizer_enabled, optimizer_runs: prof.optimizer_runs, evm_version: prof.evm_version };
      facts.compiler_settings = { source: ft ? `${pre}foundry.toml [profile.default]` : "none (solc defaults)", ...settings };
      const s7 = await checkEnginesCanAnalyse(inScopeRel, deps, remaps, slitherCompileCheck(image), settings);
      checks.push(s7);
    } else checks.push({ id: "S7", pass: false, reason: "not run: an earlier check failed (S7 runs tools only on a candidate that passed S1 to S6)" });
    const pass = checks.every((x) => x.pass);
    examined.push({ order: i + 1, repository: c.repository, hash_half: poolHalf(c.repository).half, contest_end: c.end, ...facts, in_scope_files: inScope.length,
      licences: checks.find((x) => x.id === "S6")?.reason, checks, selected: pass });
    console.log(`[dev-pool] ${i + 1}. ${c.repository}: ${checks.map((x) => `${x.id} ${x.pass ? "pass" : "FAIL"}`).join(", ")}`);
    if (pass) { selected = c.repository; break; }
  }

  const record = {
    schema: "agentsmith-dev-pool/1", rules: "eval/dev-pool/POOL.md", selection_code: { version: SELECTION_VERSION, checks: "apps/api/src/brain/forge/selection.ts", driver: "scripts/dev-pool-select.ts" },
    examined_at: new Date().toISOString().slice(0, 10),
    split: "poolHalf (selection.ts): sha256 of the normalised lowercase owner/repo, first hex digit; 0-7 development",
    enumeration: { ...ENUMERATION, window: `contest end after ${WINDOW_AFTER}`,
      listed: listed.map((c) => ({ repository: c.repository, hash_half: c.half, contest_end: c.end, in_window: c.in_window })) },
    fork_check: "S2 also fails a fork, or a candidate whose parent or source repository is in the reserved half or seen (heldout5 amendment 2, safeguard 2). Method per candidate in its S2 reason.",
    s2_comparison_set: S2_COMPARISON_SET,
    tools: { image: image.root.replace(homedir(), "~"), lock_sha256: image.lockSha256, pinned_solc: pinned },
    s7_note: "S7 runs the structural analyzer's model builder (no specialist, so no lead exists) and Slither in per-file mode; only pass/fail and the failure text are recorded. Slither's detections were never read or stored.",
    candidates: examined,
    selected,
    stop: "Selection only. No Brain rule, hypothesis rule, experiment or measurement was run on any candidate.",
  };
  writeFileSync(join(ROOT, "eval/dev-pool/pool.json"), JSON.stringify(record, null, 1) + "\n");
  console.log(`[dev-pool] selected: ${selected ?? "none"}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(`[dev-pool] ${(e as Error).message}`); process.exit(1); });
