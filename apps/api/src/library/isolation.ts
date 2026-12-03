/**
 * Library isolation checks (G-KISO; security-knowledge-library-audit-and-plan.md §4.2, §4.3, §12 task 2). Pure functions: the callers
 * enumerate trees, mounts and tables and read files.
 *
 * - `checkArmDataSources`: the library-absent / arm_data_sources check (prereg §2.13). It refuses when a library data path is in the
 *   tree or mounted, when a migration or draft in the tree creates a library table, when a library table is non-empty, or when the
 *   observed sources differ from the declared ones. `runArmGuarded` refuses BEFORE any engine starts. Wiring it into the frozen USX
 *   harness is a separate, owner-approved step (prereg amendment rules); it is not done here.
 * - `nearDuplicates`: the target-overlap guard (shape hash, token Jaccard, trigram similarity, repository@commit).
 * - `canaryFor` / `grepCanaries`: unique strings planted in every stored library file, and the grep that must find none outside it.
 * - `manifestOf` / `verifyManifest`: content hashes per stored file; an altered file is refused on re-hash.
 */
import { createHash } from "node:crypto";

/** Library data roots in a repository tree. Code (apps/api/src/library, scripts/library) is not data. */
export const LIBRARY_DATA_ROOTS = ["library/"] as const;
/** tables that hold library content (plan §12 task 2) */
export const LIBRARY_TABLE = /^(reference_\w+|library_\w+|test_fixtures|knowledge_attributions)$/i;
const CREATES_LIBRARY_TABLE = /create\s+(?:unlogged\s+)?table\s+(?:if\s+not\s+exists\s+)?(?:"?\w+"?\.)?"?(reference_\w+|library_\w+|test_fixtures|knowledge_attributions)\b/i;

export interface ArmSources {
  /** every path of the commit the arm runs (git ls-tree -r --name-only) */
  tree: readonly string[];
  /** paths mounted into the arm's environment */
  mounts: readonly string[];
  /** non-system tables of the arm's database with row counts */
  tables: ReadonlyArray<{ name: string; rows: number }>;
  /** migrations and drafts in the tree that the arm loads, with their text */
  migrations: ReadonlyArray<{ path: string; text: string }>;
}
export interface ArmDeclaration { mounts: readonly string[]; tables: readonly string[] }
export interface ArmCheck { ok: boolean; refusals: string[]; arm_data_sources: { mounts: string[]; tables: string[]; library: "absent" | "present" } }

export function checkArmDataSources(observed: ArmSources, declared: ArmDeclaration, libraryStores: readonly string[]): ArmCheck {
  const refusals: string[] = [];
  for (const p of observed.tree) if (LIBRARY_DATA_ROOTS.some((r) => p.startsWith(r))) refusals.push(`library data path in the tree: ${p}`);
  const under = (p: string, root: string) => { const a = p.replace(/\/+$/, ""); const b = root.replace(/\/+$/, ""); return a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`); };
  for (const m of observed.mounts) {
    if (libraryStores.some((s) => under(m, s))) refusals.push(`library store mounted: ${m}`);
    if (LIBRARY_DATA_ROOTS.some((r) => m.split("/").includes(r.replace(/\/$/, "")))) refusals.push(`library data path mounted: ${m}`);
  }
  for (const x of observed.migrations) { const c = CREATES_LIBRARY_TABLE.exec(x.text); if (c) refusals.push(`${x.path} creates library table ${c[1]}`); }
  for (const t of observed.tables) if (LIBRARY_TABLE.test(t.name) && t.rows > 0) refusals.push(`library table ${t.name} has ${t.rows} rows`);
  const om = [...observed.mounts].sort(); const dm = [...declared.mounts].sort();
  const ot = observed.tables.filter((t) => t.rows > 0).map((t) => t.name).sort(); const dt = [...declared.tables].sort();
  if (JSON.stringify(om) !== JSON.stringify(dm)) refusals.push(`mounts differ from arm_data_sources: observed ${JSON.stringify(om)}, declared ${JSON.stringify(dm)}`);
  if (JSON.stringify(ot) !== JSON.stringify(dt)) refusals.push(`non-empty tables differ from arm_data_sources: observed ${JSON.stringify(ot)}, declared ${JSON.stringify(dt)}`);
  const present = refusals.some((r) => /library/.test(r));
  return { ok: refusals.length === 0, refusals, arm_data_sources: { mounts: om, tables: ot, library: present ? "present" : "absent" } };
}

/** Runs an arm only after the check passes; a refusal is logged and nothing starts. */
export async function runArmGuarded<T>(check: ArmCheck, start: () => Promise<T>, log: (line: string) => void): Promise<{ ran: true; result: T; check: ArmCheck } | { ran: false; check: ArmCheck }> {
  if (!check.ok) { for (const r of check.refusals) log(`[library-absent] REFUSED before any engine ran: ${r}`); return { ran: false, check }; }
  log(`[library-absent] ok: arm_data_sources ${JSON.stringify(check.arm_data_sources)}`);
  return { ran: true, result: await start(), check };
}

// ------------------------------------------------------------------------------------------------ target-overlap guard (KISO-5)
/** content checks need at least `min_tokens` tokens on both sides: two one-token texts share a shape and an empty trigram set, which proves nothing */
export const OVERLAP_THRESHOLDS = { token_jaccard: 0.8, trigram: 0.8, min_tokens: 8 } as const;
const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/[^\n]*/g, " ");
const KEYWORDS = new Set("pragma solidity contract interface library function modifier event struct enum mapping address uint uint256 int bool bytes bytes32 string public private internal external view pure payable returns return if else for while do require revert assert emit new delete memory storage calldata constant immutable override virtual is using import this msg sender value block timestamp true false".split(" "));
const tokens = (s: string) => stripComments(s).match(/[A-Za-z_]\w*|\d+|[^\s\w]/g) ?? [];
/** identifiers renamed to a placeholder, keywords and punctuation kept: a renamed copy has the same shape */
export const shapeHash = (s: string): string => createHash("sha256").update(tokens(s).map((t) => (/^[A-Za-z_]/.test(t) && !KEYWORDS.has(t) ? "ID" : /^\d/.test(t) ? "N" : t)).join(" ")).digest("hex");
const jaccard = <T>(a: Set<T>, b: Set<T>) => { if (!a.size && !b.size) return 1; let i = 0; for (const x of a) if (b.has(x)) i++; return i / (a.size + b.size - i); };
const trigrams = (s: string) => { const t = stripComments(s).replace(/\s+/g, " ").trim(); const out = new Set<string>(); for (let i = 0; i + 3 <= t.length; i++) out.add(t.slice(i, i + 3)); return out; };

export interface OverlapItem { id: string; text: string; repository?: string; commit?: string }
export interface Overlap { library: string; target: string; reasons: string[]; token_jaccard: number; trigram: number }
export function nearDuplicates(library: readonly OverlapItem[], targets: readonly OverlapItem[], th = OVERLAP_THRESHOLDS): Overlap[] {
  const out: Overlap[] = [];
  for (const t of targets) {
    const tl = tokens(t.text); const tt = new Set(tl); const tg = trigrams(t.text); const ts = shapeHash(t.text);
    for (const l of library) {
      const ll = tokens(l.text); const content = tl.length >= th.min_tokens && ll.length >= th.min_tokens;
      const reasons: string[] = []; const tj = jaccard(new Set(ll), tt); const tri = jaccard(trigrams(l.text), tg);
      if (content && shapeHash(l.text) === ts) reasons.push("shape-hash");
      if (content && tj >= th.token_jaccard) reasons.push("token-jaccard");
      if (content && tri >= th.trigram) reasons.push("trigram");
      if (l.repository && t.repository && l.repository.toLowerCase() === t.repository.toLowerCase() && (!l.commit || !t.commit || l.commit === t.commit)) reasons.push("repository@commit");
      if (reasons.length) out.push({ library: l.id, target: t.id, reasons, token_jaccard: Math.round(tj * 1000) / 1000, trigram: Math.round(tri * 1000) / 1000 });
    }
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ canaries (KISO-6)
export const LIBRARY_CANARY_PREFIX = "agentsmith-library-canary:";
export const canaryFor = (entryId: string): string => `${LIBRARY_CANARY_PREFIX} ${createHash("sha256").update(`library:${entryId}`).digest("hex").slice(0, 32)}`;
/** the sealed-set canary format (apps/api/src/benchmark/usx-vs/hygiene.ts) */
export const SEALED_CANARY = /agentsmith-canary:\s*[0-9a-f]{32}/;
export function grepCanaries(files: ReadonlyArray<{ path: string; text: string }>, canaries: readonly string[] | RegExp): Array<{ path: string; canary: string }> {
  const hits: Array<{ path: string; canary: string }> = [];
  for (const f of files) {
    if (canaries instanceof RegExp) { const m = canaries.exec(f.text); if (m) hits.push({ path: f.path, canary: m[0] }); }
    else for (const c of canaries) if (f.text.includes(c)) hits.push({ path: f.path, canary: c });
  }
  return hits;
}

// ------------------------------------------------------------------------------------------------ manifest (KISO-7)
export interface Manifest { files: Array<{ path: string; sha256: string }>; root: string }
export const sha256 = (b: string | Buffer): string => createHash("sha256").update(b).digest("hex");
export function manifestOf(files: ReadonlyArray<{ path: string; sha256: string }>): Manifest {
  const sorted = [...files].sort((a, b) => a.path.localeCompare(b.path));
  return { files: sorted, root: sha256(sorted.map((f) => `${f.sha256}  ${f.path}`).join("\n")) };
}
/** Re-hashes every file; an altered, missing or extra file, or a manifest whose root does not match its rows, is refused. */
export function verifyManifest(m: Manifest, read: (path: string) => Buffer | null, listed: readonly string[]): { ok: boolean; refusals: string[] } {
  const refusals: string[] = [];
  if (manifestOf(m.files).root !== m.root) refusals.push("manifest root does not match its rows");
  for (const f of m.files) { const b = read(f.path); if (!b) refusals.push(`missing: ${f.path}`); else if (sha256(b) !== f.sha256) refusals.push(`altered: ${f.path}`); }
  const known = new Set(m.files.map((f) => f.path));
  for (const p of listed) if (!known.has(p)) refusals.push(`not in the manifest: ${p}`);
  return { ok: refusals.length === 0, refusals };
}
