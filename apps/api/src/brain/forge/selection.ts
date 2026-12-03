/**
 * The development pool's selection checks S1 to S7 (eval/dev-pool/POOL.md, section 3), as code (lesson L12).
 *
 * Every check returns `{ id, pass, reason }`. The checks are pure functions of what the caller read from a candidate's snapshot
 * (paths, blob hashes, pragmas, imports, licence text) and of this repository's own records; the I/O (read-only clones through git)
 * lives in scripts/dev-pool-select.ts. S7 is the only check that runs a tool, and it keeps nothing but pass or fail and the failure
 * text: the Slither run's detections are never read, and the structural check builds the index and the protocol model only (no
 * specialist is run, so no lead exists).
 *
 * Interpretations fixed here (recorded in pool.json with every examination):
 *   - S1 searches the repository's tracked and untracked-not-ignored files, sealed folders excluded (never read), and excludes
 *     eval/dev-pool/pool.json, the examination record this procedure itself writes. Matching is case-insensitive substring.
 *   - S2 compares sha256 digests of file contents (bytes only). The comparison set is fixed in `S2_COMPARISON_SET` below.
 *   - S3 "lines of code": non-blank lines that are not wholly comment.
 *   - S4 resolves an import as solc and forge would: relative to the importing file; else by the project's declared remappings
 *     (remappings.txt, foundry.toml); else by forge's automatic `lib/<name>` remappings; else relative to the project root.
 *   - S5 uses solc-select's pragma reading over the pinned solc versions of the VERIFIED tools image.
 *   - S6 needs, for every in-scope file, an SPDX identifier or a LICENSE file of the repository or its project; every licence found
 *     must be on the allow-list.
 */
import { createHash } from "node:crypto";
import { posix } from "node:path";
import { ProgramIndex } from "../../analysis/solidity/index.js";
import { buildProtocolModel } from "../../analysis/solidity/protocol-model.js";
import { importsOf } from "../../analysis/solidity/shared-model.js";
import { nonProductionReason } from "../../analysis/target-eligibility.js";
import { runSlither, type SolcSettings } from "../../engine/tools/slither.js";
import { selectSolc } from "../../engine/tools/solc-select.js";
import type { VerifiedTools } from "../../engine/tools/tools-image.js";

export const SELECTION_VERSION = "dev-pool-selection/3"; // /2: S1 amendment eval/dev-pool/AMENDMENT-S1-1.md (owner approval 2026-12-03); /3: S7 compiles with the project's compiler settings and remapping precedence (owner approval 2026-12-03)
export type CheckId = "S1" | "S2" | "S3" | "S4" | "S5" | "S6" | "S7";
export interface CheckResult { id: CheckId; pass: boolean; reason: string }

// ------------------------------------------------------------------------------------------------------------ the split
/**
 * The repository key of the split: scheme and host (`https://github.com/`, `github.com/`), trailing slashes and a trailing `.git`
 * removed, then lowercase. Anything that is not then exactly `owner/repo` is refused (throws), never guessed.
 */
export function repositoryKey(fullName: string): string {
  if (typeof fullName !== "string") throw new Error("a repository name must be a string");
  const k = fullName.trim().replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//i, "").replace(/\/+$/, "").replace(/\.git$/i, "").replace(/\/+$/, "").toLowerCase();
  const m = /^([a-z0-9](?:[a-z0-9-]{0,38}))\/([a-z0-9._-]{1,100})$/.exec(k);
  if (!m || m[2] === "." || m[2] === "..") throw new Error(`not an owner/repo name: ${JSON.stringify(fullName.slice(0, 120))}`);
  return k;
}
/**
 * THE ONLY place the development/reserved split is computed (POOL.md section 1; heldout5 amendment 2, safeguard 1):
 * half = first hex digit of sha256(repositoryKey(fullName)); 0-7 development pool, 8-f reserved for blind sets.
 * selection.test.ts fails if any other file computes a sha256 of a repository name for the split.
 */
export function poolHalf(fullName: string): { key: string; half: string; side: "development" | "reserved" } {
  const key = repositoryKey(fullName); const half = createHash("sha256").update(key, "utf8").digest("hex")[0]!;
  return { key, half, side: /^[0-7]$/.test(half) ? "development" : "reserved" };
}
export const inDevelopmentHalf = (fullName: string): boolean => poolHalf(fullName).side === "development";

// ------------------------------------------------------------------------------------------------------------ S1
/** Folders and files that are never read (sealed). S1's search excludes them. */
export const SEALED_PATHS: readonly string[] = ["eval/heldout/", "eval/heldout2/", "eval/heldout3/", "eval/heldout4/", "eval/benchmark-b/", "eval/adjudications/", "eval/dev/specialist-probe/answer-key.json"];
/** The records this procedure itself writes (the enumeration and the examination); they name candidates, so they are not evidence of exposure. */
export const S1_EXCLUDED: readonly string[] = ["eval/dev-pool/pool.json", "eval/dev-pool/enumeration.json"];
export const isSealed = (path: string): boolean => SEALED_PATHS.some((s) => (s.endsWith("/") ? path.startsWith(s) : path === s));
/** The names S1 searches for: `owner/repo` and the repository name without the organisation (lowercase). */
export function nameNeedles(fullName: string): string[] { const k = repositoryKey(fullName); return [...new Set([k, k.slice(k.indexOf("/") + 1)])]; }
/** Which of `files` name the repository (sealed and excluded files skipped, never opened by the caller either). */
export function searchNames(files: ReadonlyArray<{ path: string; text: string }>, fullName: string): string[] {
  const needles = nameNeedles(fullName);
  return files.filter((f) => !isSealed(f.path) && !S1_EXCLUDED.includes(f.path)).filter((f) => { const t = f.text.toLowerCase(); return needles.some((n) => t.includes(n)); }).map((f) => f.path).sort();
}
/**
 * Amendment S1-1 (eval/dev-pool/AMENDMENT-S1-1.md, owner approval 2026-12-03): the CLOSED list of administrative records that may
 * name a candidate without counting as exposure. "Seen" means the candidate's contents were read or analysed; these files record
 * selection, tooling and approvals. A hit in one of them is exempt ONLY when it carries no line of the candidate's code
 * (`candidateCodeIn`). The list is pinned by selection.test.ts; adding a file is a new dated amendment, never an edit.
 * exposure.json and used.json are never exempt.
 */
export const S1_ADMIN_RECORDS: readonly string[] = ["deploy/tools/tools.lock.json", "docs/proposals/tools-compilers-1.md", "docs/agentsmith-brain-execution-record.md"];
/** whitespace-collapsed */
const squash = (t: string): string => t.replace(/\s+/g, " ").trim();
/**
 * The candidate's code lines that occur in `record`: every line of every candidate .sol file, comments removed and whitespace
 * collapsed, of at least 16 characters and not a bare import, pragma or licence line, is searched for in the record (also
 * whitespace-collapsed). Any match means the record carries the candidate's source, and the exemption is refused.
 */
export function candidateCodeIn(record: string, candidateSol: ReadonlyArray<{ path: string; text: string }>): string[] {
  const hay = squash(record); const out = new Set<string>();
  for (const f of candidateSol) {
    const clean = f.text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " ")).replace(/\/\/.*$/gm, "");
    for (const raw of clean.split("\n")) {
      const l = squash(raw);
      if (l.length < 16 || /^(import|pragma)\b/.test(l)) continue;
      if (hay.includes(l)) out.add(l);
    }
  }
  return [...out].sort();
}
export interface AdminRecordHit { path: string; sha256: string; codeLines: string[] }
export function checkNotSeen(fullName: string, input: { exposureText: string; used: { used?: Array<{ repository?: string }> }; hits: string[]; admin?: ReadonlyArray<AdminRecordHit> }): CheckResult {
  const needles = nameNeedles(fullName); const why: string[] = [];
  const ex = input.exposureText.toLowerCase();
  if (needles.some((n) => ex.includes(n))) why.push("named in eval/exposure.json");
  if ((input.used.used ?? []).some((u) => typeof u.repository === "string" && repositoryKey(u.repository) === repositoryKey(fullName))) why.push("listed in eval/dev-pool/used.json");
  const admin = new Map((input.admin ?? []).map((a) => [a.path, a]));
  const exempt: AdminRecordHit[] = []; const counted: string[] = [];
  for (const h of input.hits) {
    const a = admin.get(h);
    if (a && S1_ADMIN_RECORDS.includes(h) && a.codeLines.length === 0) exempt.push(a);
    else { counted.push(h); if (a && a.codeLines.length) why.push(`${h} is an administrative record but carries ${a.codeLines.length} line(s) of the candidate's code`); }
  }
  if (counted.length) why.push(`named in ${counted.length} file(s) of this repository: ${counted.slice(0, 5).join(", ")}${counted.length > 5 ? ", ..." : ""}`);
  const audit = exempt.length ? `; exempt under amendment S1-1 (named only, no candidate code): ${exempt.map((a) => `${a.path} sha256 ${a.sha256}`).join(", ")}` : "";
  return why.length ? { id: "S1", pass: false, reason: why.join("; ") + audit }
    : { id: "S1", pass: true, reason: `not in exposure.json or used.json; ${needles.map((n) => `"${n}"`).join(" and ")} appear in no file outside the sealed folders${exempt.length ? " other than the administrative records below" : ""}${audit}` };
}

// ------------------------------------------------------------------------------------------------------------ S2
/**
 * The seen repositories S2 compares against: this repository's own `.sol` files (sealed folders excluded), and the analysed
 * repositories recorded in this project whose hash half allows the development side to clone them. Recorded but NOT compared:
 * repositories in the reserved half (never cloned by the development side) and the sealed corpora (never read).
 */
export const S2_COMPARISON_SET = {
  cloned: [
    { repository: "crytic/not-so-smart-contracts", commit: "020dbdbde3e0c2e8de5f3944e7455e438b0995d5", recorded_in: "eval/exposure.json; docs/research-runs/local-real-run-1; eval/dev/brain-h2-nssc-1" },
    { repository: "smartbugs/smartbugs-curated", commit: "230e649123477eff332742a59a1c7cc6dc286cab", recorded_in: "eval/exposure.json" },
  ],
  this_repository: "every tracked .sol file outside the sealed folders",
  not_compared: [
    { repository: "SunWeb3Sec/DeFiVulnLabs", why: "reserved hash half: never cloned by the development side (its extract eval/hunting/controlled-reentrancy/EtherStore.sol is compared as a file of this repository)" },
    { repository: "scroll-tech/usx-contracts", why: "reserved hash half: never cloned by the development side" },
    { repository: "cap-labs-dev/cap-contracts", why: "reserved hash half: never cloned by the development side" },
    { repository: "eval/heldout*, eval/benchmark-b corpora", why: "sealed: never read" },
  ],
} as const;
export const sha256Hex = (b: Buffer | string): string => createHash("sha256").update(b).digest("hex");
/**
 * GitHub's fork metadata for a candidate (heldout5 amendment 2, safeguard 2): `fork` as the listing or the repository page gives it
 * (null when the method gave none), and its parent and source repositories when it is a fork. `method` says how it was obtained.
 */
export interface ForkInfo { fork: boolean | null; parent: string | null; source: string | null; method: string }
export function checkNotACopy(candidate: ReadonlyArray<{ path: string; sha256: string }>, seen: ReadonlyArray<{ source: string; digests: ReadonlyMap<string, string> }>,
  forkInfo: ForkInfo | null = null, isSeen: (repository: string) => boolean = () => false): CheckResult {
  const why: string[] = [];
  if (forkInfo?.fork === true) why.push(`GitHub marks it as a fork (parent ${forkInfo.parent ?? "not given"}, source ${forkInfo.source ?? "not given"}; ${forkInfo.method})`);
  for (const up of [forkInfo?.parent, forkInfo?.source]) {
    if (!up) continue;
    let side: string; try { side = poolHalf(up).side; } catch { why.push(`its upstream ${JSON.stringify(up)} is not an owner/repo name`); continue; }
    if (side === "reserved") why.push(`its upstream ${up} is in the reserved half`);
    if (isSeen(up)) why.push(`its upstream ${up} is seen`);
  }
  const hits: string[] = [];
  for (const f of candidate) for (const s of seen) { const p = s.digests.get(f.sha256); if (p !== undefined) hits.push(`${f.path} = ${s.source}:${p}`); }
  if (hits.length) why.push(`${hits.length} byte-identical .sol file(s): ${hits.slice(0, 5).join("; ")}`);
  const forkText = forkInfo ? (forkInfo.fork === null ? `fork status not given (${forkInfo.method})` : `not a fork (${forkInfo.method})`) : "fork status NOT CHECKED";
  return why.length ? { id: "S2", pass: false, reason: [...new Set(why)].join("; ") }
    : { id: "S2", pass: true, reason: `${forkText}; ${candidate.length} .sol digests, none equal to any of ${seen.map((s) => `${s.source} (${s.digests.size})`).join(", ")}` };
}

// ------------------------------------------------------------------------------------------------------------ scope, S3
/**
 * The contest's declared scope: `.sol` paths listed in a root `scope.txt`, else in the README's scope section (from the first
 * heading that says "scope" and not "out of scope", up to a heading that says "out of scope" or a heading of the same or a higher
 * level). Only paths that exist in the tree count. Null when nothing is declared (then every production file is in scope).
 */
export function declaredScope(treeSol: ReadonlyArray<string>, readme: string | null, scopeTxt: string | null): { paths: string[]; source: string } | null {
  const have = new Set(treeSol);
  const norm = (p: string) => p.trim().replace(/^\.?\//, "").replace(/^https?:\/\/github\.com\/[^/]+\/[^/]+\/(?:blob|tree)\/[^/]+\//, "");
  const pick = (cands: string[]) => [...new Set(cands.map(norm).filter((p) => have.has(p)))].sort();
  if (scopeTxt) { const p = pick(scopeTxt.split(/\r?\n/).filter((l) => /\.sol\s*$/.test(l))); if (p.length) return { paths: p, source: "scope.txt" }; }
  if (readme) {
    const lines = readme.split(/\r?\n/); let level = 0; const got: string[] = [];
    for (const line of lines) {
      const h = /^(#{1,6})\s+(.*)$/.exec(line);
      if (h) {
        const out = /out[\s-]of[\s-]scope/i.test(h[2]!);
        if (level) { if (out || h[1]!.length <= level) { if (got.length) break; level = 0; } }
        if (!level && !out && /\bscope\b/i.test(h[2]!)) level = h[1]!.length;
        continue;
      }
      if (level) for (const m of line.matchAll(/[A-Za-z0-9_@./:-]+\.sol\b/g)) got.push(m[0]);
    }
    const p = pick(got); if (p.length) return { paths: p, source: "README scope section" };
  }
  return null;
}
/** Non-blank lines that are not wholly comment. */
export function codeLines(text: string): number {
  const clean = text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " ")).replace(/\/\/.*$/gm, "");
  return clean.split("\n").filter((l) => l.trim().length > 0).length;
}
export function inScopeProduction(treeSol: ReadonlyArray<string>, scope: { paths: string[] } | null): { inScope: string[]; production: string[]; excluded: Record<string, number> } {
  const inScope = scope ? scope.paths : [...treeSol].sort(); const excluded: Record<string, number> = {}; const production: string[] = [];
  for (const p of inScope) { const why = nonProductionReason(p); if (why) excluded[why] = (excluded[why] ?? 0) + 1; else production.push(p); }
  return { inScope, production, excluded };
}
export function checkRealCode(files: ReadonlyArray<{ path: string; text: string }>, scopeSource: string, excluded: Record<string, number> = {}): CheckResult {
  const lines = files.reduce((n, f) => n + codeLines(f.text), 0);
  const ex = Object.entries(excluded).map(([k, v]) => `${v} ${k}`).join(", ");
  const what = `${files.length} in-scope production .sol file(s) (scope: ${scopeSource}${ex ? `; non-production excluded: ${ex}` : ""}), ${lines} lines of code`;
  return files.length >= 5 && lines >= 500 ? { id: "S3", pass: true, reason: what } : { id: "S3", pass: false, reason: `${what}; needs at least 5 files and 500 lines` };
}

// ------------------------------------------------------------------------------------------------------------ S4
export interface Remap { context: string | null; prefix: string; target: string; source: string }
/** forge's automatic remappings for `lib/<name>`: `<name>/` -> `lib/<name>/src/` when that directory exists, else `lib/<name>/`. */
export function autoLibRemappings(projectPaths: ReadonlyArray<string>): Remap[] {
  const libs = new Map<string, boolean>();
  for (const p of projectPaths) { const m = /^lib\/([^/]+)\/(src\/)?/.exec(p); if (m) libs.set(m[1]!, (libs.get(m[1]!) ?? false) || !!m[2]); }
  return [...libs].sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, src]) => ({ context: null, prefix: `${name}/`, target: `lib/${name}/${src ? "src/" : ""}`, source: "forge automatic (lib/)" }));
}
/**
 * The remappings S7 passes to the compiler, in Foundry's precedence: every declared remapping (remappings.txt, foundry.toml), then an
 * automatic `lib/` remapping ONLY when no declared one has the same context and prefix. solc applies the LAST of two equal remappings,
 * so passing both let the automatic one override the declared one (found 2026-12-03: `safe-smart-account/` declared to `contracts/`,
 * automatic to `src/`); this is the order `resolveImport` (S4) already uses.
 */
export function s7Remappings(declared: ReadonlyArray<Remap>, auto: ReadonlyArray<Remap>): string[] {
  const key = (r: Remap) => `${r.context ?? ""}:${r.prefix}`; const have = new Set(declared.map(key));
  return [...new Set([...declared, ...auto.filter((r) => !have.has(key(r)))].map((r) => `${r.context ? `${r.context}:` : ""}${r.prefix}=${r.target.replace(/^\.\//, "")}`))];
}
/**
 * Resolves one import of `from` (all paths relative to the project root). Declared remappings first (longest prefix, context
 * honoured), then forge's automatic ones, then the path itself from the project root. Returns the resolved path or null.
 */
export function resolveImport(from: string, spec: string, exists: (p: string) => boolean, declared: ReadonlyArray<Remap>, auto: ReadonlyArray<Remap>): { path: string; via: string } | null {
  if (/^\.\.?\//.test(spec)) { const p = posix.normalize(posix.join(posix.dirname(from), spec)); return !p.startsWith("..") && exists(p) ? { path: p, via: "relative" } : null; }
  const tryRemaps = (rs: ReadonlyArray<Remap>) => {
    const r = [...rs].filter((x) => spec.startsWith(x.prefix) && (!x.context || from.startsWith(x.context))).sort((a, b) => b.prefix.length - a.prefix.length || (b.context?.length ?? 0) - (a.context?.length ?? 0))[0];
    if (!r) return null; const p = posix.normalize(r.target.replace(/^\.\//, "") + spec.slice(r.prefix.length)); return exists(p) ? { path: p, via: r.source } : null;
  };
  const d = tryRemaps(declared); if (d) return d;
  const a = tryRemaps(auto); if (a) return a;
  const plain = posix.normalize(spec); return exists(plain) ? { path: plain, via: "project root" } : null;
}
export interface ImportGraph { unresolved: Array<{ file: string; import: string }>; closure: string[]; edges: number }
/** Every import of `roots`, and (for S7) the transitive closure of resolved files. */
export function importGraph(roots: ReadonlyArray<string>, read: (p: string) => string | null, exists: (p: string) => boolean, declared: ReadonlyArray<Remap>, auto: ReadonlyArray<Remap>): ImportGraph & { unresolvedTransitive: Array<{ file: string; import: string }> } {
  const unresolved: Array<{ file: string; import: string }> = []; const unresolvedTransitive: Array<{ file: string; import: string }> = [];
  const seen = new Set<string>(roots); const queue = [...roots]; const rootSet = new Set(roots); let edges = 0;
  while (queue.length) {
    const f = queue.shift()!; const text = read(f); if (text === null) continue;
    for (const im of importsOf(text)) {
      edges++;
      const r = resolveImport(f, im.path, exists, declared, auto);
      if (!r) { (rootSet.has(f) ? unresolved : unresolvedTransitive).push({ file: f, import: im.path }); continue; }
      if (!seen.has(r.path)) { seen.add(r.path); queue.push(r.path); }
    }
  }
  return { unresolved, unresolvedTransitive, closure: [...seen].sort(), edges };
}
export function checkDependencies(g: ImportGraph & { unresolvedTransitive?: Array<{ file: string; import: string }> }, fetched: string): CheckResult {
  const t = g.unresolvedTransitive?.length ?? 0;
  return g.unresolved.length
    ? { id: "S4", pass: false, reason: `${g.unresolved.length} import(s) of in-scope files do not resolve (${fetched}): ${g.unresolved.slice(0, 5).map((u) => `${u.file} -> ${u.import}`).join("; ")}` }
    : { id: "S4", pass: true, reason: `every import of the in-scope files resolves (${fetched}); ${g.closure.length} files in the import closure${t ? `; ${t} import(s) of dependency files do not resolve (not part of S4)` : ""}` };
}

// ------------------------------------------------------------------------------------------------------------ S5
export function checkCompiler(files: ReadonlyArray<{ path: string; text: string }>, pinned: readonly string[]): CheckResult & { versions: string[] } {
  const bad: string[] = []; let common: string[] | null = null; const chosen = new Set<string>();
  for (const f of files) {
    const c = selectSolc(f.text, pinned);
    if (!c.ok) { bad.push(`${f.path}: ${c.code} (${c.pragmas.join("; ") || "none"})`); continue; }
    chosen.add(c.version); common = common === null ? c.candidates : common.filter((v) => c.candidates.includes(v));
  }
  if (bad.length) return { id: "S5", pass: false, versions: [], reason: `${bad.length} of ${files.length} in-scope file(s) admit no pinned solc (${pinned.join(", ")}), lesson L10: ${bad.slice(0, 5).join("; ")}` };
  return { id: "S5", pass: true, versions: [...chosen].sort(), reason: `every in-scope file admits a pinned solc; chosen per file: ${[...chosen].sort().join(", ")}; admitted by all: ${(common ?? []).join(", ") || "none in common"}` };
}

// ------------------------------------------------------------------------------------------------------------ S6
export const LICENCE_ALLOW: readonly string[] = ["MIT", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC", "MPL-2.0", "GPL-2.0", "GPL-3.0", "LGPL-2.1", "LGPL-3.0", "AGPL-3.0", "BUSL-1.1"];
/** An SPDX expression's licence ids, with `-only`/`-or-later`/`+` folded into the base id. */
export function spdxIds(expr: string): string[] {
  return expr.replace(/[()]/g, " ").split(/\s+(?:OR|AND|WITH)\s+|\s+/i).map((t) => t.trim()).filter(Boolean).map((t) => t.replace(/-(only|or-later)$/i, "").replace(/\+$/, ""));
}
export function spdxOf(text: string): string | null { const m = /SPDX-License-Identifier:\s*([^\n\r*]+?)\s*(?:\*\/)?\s*$/m.exec(text); return m ? m[1]!.trim() : null; }
/** The licence a LICENSE file states, from its own words; "unrecognised" when none of the allowed texts is recognised. */
export function licenceOfText(text: string): string {
  const t = text.replace(/\s+/g, " ");
  if (/Business Source License 1\.1/i.test(t)) return "BUSL-1.1";
  if (/GNU AFFERO GENERAL PUBLIC LICENSE/i.test(t)) return /Version 3/i.test(t) ? "AGPL-3.0" : "unrecognised";
  if (/GNU LESSER GENERAL PUBLIC LICENSE/i.test(t)) return /Version 3/i.test(t) ? "LGPL-3.0" : /Version 2\.1/i.test(t) ? "LGPL-2.1" : "unrecognised";
  if (/GNU GENERAL PUBLIC LICENSE/i.test(t)) return /Version 3/i.test(t) ? "GPL-3.0" : /Version 2/i.test(t) ? "GPL-2.0" : "unrecognised";
  if (/Mozilla Public License,? (?:Version )?2\.0/i.test(t)) return "MPL-2.0";
  if (/Apache License,? Version 2\.0/i.test(t)) return "Apache-2.0";
  if (/Permission is hereby granted, free of charge/i.test(t)) return "MIT";
  if (/Permission to use, copy, modify, and\/or distribute this software for any purpose/i.test(t)) return "ISC";
  if (/Redistribution and use in source and binary forms/i.test(t)) return /Neither the name/i.test(t) ? "BSD-3-Clause" : "BSD-2-Clause";
  return "unrecognised";
}
export function checkLicence(files: ReadonlyArray<{ path: string; text: string }>, licenceFiles: ReadonlyArray<{ path: string; text: string }>): CheckResult {
  const found = new Map<string, string[]>(); const add = (id: string, where: string) => found.set(id, [...(found.get(id) ?? []), where]);
  const missing: string[] = [];
  for (const f of files) { const s = spdxOf(f.text); if (s === null) { missing.push(f.path); continue; } for (const id of spdxIds(s)) add(id, f.path); }
  for (const l of licenceFiles) add(licenceOfText(l.text), l.path);
  const bad = [...found.keys()].filter((id) => !LICENCE_ALLOW.includes(id));
  if (!found.size) return { id: "S6", pass: false, reason: "no LICENSE file and no SPDX identifier in the in-scope files" };
  if (missing.length && !licenceFiles.length) return { id: "S6", pass: false, reason: `${missing.length} in-scope file(s) have no SPDX identifier and there is no LICENSE file: ${missing.slice(0, 3).join(", ")}` };
  if (bad.length) return { id: "S6", pass: false, reason: `not on the allowed list: ${bad.map((b) => `${b} (${found.get(b)!.slice(0, 2).join(", ")})`).join("; ")}` };
  return { id: "S6", pass: true, reason: `licences: ${[...found].map(([id, w]) => `${id} (${w.length} source${w.length === 1 ? "" : "s"})`).join(", ")}${licenceFiles.length ? `; LICENSE file(s): ${licenceFiles.map((l) => l.path).join(", ")}` : ""}${missing.length ? `; ${missing.length} file(s) without SPDX, covered by the LICENSE file` : ""}` };
}

// ------------------------------------------------------------------------------------------------------------ S7
/** Whether Slither compiles the target. Implementations must return ONLY pass/fail and the failure text (no detection, no lead). */
export type CompileCheck = (input: { inScope: Array<{ path: string; text: string }>; dependencies: Array<{ path: string; text: string }>; remappings: string[]; settings?: SolcSettings }) => Promise<{ pass: boolean; reason: string }>;
/** The structural analyzer's model of the in-scope files (with their import closure as context): parse problems in in-scope files fail it. */
export function structuralModelBuilds(inScope: ReadonlyArray<{ path: string; text: string }>, dependencies: ReadonlyArray<{ path: string; text: string }>): { pass: boolean; reason: string } {
  const sources = [...inScope, ...dependencies]; const own = new Set(inScope.map((f) => f.path));
  try {
    const ix = new ProgramIndex(sources);
    const problems = ix.problems.filter((p) => own.has(p.slice(0, p.indexOf(": "))));
    if (problems.length) return { pass: false, reason: `parse problems in ${problems.length} place(s): ${problems.slice(0, 3).join("; ").slice(0, 600)}` };
    const pm = buildProtocolModel(sources);
    return { pass: true, reason: `model built: ${ix.contracts.size} contracts, ${pm.model.functions.length} functions` };
  } catch (e) { return { pass: false, reason: `the model builder threw: ${(e as Error).message.slice(0, 400)}` }; }
}
/**
 * S7's Slither half with the verified tools image: one per-file Slither run per in-scope file (runSlither's C4 mode), the import
 * closure written beside them. Returns only whether every in-scope file compiled, and the failure text. The run's detections are
 * never read: only `ok`, the failure and `compilations` are looked at, inside this function, and nothing else leaves it.
 */
export function slitherCompileCheck(image: VerifiedTools, timeoutMs = 300_000): CompileCheck {
  return async ({ inScope, dependencies, remappings, settings }) => {
    const buf = (fs: Array<{ path: string; text: string }>) => fs.map((f) => ({ path: f.path, content: Buffer.from(f.text, "utf8") }));
    const r = await runSlither({ files: buf(inScope), dependencyFiles: buf(dependencies), remappings, image, timeoutMs, slitherBin: image.slitherBin, solcBin: "", ...(settings ? { settings } : {}) });
    if (!r.ok) return { pass: false, reason: `${r.failure.code}: ${r.failure.detail.slice(0, 600)}` };
    const comps = (r.compilations ?? []).filter((c) => inScope.some((f) => f.path === c.path));
    const failed = comps.filter((c) => c.outcome !== "compiled");
    if (failed.length || comps.length !== inScope.length) return { pass: false, reason: `${failed.length} of ${inScope.length} in-scope file(s) did not compile: ${failed.slice(0, 3).map((c) => `${c.path}: ${c.outcome}${c.solc ? ` (solc ${c.solc})` : ""} ${String(c.detail ?? "").slice(0, 200)}`).join("; ")}` };
    return { pass: true, reason: `Slither ${r.version} compiled all ${comps.length} in-scope files (solc ${[...new Set(comps.map((c) => c.solc))].sort().join(", ")}, verified image ${image.lockSha256.slice(0, 12)})` };
  };
}
export async function checkEnginesCanAnalyse(inScope: Array<{ path: string; text: string }>, dependencies: Array<{ path: string; text: string }>, remappings: string[], compile: CompileCheck | null, settings?: SolcSettings): Promise<CheckResult> {
  const s = structuralModelBuilds(inScope, dependencies);
  if (!s.pass) return { id: "S7", pass: false, reason: `structural analyzer: ${s.reason}` };
  if (!compile) return { id: "S7", pass: false, reason: "Slither NOT RUN: no verified tools image" };
  const c = await compile({ inScope, dependencies, remappings, ...(settings ? { settings } : {}) });
  return c.pass ? { id: "S7", pass: true, reason: `structural analyzer: ${s.reason}; Slither: ${c.reason}` } : { id: "S7", pass: false, reason: `Slither: ${c.reason}` };
}

// ------------------------------------------------------------------------------------------------------------ order
export const CHECK_ORDER: readonly CheckId[] = ["S1", "S2", "S3", "S4", "S5", "S6", "S7"];
/** A candidate is selected only when every check S1 to S7 was run and passed. */
export const allPass = (checks: ReadonlyArray<CheckResult>): boolean => CHECK_ORDER.every((id) => checks.some((c) => c.id === id && c.pass));
/** Development-pool candidates ordered as POOL.md requires: contest end date newest first, then name. */
export function poolOrder<T extends { repository: string; contest_end: string }>(cs: readonly T[]): T[] {
  return [...cs].sort((a, b) => (a.contest_end < b.contest_end ? 1 : a.contest_end > b.contest_end ? -1 : a.repository < b.repository ? -1 : a.repository > b.repository ? 1 : 0));
}
