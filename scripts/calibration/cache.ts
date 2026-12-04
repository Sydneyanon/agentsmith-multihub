/**
 * Version-keyed cache for the calibration runner (CLAUDE-BRIEF N-14).
 *
 * The brain cycle's caches (scripts/brain-cycle/cells.ts and foundry.ts, both frozen by the stage 3/4/5 preregistrations) key a run by
 * the tools lock, the config and the input only. A change to an engine's code did not invalidate them. This cache, which the calibration
 * runner uses INSTEAD of those files, keys every raw run by:
 *   - the engine id and the engine version string the registry writes into every cell;
 *   - the sha256 of the engine's code: every repository file in the import closure of its entry modules (rules and templates are
 *     TypeScript modules, so they are in the closure), plus any extra rule files named here;
 *   - the version of every npm package the closure imports (from package-lock.json) and the external tools the run uses (name, version,
 *     sha256 from the verified tools image);
 *   - the run configuration;
 *   - the input: a sha256 over the input files and anything else the run reads (for Foundry, the leads).
 * Only raw engine output is cached. Outcomes (detected, missed, false alarm) are recomputed from it on every run, so a change to the
 * class mapping never needs a cache flush.
 *
 * One file per key under the cache directory: an empty directory is a cold cache.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

export const CACHE_SCHEMA = "agentsmith-calibration-cache/1";
export const sha256 = (b: string | Buffer): string => createHash("sha256").update(b).digest("hex");

/** Entry modules (repository-relative) of each engine's code. The closure of their relative imports is hashed. */
export const ENGINE_ROOTS: Readonly<Record<string, readonly string[]>> = {
  structural: ["apps/api/src/analysis/solidity/pipeline.ts"],
  slither: ["apps/api/src/engine/tools/slither.ts", "apps/api/src/engine/capabilities.ts"],
  weirdness: ["apps/api/src/engine/weirdness/rules.ts", "apps/api/src/analysis/solidity/protocol-model.ts", "apps/api/src/analysis/solidity/shared-model.ts"],
  apex: ["scripts/brain-cycle/apex.ts"],
  foundry: ["scripts/brain-cycle/foundry.ts", "apps/api/src/engine/reproduction/registry.ts"],
};
/** The raw-run wrappers the runner calls (frozen); hashed as single files for every engine, since each wraps several engines. */
export const WRAPPERS: readonly string[] = ["scripts/brain-cycle/cells.ts", "scripts/brain-cycle/engines.ts"];

const IMPORT_RE = /(?:import|export)\s[^"'`;]*?from\s*["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)|import\s+["']([^"']+)["']/g;

function resolveModule(fromFile: string, spec: string): string | null {
  const base = resolve(dirname(fromFile), spec);
  const cands = [base, base.replace(/\.js$/, ".ts"), base.replace(/\.mjs$/, ".mts"), base.replace(/\.js$/, ".tsx"), `${base}.ts`, join(base, "index.ts")];
  for (const c of cands) if (existsSync(c) && !c.endsWith("/")) { try { readFileSync(c); return c; } catch { /* a directory */ } }
  return null;
}
const packageOf = (spec: string): string => (spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0]!);

/** Every repository file reachable through relative imports from `roots`, and every npm package imported on the way. */
export function importClosure(repo: string, roots: readonly string[]): { files: string[]; packages: string[]; unresolved: string[] } {
  const seen = new Set<string>(); const packages = new Set<string>(); const unresolved: string[] = [];
  const stack = roots.map((r) => resolve(repo, r));
  for (const r of stack) if (!existsSync(r)) throw new Error(`engine root missing: ${relative(repo, r)}`);
  while (stack.length) {
    const f = stack.pop()!; if (seen.has(f)) continue; seen.add(f);
    if (!/\.(m?ts|tsx)$/.test(f)) continue;
    const text = readFileSync(f, "utf8");
    for (const m of text.matchAll(IMPORT_RE)) {
      const spec = m[1] ?? m[2] ?? m[3]!;
      if (spec.startsWith("node:") || spec.endsWith(".sol")) continue; // a .sol import is Solidity inside a template (forge-std is keyed as a tool)
      if (spec.startsWith(".")) { const t = resolveModule(f, spec); if (t) stack.push(t); else unresolved.push(`${relative(repo, f)} -> ${spec}`); }
      else if (!spec.includes("${")) packages.add(packageOf(spec));
    }
  }
  return { files: [...seen].map((f) => relative(repo, f)).sort(), packages: [...packages].sort(), unresolved: unresolved.sort() };
}

/** Installed versions of the named packages, from package-lock.json (the lock the runner's node_modules came from). */
export function packageVersions(repo: string, names: readonly string[]): Record<string, string> {
  const lock = JSON.parse(readFileSync(join(repo, "package-lock.json"), "utf8")) as { packages?: Record<string, { version?: string }> };
  const out: Record<string, string> = {};
  for (const n of names) out[n] = lock.packages?.[`node_modules/${n}`]?.version ?? "not-in-lock";
  return out;
}

export interface EngineFingerprint { engine: string; code_sha256: string; files: Array<{ path: string; sha256: string }>; packages: Record<string, string> }

/** The sha256 of one engine's code: its closure, the wrappers and the package versions, each listed. */
export function engineFingerprint(repo: string, engine: string, roots: readonly string[] = ENGINE_ROOTS[engine] ?? []): EngineFingerprint {
  if (!roots.length) throw new Error(`no code roots for engine ${engine}`);
  const c = importClosure(repo, roots);
  const paths = [...new Set([...c.files, ...WRAPPERS.filter((w) => existsSync(join(repo, w)))])].sort();
  const files = paths.map((p) => ({ path: p, sha256: sha256(readFileSync(join(repo, p))) }));
  const packages = packageVersions(repo, c.packages);
  const code_sha256 = sha256(JSON.stringify({ files, packages }));
  return { engine, code_sha256, files, packages };
}

export interface KeyParts {
  engine: string;
  engine_version: string;
  code_sha256: string;
  tools: ReadonlyArray<{ name: string; version: string; sha256: string }>;
  config: unknown;
  input_sha256: string;
}
/** The cache key. Every field is part of it; changing any of them changes the key (scripts/calibration/cache.test.ts). */
export function cacheKey(p: KeyParts): string {
  const tools = [...p.tools].map((t) => ({ name: t.name, version: t.version, sha256: t.sha256 })).sort((a, b) => `${a.name}@${a.version}`.localeCompare(`${b.name}@${b.version}`));
  return sha256(JSON.stringify([CACHE_SCHEMA, p.engine, p.engine_version, p.code_sha256, tools, p.config ?? null, p.input_sha256]));
}
/** The input hash: the files a run reads (path and content hash) plus any extra input (Foundry's leads). */
export const inputSha256 = (files: ReadonlyArray<{ path: string; sha256: string }>, extra: unknown = null): string =>
  sha256(JSON.stringify({ files: [...files].sort((a, b) => a.path.localeCompare(b.path)), extra }));

export interface Cache {
  dir: string;
  get<T>(key: string): T | undefined;
  put<T>(key: string, parts: KeyParts, value: T): void;
  stats: { hits: number; misses: number };
}
/** A directory of `<key>.json` files, each holding the key's parts next to the value, so a reader can see what the key covered. */
export function openCache(dir: string): Cache {
  mkdirSync(dir, { recursive: true });
  const stats = { hits: 0, misses: 0 };
  return {
    dir, stats,
    get<T>(key: string): T | undefined {
      const f = join(dir, `${key}.json`);
      if (!existsSync(f)) { stats.misses++; return undefined; }
      const j = JSON.parse(readFileSync(f, "utf8")) as { schema: string; key: string; value: T };
      if (j.schema !== CACHE_SCHEMA || j.key !== key) { stats.misses++; return undefined; }
      stats.hits++; return j.value;
    },
    put<T>(key: string, parts: KeyParts, value: T): void {
      const f = join(dir, `${key}.json`); const tmp = `${f}.tmp`;
      writeFileSync(tmp, JSON.stringify({ schema: CACHE_SCHEMA, key, parts: { ...parts, config: parts.config ?? null }, value })); renameSync(tmp, f);
    },
  };
}
