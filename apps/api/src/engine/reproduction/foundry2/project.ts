import { createHash } from "node:crypto";
import { posix } from "node:path";
import { pragmaPredicate, solidityPragmas } from "../../tools/solc-select.js";

/**
 * FOUNDRY/2 (candidate), the project half: everything the compiler is given, decided WITHOUT running anything, so every choice is testable
 * and recorded. The frozen Foundry engine (tools/foundry.ts, run-template.ts, scripts/brain-cycle/foundry.ts) is not edited and does not
 * import this. Why it exists (eval/brief/FOUNDRY-2/README.md): the frozen cycle step hands the compiler ONE file, and even with the
 * import closure as context the frozen `compileTarget` calls solc without `--allow-paths`, picks solc from the target's pragma alone and
 * names every failure `old_solidity_not_compiled`.
 *
 * Given the snapshot's files (paths relative to the snapshot root) and the target file, this module:
 *   1. detects the project layout and its root: the nearest directory above the target holding foundry.toml (Foundry), hardhat.config.*
 *      (Hardhat) or truffle-config.js / truffle.js (Truffle); otherwise "plain", rooted where the target's imports resolve;
 *   2. collects the remappings, explicit first (remappings.txt, foundry.toml `remappings`, the caller's), then the ones Foundry derives
 *      from its lib directories, then, lazily, one per npm package an import names that is present under a node_modules directory at or
 *      above the root (Hardhat/Truffle/npm resolution) or is a workspace package of the same repository (its package.json `name`).
 *      Nothing is fetched: a dependency is used only when its files are in the snapshot;
 *   3. resolves the target's import closure the way solc names source units (relative imports against the importer, then remappings,
 *      longest context and prefix win), and keeps ONLY those files (the build covers what the target needs, nothing else);
 *   4. picks solc from the pinned set: every pragma of every closure file must hold; a version the project config names is tried first,
 *      then the highest; and tells apart "no pinned solc" (the right version exists, the lock lacks it) from a real pragma conflict.
 * Every way to fail is a named abstention with the files and imports concerned.
 */
export const FOUNDRY_ENGINE_2 = "foundry/2" as const;

export type SourceFile = { path: string; content: Buffer };
export type LayoutKind = "foundry" | "hardhat" | "truffle" | "plain";
export type Layout = { kind: LayoutKind; /** project root, relative to the snapshot root ("" = the snapshot root) */ root: string; configFiles: string[]; libs: string[] };
export type RemappingOrigin = "remappings.txt" | "foundry.toml" | "caller" | "foundry-lib" | "node_modules" | "workspace";
export type Remapping = { context: string; prefix: string; target: string; origin: RemappingOrigin };
export type CompilerSettings = { solc: string[]; optimizer: boolean | null; optimizerRuns: number | null; viaIr: boolean | null; evmVersion: string | null; source: string | null };
export type Abstain2Code =
  | "target_missing" | "import_unresolved" | "import_escapes_project" | "no_pragma" | "pragma_unparsed" | "solc_not_pinned" | "pragma_conflict"
  | "compile_error" | "contract_not_found" | "tool_failed" | "timeout";
export type Abstain2 = { code: Abstain2Code; reason: string; details?: unknown };

const norm = (p: string) => { const n = posix.normalize(p.replace(/\\/g, "/")); return n === "." ? "" : n.replace(/^\.\//, ""); };
const dirOf = (p: string) => { const d = posix.dirname(p); return d === "." ? "" : d; };
const join2 = (a: string, b: string) => norm(a ? `${a}/${b}` : b);
const under = (root: string, p: string) => (root ? p === root || p.startsWith(`${root}/`) : true);
const rel = (root: string, p: string) => (root ? p.slice(root.length + 1) : p);
/** `p` (relative to `base`) as a snapshot path, keeping one trailing slash when it had one */
const rebase = (base: string, p: string) => { const slash = p.endsWith("/"); const j = join2(base, p.replace(/\/+$/, "")); return slash && j ? `${j}/` : j; };
const text = (f: SourceFile | undefined) => (f ? f.content.toString("utf8") : "");

// ------------------------------------------------------------------------------------------------ layout
const CONFIGS: Array<{ kind: LayoutKind; names: RegExp }> = [
  { kind: "foundry", names: /^foundry\.toml$/ },
  { kind: "hardhat", names: /^hardhat\.config\.(js|ts|cjs|mjs)$/ },
  { kind: "truffle", names: /^truffle(-config)?\.(js|cjs|ts)$/ },
];
/** directories from the target's own up to the snapshot root, nearest first */
export const ancestors = (path: string): string[] => { const out: string[] = []; let d = dirOf(norm(path)); for (;;) { out.push(d); if (!d) break; d = dirOf(d); } return out; };

export function detectLayout(files: readonly SourceFile[], target: string): Layout {
  const byDir = new Map<string, string[]>();
  for (const f of files) { const p = norm(f.path); const d = dirOf(p); (byDir.get(d) ?? byDir.set(d, []).get(d)!).push(posix.basename(p)); }
  for (const d of ancestors(target)) {
    const names = byDir.get(d) ?? [];
    for (const c of CONFIGS) {
      const hit = names.filter((n) => c.names.test(n)).sort();
      if (hit.length) {
        const configFiles = hit.map((n) => join2(d, n));
        const libs = c.kind === "foundry" ? foundryLibs(text(files.find((f) => norm(f.path) === join2(d, "foundry.toml")))) : [];
        return { kind: c.kind, root: d, configFiles, libs };
      }
    }
  }
  return { kind: "plain", root: "", configFiles: [], libs: [] };
}

// ------------------------------------------------------------------------------------------------ config readers (no code is executed)
/** the [profile.default] section of a foundry.toml (or the whole file when it has no sections), as raw `key = value` lines */
function foundryDefault(toml: string): Map<string, string> {
  const out = new Map<string, string>(); let section: string | null = null; let buf = ""; let key = "";
  for (const raw of toml.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    if (key) { buf += ` ${line}`; if (/\]\s*$/.test(line)) { out.set(key, buf.trim()); key = ""; buf = ""; } continue; }
    const s = /^\[([^\]]+)\]$/.exec(line); if (s) { section = s[1]!.trim(); continue; }
    if (section !== null && section !== "profile.default" && section !== "default") continue;
    const kv = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line); if (!kv) continue;
    if (/^\[/.test(kv[2]!) && !/\]\s*$/.test(kv[2]!)) { key = kv[1]!; buf = kv[2]!; continue; }
    out.set(kv[1]!, kv[2]!.trim());
  }
  return out;
}
const tomlStrings = (v: string | undefined): string[] => (v ? [...v.matchAll(/"([^"]*)"|'([^']*)'/g)].map((m) => (m[1] ?? m[2] ?? "").trim()).filter(Boolean) : []);
const tomlString = (v: string | undefined): string | null => tomlStrings(v)[0] ?? null;
function foundryLibs(toml: string): string[] { const v = foundryDefault(toml).get("libs"); const l = tomlStrings(v); return l.length ? l.map(norm) : ["lib"]; }

/** One remapping line (`[context:]prefix=target`), or null. */
export function parseRemapping(line: string, origin: RemappingOrigin): Remapping | null {
  const l = line.trim(); if (!l || l.startsWith("#")) return null;
  const eq = l.indexOf("="); if (eq <= 0) return null;
  const left = l.slice(0, eq); const target = l.slice(eq + 1).trim(); const colon = left.indexOf(":");
  const context = colon >= 0 ? left.slice(0, colon).trim() : ""; const prefix = (colon >= 0 ? left.slice(colon + 1) : left).trim();
  if (!prefix || !target) return null;
  return { context, prefix, target, origin };
}

/** compiler settings a project config states; Hardhat/Truffle configs are JavaScript and are READ (simple literals), never executed */
export function configSettings(files: readonly SourceFile[], layout: Layout): CompilerSettings {
  const none: CompilerSettings = { solc: [], optimizer: null, optimizerRuns: null, viaIr: null, evmVersion: null, source: null };
  const cfg = layout.configFiles[0]; if (!cfg) return none;
  const t = text(files.find((f) => norm(f.path) === cfg));
  if (layout.kind === "foundry") {
    const m = foundryDefault(t); const bool = (k: string) => (m.has(k) ? m.get(k) === "true" : null);
    const solc = tomlString(m.get("solc_version") ?? m.get("solc")); const runs = m.get("optimizer_runs");
    return { solc: solc && /^\d+\.\d+\.\d+$/.test(solc) ? [solc] : [], optimizer: bool("optimizer"), optimizerRuns: runs && /^\d+$/.test(runs) ? Number(runs) : null, viaIr: bool("via_ir"), evmVersion: tomlString(m.get("evm_version")), source: cfg };
  }
  const code = t.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:])\/\/[^\n]*/g, "$1");
  const solc = [...new Set([...code.matchAll(/\bversion\s*:\s*["'](\d+\.\d+\.\d+)["']/g)].map((x) => x[1]!))];
  const opt = /\boptimizer\s*:\s*\{[^}]*?\benabled\s*:\s*(true|false)/.exec(code); const runs = /\boptimizer\s*:\s*\{[^}]*?\bruns\s*:\s*(\d+)/.exec(code);
  const via = /\bviaIR\s*:\s*(true|false)/.exec(code); const evm = /\bevmVersion\s*:\s*["']([a-z]+)["']/.exec(code);
  return { solc, optimizer: opt ? opt[1] === "true" : null, optimizerRuns: runs ? Number(runs[1]) : null, viaIr: via ? via[1] === "true" : null, evmVersion: evm ? evm[1]! : null, source: cfg };
}

/**
 * The project's remappings, in snapshot paths: explicit ones (remappings.txt, foundry.toml, then the caller's), then Foundry's lib
 * auto-remappings (`<name>/` -> `<lib>/<name>/src/` when it exists, else `<lib>/<name>/`; a library's own remappings.txt, rebased).
 * A remapping whose prefix is already taken keeps the earlier one (an explicit remapping beats an inferred one).
 */
export function projectRemappings(files: readonly SourceFile[], layout: Layout, caller: readonly string[] = []): Remapping[] {
  const paths = new Set(files.map((f) => norm(f.path)));
  const dirs = new Set<string>(); for (const p of paths) for (const d of ancestors(p)) dirs.add(d);
  const out: Remapping[] = []; const seen = new Set<string>();
  const add = (r: Remapping | null, base: string) => {
    if (!r) return; const k = `${r.context}\u0000${r.prefix}`; if (seen.has(k)) return; seen.add(k);
    out.push({ ...r, context: r.context ? rebase(base, r.context) : "", target: rebase(base, r.target) });
  };
  const root = layout.root;
  const rtxt = text(files.find((f) => norm(f.path) === join2(root, "remappings.txt")));
  for (const l of rtxt.split(/\r?\n/)) add(parseRemapping(l, "remappings.txt"), root);
  if (layout.kind === "foundry") { const t = text(files.find((f) => norm(f.path) === join2(root, "foundry.toml"))); for (const s of tomlStrings(foundryDefault(t).get("remappings"))) add(parseRemapping(s, "foundry.toml"), root); }
  for (const s of caller) add(parseRemapping(s, "caller"), "");
  // Foundry lib auto-remappings; also for a plain layout with a lib/ directory at its root (a Foundry repository whose foundry.toml is absent)
  const libDirs = layout.kind === "foundry" ? layout.libs : layout.kind === "plain" && dirs.has(join2(root, "lib")) ? ["lib"] : [];
  if (libDirs.length) {
    const walkLib = (libDir: string, depth: number) => {
      if (depth > 3) return;
      const names = [...new Set([...dirs].filter((d) => dirOf(d) === libDir && d !== libDir).map((d) => posix.basename(d)))].sort();
      for (const n of names) {
        const base = join2(libDir, n);
        const lr = text(files.find((f) => norm(f.path) === join2(base, "remappings.txt")));
        for (const l of lr.split(/\r?\n/)) add(parseRemapping(l, "foundry-lib"), base);
        add({ context: "", prefix: `${n}/`, target: dirs.has(join2(base, "src")) ? `${join2(base, "src")}/` : `${base}/`, origin: "foundry-lib" }, "");
        walkLib(join2(base, "lib"), depth + 1);
      }
    };
    for (const l of libDirs) walkLib(join2(root, l), 0);
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ imports
/** every import path of a Solidity source (comments and other string literals ignored) */
export function importsOf(source: string): string[] {
  const s = source.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/[^\n]*/g, " ");
  return [...s.matchAll(/\bimport\s+(?:[^"';]*?\bfrom\s+)?["']([^"']+)["']\s*(?:as\s+[A-Za-z_$][\w$]*\s*)?;/g)].map((m) => m[1]!);
}

/** solc's lookup of one import, in SOURCE-UNIT space: relative imports against the importer first, then the best remapping. */
export function applyRemappings(unit: string, importer: string, remaps: readonly Remapping[]): { unit: string; remapping: Remapping | null } {
  let best: Remapping | null = null;
  for (const r of remaps) {
    if (r.context && !importer.startsWith(r.context)) continue;
    if (!unit.startsWith(r.prefix)) continue;
    if (!best || r.context.length > best.context.length || (r.context.length === best.context.length && r.prefix.length > best.prefix.length)) best = r;
  }
  return best ? { unit: best.target + unit.slice(best.prefix.length), remapping: best } : { unit, remapping: null };
}
const isRelative = (p: string) => p.startsWith("./") || p.startsWith("../");
/** `@scope/pkg/...` -> `@scope/pkg`, `pkg/...` -> `pkg` */
export const packageOf = (p: string): string | null => { const s = p.split("/"); if (s.length < 2) return null; return s[0]!.startsWith("@") ? (s.length >= 3 ? `${s[0]}/${s[1]}` : null) : s[0]!; };

export type ClosureEntry = { unit: string; path: string; sha256: string };
export type Closure = { ok: true; layout: Layout; root: string; units: ClosureEntry[]; remappings: Remapping[]; edges: number; caseFolded: Array<{ import: string; unit: string; path: string }> };
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");

/**
 * The import closure of `target`, with source-unit names relative to the project root (the names the project's own build uses). Units
 * outside the root (a node_modules hoisted above it) are named `__outside__/<snapshot path>` and their remappings rebased to match.
 * A plain layout with no config is rooted at the first directory, from the snapshot root down to the target's, where every import
 * resolves (so `contracts/x.sol`-style imports of a project kept in a sub-directory work); failing that, the snapshot root's reasons.
 */
export function resolveClosure(files: readonly SourceFile[], target: string, opts: { callerRemappings?: readonly string[] } = {}): Closure | { ok: false; abstain: Abstain2 } {
  const t = norm(target);
  const byPath = new Map(files.map((f) => [norm(f.path), f] as const));
  if (!byPath.has(t)) return { ok: false, abstain: { code: "target_missing", reason: `${target} is not in the snapshot` } };
  const layout = detectLayout(files, t);
  if (layout.kind !== "plain") return closureAt(byPath, files, t, layout, opts.callerRemappings ?? []);
  let first: Closure | { ok: false; abstain: Abstain2 } | null = null;
  for (const root of [...ancestors(t)].reverse()) { // the snapshot root first, then deeper
    const r = closureAt(byPath, files, t, { ...layout, root }, opts.callerRemappings ?? []);
    if (r.ok) return r;
    first ??= r;
  }
  return first!;
}

function closureAt(byPath: Map<string, SourceFile>, files: readonly SourceFile[], target: string, layout: Layout, caller: readonly string[]): Closure | { ok: false; abstain: Abstain2 } {
  const root = layout.root;
  // snapshot path <-> unit name
  const unitOf = (p: string) => (under(root, p) ? rel(root, p) : `__outside__/${p}`);
  const pathOf = (u: string) => (u.startsWith("__outside__/") ? u.slice("__outside__/".length) : join2(root, u));
  const lower = new Map<string, string[]>(); for (const p of byPath.keys()) { const k = p.toLowerCase(); (lower.get(k) ?? lower.set(k, []).get(k)!).push(p); }
  const remaps = projectRemappings(files, layout, caller).map((r) => ({ ...r, context: r.context ? unitOf(r.context.replace(/\/$/, "")) + (r.context.endsWith("/") ? "/" : "") : "", target: unitOf(r.target.replace(/\/$/, "")) + (r.target.endsWith("/") ? "/" : "") }));
  const used = new Set<Remapping>(); const units = new Map<string, string>(); const unresolved: Array<{ from: string; import: string; tried: string }> = [];
  const escapes: Array<{ from: string; import: string }> = []; const caseFolded: Closure["caseFolded"] = []; let edges = 0;
  const nodeDirs = ancestors(join2(root, "x")).map((d) => join2(d, "node_modules")); // node_modules at the root and above
  const dirSet = new Set<string>(); for (const p of byPath.keys()) for (const d of ancestors(p)) dirSet.add(d);
  // npm/yarn workspaces: a package of the same repository, named by its package.json (what the workspace symlink in node_modules points to)
  const workspace = new Map<string, string>();
  for (const [p, f] of byPath) if (posix.basename(p) === "package.json" && !p.split("/").includes("node_modules")) { try { const n = (JSON.parse(f.content.toString("utf8")) as { name?: unknown }).name; if (typeof n === "string" && !workspace.has(n)) workspace.set(n, dirOf(p)); } catch { /* not JSON: ignored */ } }
  const queue = [unitOf(target)]; units.set(unitOf(target), target);
  while (queue.length) {
    const u = queue.shift()!; const src = text(byPath.get(units.get(u)!));
    for (const imp of importsOf(src)) {
      edges++;
      let name = isRelative(imp) ? posix.normalize(posix.join(dirOf(u), imp)) : imp;
      if (name.startsWith("../")) { escapes.push({ from: u, import: imp }); continue; }
      let r = applyRemappings(name, u, remaps);
      if (!r.remapping && !isRelative(imp) && !byPath.has(pathOf(name))) {
        const pkg = packageOf(name); const dir = pkg ? nodeDirs.find((d) => dirSet.has(join2(d, pkg))) : undefined;
        const ws = pkg && !dir ? workspace.get(pkg) || null : null; // a package.json at the snapshot root never stands for an import prefix
        if (pkg && (dir || ws)) { const nr: Remapping = { context: "", prefix: `${pkg}/`, target: `${unitOf(dir ? join2(dir, pkg) : ws!)}/`, origin: dir ? "node_modules" : "workspace" }; remaps.push(nr); r = applyRemappings(name, u, remaps); }
      }
      if (r.remapping) used.add(r.remapping);
      name = norm(r.unit);
      if (units.has(name)) continue;
      let p = pathOf(name);
      if (!byPath.has(p)) {
        const alt = lower.get(p.toLowerCase());
        if (alt && alt.length === 1) { caseFolded.push({ import: imp, unit: name, path: alt[0]! }); p = alt[0]!; }
        else { unresolved.push({ from: u, import: imp, tried: p }); continue; }
      }
      units.set(name, p); queue.push(name);
    }
  }
  if (escapes.length) return { ok: false, abstain: { code: "import_escapes_project", reason: `${escapes.length} import(s) climb above the project root ${root || "(snapshot root)"}: ${escapes.slice(0, 3).map((e) => `${e.from} -> ${e.import}`).join("; ")}`, details: escapes } };
  if (unresolved.length) return { ok: false, abstain: { code: "import_unresolved", reason: `${unresolved.length} import(s) not in the snapshot (no network install is attempted): ${unresolved.slice(0, 3).map((e) => `${e.from} -> ${e.import}`).join("; ")}`, details: unresolved } };
  const entries = [...units].map(([unit, path]) => ({ unit, path, sha256: sha(byPath.get(path)!.content) })).sort((a, b) => (a.unit < b.unit ? -1 : a.unit > b.unit ? 1 : 0));
  return { ok: true, layout, root, units: entries, remappings: remaps.filter((r) => used.has(r)), edges, caseFolded };
}

// ------------------------------------------------------------------------------------------------ solc
type V = [number, number, number];
const parseV = (s: string): V | null => { const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(s); return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null; };
const cmpV = (a: V, b: V) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
/** every released solc version this module knows of (0.4.0 to 0.8.33), to tell "not pinned" from "no version at all" */
export const RELEASED_SOLC: readonly string[] = [[4, 26], [5, 17], [6, 12], [7, 6], [8, 33]].flatMap(([mi, last]) => Array.from({ length: last! + 1 }, (_, p) => `0.${mi}.${p}`));

export type SolcPlan = { ok: true; candidates: string[]; preferred: string | null; pragmas: Array<{ unit: string; pragmas: string[] }> } | { ok: false; abstain: Abstain2 };
/** solc for the whole closure: the pinned versions every closure file's pragmas allow; the project's configured version first, then highest */
export function planSolc(sources: ReadonlyArray<{ unit: string; text: string }>, pinned: readonly string[], configured: readonly string[] = []): SolcPlan {
  const pragmas = sources.map((s) => ({ unit: s.unit, pragmas: solidityPragmas(s.text) })).filter((p) => p.pragmas.length);
  if (!pragmas.length) return { ok: false, abstain: { code: "no_pragma", reason: "no file of the closure has `pragma solidity`: the compiler version cannot be determined, and none is guessed" } };
  const preds: Array<{ unit: string; pragma: string; p: (v: V) => boolean }> = [];
  for (const f of pragmas) for (const pr of f.pragmas) { const p = pragmaPredicate(pr); if (!p) return { ok: false, abstain: { code: "pragma_unparsed", reason: `${f.unit}: pragma not understood: ${pr.slice(0, 120)}` } }; preds.push({ unit: f.unit, pragma: pr, p }); }
  const allow = (s: string) => { const v = parseV(s); return v !== null && preds.every((x) => x.p(v)); };
  const ok = pinned.filter(allow).sort((a, b) => cmpV(parseV(b)!, parseV(a)!));
  if (!ok.length) {
    const released = RELEASED_SOLC.filter(allow);
    if (released.length) return { ok: false, abstain: { code: "solc_not_pinned", reason: `the closure needs solc ${released.length > 4 ? `${released[0]} .. ${released[released.length - 1]}` : released.join(", ")}, which the locked tool set does not pin`, details: { needs: released, pragmas } } };
    // a real conflict: name the first pair of files with no common version
    const units = [...new Set(preds.map((x) => x.unit))];
    let pair: [string, string] | null = null;
    outer: for (let i = 0; i < units.length; i++) for (let j = i; j < units.length; j++) {
      const ps = preds.filter((x) => x.unit === units[i] || x.unit === units[j]);
      if (!RELEASED_SOLC.some((s) => ps.every((x) => x.p(parseV(s)!)))) { pair = [units[i]!, units[j]!]; break outer; }
    }
    const say = (u: string) => `${u} (${preds.filter((x) => x.unit === u).map((x) => x.pragma).join("; ")})`;
    return { ok: false, abstain: { code: "pragma_conflict", reason: pair ? `no solc satisfies both ${say(pair[0])} and ${pair[0] === pair[1] ? "itself" : say(pair[1])}` : "no solc satisfies every pragma of the closure", details: { pragmas } } };
  }
  const preferred = configured.find((c) => ok.includes(c)) ?? null;
  return { ok: true, candidates: preferred ? [preferred, ...ok.filter((v) => v !== preferred)] : ok, preferred, pragmas };
}

/** solc CLI flags for the configured settings, only where this solc version has them (recorded either way) */
export function settingsArgs(s: CompilerSettings, version: string): { args: string[]; skipped: string[] } {
  const v = parseV(version)!; const args: string[] = []; const skipped: string[] = [];
  if (s.optimizer) { args.push("--optimize"); if (s.optimizerRuns !== null) args.push("--optimize-runs", String(s.optimizerRuns)); }
  if (s.viaIr) { if (cmpV(v, [0, 8, 13]) >= 0) args.push("--via-ir"); else skipped.push(`via_ir (solc ${version} has no --via-ir)`); }
  if (s.evmVersion) { if (cmpV(v, [0, 4, 21]) >= 0) args.push("--evm-version", s.evmVersion); else skipped.push(`evm_version (solc ${version} has no --evm-version)`); }
  return { args, skipped };
}
