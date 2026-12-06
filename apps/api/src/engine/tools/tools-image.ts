import { createHash } from "node:crypto";
import { existsSync, lstatSync, readdirSync, readFileSync, readlinkSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * The pinned LOCAL tools image (C4, docs/architecture/c4-tools-image.md): forge, solc and Slither installed from
 * deploy/tools/tools.lock.json by scripts/tools-image.sh, each artifact checked against the lock's sha256 when downloaded and AGAIN
 * here, before any run, on the installed bytes. This replaces trusting a `--version` string (gap A): a tool is "verified" only when
 * every byte the lock names hashes to the lock's value. Python and the Slither virtualenv are checked as whole trees (every file's
 * path, mode and sha256, every symlink's target), against the digests the lock records.
 *
 * AGENTSMITH_TOOLS_ROOT names an image directory. Nothing here downloads, installs or starts a process.
 */
export const TOOLS_LOCK_PATH = fileURLToPath(new URL("../../../../../deploy/tools/tools.lock.json", import.meta.url));
export const SANDBOX_SCRIPT = fileURLToPath(new URL("../../../../../deploy/tools/sandbox.sh", import.meta.url));
export const TOOLS_ROOT_ENV = "AGENTSMITH_TOOLS_ROOT";

export type LockArtifact = { name: string; version: string; kind: "tar.gz" | "file" | "git"; url: string; sha256: string | null; checksum_source: string;
  /** kind "git": the tag, the commit it must resolve to, and the git tree of src/ */ ref?: string; commit?: string; git_tree_src?: string;
  install: { member?: string; to: string; sha256?: string; tree_sha256?: string | null; copy?: string[] } };
export type ToolsLock = { schema: string; build_tools: { uv: string }; artifacts: LockArtifact[];
  python_packages: { requirements: string; requirements_sha256: string | null; root: string; install: { to: string; tree_sha256: string | null } } };
/** One verified tool, as recorded in every tool output (provenance). */
export type ToolManifestEntry = { name: string; version: string; sha256: string; kind: "file" | "tree"; checksum_source: string };
export type VerifiedTools = { ok: true; root: string; lockSha256: string; slitherBin: string; forgeBin: string; solc: Map<string, string>; manifest: ToolManifestEntry[];
  /** the verified forge-std src directory (stage 4), when the lock has one */ forgeStdSrc?: string;
  /** the verified invariant fuzzers (FUZZ-TOOLS, tools.lock.fuzz.json), when the lock has them */ fuzzers?: { medusa?: string; echidna?: string } };
export type ToolsUnverified = { ok: false; reason: string };

const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
export function readToolsLock(path = TOOLS_LOCK_PATH): { lock: ToolsLock; sha256: string } {
  const raw = readFileSync(path); return { lock: JSON.parse(raw.toString("utf8")) as ToolsLock, sha256: sha(raw) };
}
export const fileSha256 = (p: string) => sha(readFileSync(p));

/** Digest of a directory tree: sorted lines `<path>\t<f|l|d><mode>\t<sha256|link target>`; independent of mtimes and owners. */
export function treeDigest(dir: string): string {
  const lines: string[] = [];
  const walk = (rel: string) => {
    for (const name of readdirSync(join(dir, rel)).sort()) {
      const r = rel ? `${rel}/${name}` : name; const abs = join(dir, r); const st = lstatSync(abs); const mode = (st.mode & 0o7777).toString(8);
      if (st.isSymbolicLink()) lines.push(`${r}\tl\t${readlinkSync(abs)}`);
      else if (st.isDirectory()) { lines.push(`${r}\td${mode}\t-`); walk(r); }
      else if (st.isFile()) lines.push(`${r}\tf${mode}\t${fileSha256(abs)}`);
      else lines.push(`${r}\t?\t-`);
    }
  };
  walk("");
  return sha(lines.join("\n") + "\n");
}

/** Verifies every installed artifact of the image at `root` against the lock. Never trusts the image's own manifest for a hash. */
export function verifyToolsImage(root: string, lockPath = TOOLS_LOCK_PATH): VerifiedTools | ToolsUnverified {
  let lock: ToolsLock; let lockSha: string;
  try { ({ lock, sha256: lockSha } = readToolsLock(lockPath)); } catch (e) { return { ok: false, reason: `tools lock unreadable: ${(e as Error).message}` }; }
  if (!existsSync(root)) return { ok: false, reason: `tools image ${root} does not exist` };
  try {
    const m = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8")) as { lock_sha256?: string };
    if (m.lock_sha256 !== lockSha) return { ok: false, reason: `the image was built from another lock (${String(m.lock_sha256).slice(0, 12)}…), not ${lockSha.slice(0, 12)}…` };
  } catch { return { ok: false, reason: "the image has no readable manifest.json" }; }
  const manifest: ToolManifestEntry[] = []; const solc = new Map<string, string>(); let forgeBin = ""; let forgeStd: string | null = null; const fuzzers: { medusa?: string; echidna?: string } = {};
  for (const a of lock.artifacts) {
    const p = join(root, a.install.to);
    if (a.install.tree_sha256 !== undefined) {
      if (!a.install.tree_sha256) return { ok: false, reason: `the lock records no tree digest for ${a.name} ${a.version}` };
      if (!existsSync(p)) return { ok: false, reason: `${a.name} ${a.version} is not installed` };
      const d = treeDigest(p); if (d !== a.install.tree_sha256) return { ok: false, reason: `checksum mismatch: ${a.name} ${a.version} tree ${d.slice(0, 12)}… is not the lock's ${a.install.tree_sha256.slice(0, 12)}…` };
      manifest.push({ name: a.name, version: a.version, sha256: d, kind: "tree", checksum_source: a.checksum_source.split(":")[0]! });
      if (a.name === "forge-std") forgeStd = join(p, "src");
      continue;
    }
    if (!existsSync(p)) return { ok: false, reason: `${a.name} ${a.version} is not installed` };
    const d = fileSha256(p); if (d !== a.install.sha256) return { ok: false, reason: `checksum mismatch: ${a.name} ${a.version} is ${d.slice(0, 12)}…, the lock says ${String(a.install.sha256).slice(0, 12)}…` };
    manifest.push({ name: a.name, version: a.version, sha256: d, kind: "file", checksum_source: a.checksum_source.split(":")[0]! });
    if (a.name === "solc") solc.set(a.version, p); else if (a.name === "forge") forgeBin = p; else if (a.name === "medusa" || a.name === "echidna") fuzzers[a.name] = p;
  }
  const py = lock.python_packages; const venv = join(root, py.install.to);
  if (!py.install.tree_sha256) return { ok: false, reason: "the lock records no tree digest for the Slither virtualenv" };
  if (!existsSync(venv)) return { ok: false, reason: "the Slither virtualenv is not installed" };
  const vd = treeDigest(venv); if (vd !== py.install.tree_sha256) return { ok: false, reason: `checksum mismatch: Slither virtualenv tree ${vd.slice(0, 12)}… is not the lock's ${py.install.tree_sha256.slice(0, 12)}…` };
  const slitherVersion = /==([0-9.]+)$/.exec(py.root)?.[1] ?? "unknown";
  manifest.push({ name: "slither", version: slitherVersion, sha256: vd, kind: "tree", checksum_source: "published (PyPI sha256, --require-hashes)" });
  if (!forgeBin) return { ok: false, reason: "the lock names no forge" };
  return { ok: true, root, lockSha256: lockSha, slitherBin: join(venv, "bin", "slither"), forgeBin, solc, manifest, ...(forgeStd ? { forgeStdSrc: forgeStd } : {}), ...(Object.keys(fuzzers).length ? { fuzzers } : {}) };
}

/** The verified tools of AGENTSMITH_TOOLS_ROOT, or why there are none. Verified on every call (a few seconds of hashing). */
export function verifiedTools(env: Record<string, string | undefined> = process.env): VerifiedTools | ToolsUnverified {
  const root = env[TOOLS_ROOT_ENV];
  if (!root || !root.trim()) return { ok: false, reason: `${TOOLS_ROOT_ENV} is not set (no verified tools image)` };
  return verifyToolsImage(root.trim());
}

/**
 * How a step obtains its tools. With AGENTSMITH_TOOLS_ROOT the image MUST verify (there is no fallback to env-var binaries: a configured
 * image that fails verification is a refusal); without it, the env-var binaries are used and every output records them as UNVERIFIED.
 */
export function toolSource(env: Record<string, string | undefined>): { mode: "image"; image: VerifiedTools } | { mode: "env" } | { mode: "refused"; reason: string } {
  if (!env[TOOLS_ROOT_ENV]?.trim()) return { mode: "env" };
  const v = verifiedTools(env);
  return v.ok ? { mode: "image", image: v } : { mode: "refused", reason: v.reason };
}

/** The identity of a verified image: sha256 over its verified artifacts (name, version, sha256), sorted by name. A rebuilt image with the
 *  same lock and the same artifact hashes has the same id; any changed artifact changes it. */
export function toolsImageId(v: Pick<VerifiedTools, "manifest" | "lockSha256">): string {
  const rows = [...v.manifest].map((m) => `${m.name}@${m.version}:${m.sha256}`).sort();
  return createHash("sha256").update(JSON.stringify({ lock: v.lockSha256, artifacts: rows })).digest("hex");
}
