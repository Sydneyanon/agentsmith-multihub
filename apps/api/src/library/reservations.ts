/**
 * Reservation registry and the fail-closed retrieval filter (plan §12 task 1; G-KISO KISO-3 and KISO-7). Pure: the caller reads the
 * files. A recall names its evaluation; the filter removes every library item that names a reserved repository or token, lies under a
 * reserved path, sits in the blind-reserved half, or derives (transitively, by `derived_from`) from a removed item. Unknown evaluation
 * ids and empty or malformed registries are errors: there is no "nothing reserved" default.
 */
import { createHash } from "node:crypto";
import { repositoryHalf } from "./classes.js";

export const FILTER_VERSION = "library-recall-filter/1";

const OWNER_REPO = /^[a-z0-9_.-]+\/[a-z0-9_.-]+$/;
export interface Reservation { id: string; kind: "repository" | "name-token" | "named" | "path" | "list-file" | "hash-half"; match: string[]; note: string }
export interface Registry { schema: "agentsmith-reservations/1"; version: string; reservations: Reservation[]; evaluations: Array<{ id: string; reserves: string[] }> }

/** Validates a parsed registry; throws on anything that would make the filter silently permissive. */
export function loadRegistry(doc: unknown): Registry {
  const r = doc as Partial<Registry>;
  if (!r || r.schema !== "agentsmith-reservations/1") throw new Error("reservation registry: wrong or missing schema");
  if (!Array.isArray(r.reservations) || r.reservations.length === 0) throw new Error("reservation registry: empty (an empty registry is an error, not 'nothing reserved')");
  if (!Array.isArray(r.evaluations) || r.evaluations.length === 0) throw new Error("reservation registry: no evaluations");
  const ids = new Set<string>();
  for (const x of r.reservations) {
    if (!x || typeof x.id !== "string" || !Array.isArray(x.match) || !["repository", "name-token", "named", "path", "list-file", "hash-half"].includes(x.kind)) throw new Error(`reservation registry: malformed reservation ${JSON.stringify(x)}`);
    if (ids.has(x.id)) throw new Error(`reservation registry: duplicate id ${x.id}`); ids.add(x.id);
  }
  for (const e of r.evaluations) for (const id of e.reserves ?? []) if (!ids.has(id)) throw new Error(`reservation registry: evaluation ${e.id} reserves unknown ${id}`);
  return r as Registry;
}

/** sha256 over the canonical registry: recorded with every recall (design §17.2). */
export const reservationSetHash = (r: Registry): string => createHash("sha256").update(JSON.stringify({ reservations: r.reservations, evaluations: r.evaluations })).digest("hex");

/** A library item as the filter sees it: names, paths and links only. */
export interface LibraryItem { id: string; repositories: string[]; paths: string[]; names: string[]; derived_from: string[] }
export interface Recall<T extends LibraryItem> { evaluation: string; items: T[]; removed: string[]; removed_count: number; filter_version: string; reservation_set_hash: string }

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const norm = (s: string) => s.trim().toLowerCase().replace(/^https?:\/\/github\.com\//, "").replace(/\.git$/, "");

/** Why an item is reserved for an evaluation (empty when it is not). `lists` holds the names of each list-file reservation, read by the caller. */
export function reservedBecause(item: LibraryItem, r: Registry, evaluation: string, lists: Readonly<Record<string, string[]>> = {}): string[] {
  const ev = r.evaluations.find((e) => e.id === evaluation); if (!ev) throw new Error(`unknown evaluation id: ${evaluation}`);
  const why: string[] = []; const repos = item.repositories.map(norm);
  const text = [...item.names, ...item.repositories, ...item.paths].join("\n").toLowerCase();
  for (const id of ev.reserves) {
    const x = r.reservations.find((y) => y.id === id)!;
    if (x.kind === "repository" && x.match.some((m) => repos.includes(norm(m)))) why.push(id);
    if (x.kind === "name-token" && x.match.some((m) => new RegExp(`(^|[^a-z0-9])${m.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`).test(text))) why.push(id);
    if (x.kind === "named" && x.match.some((m) => text.includes(m.toLowerCase()))) why.push(id);
    if (x.kind === "path" && x.match.some((m) => item.paths.some((p) => p === m || p.startsWith(`${m}/`)))) why.push(id);
    if (x.kind === "list-file") { const names = x.match.flatMap((f) => { const l = lists[f]; if (!l) throw new Error(`reservation ${id}: list ${f} not provided`); return l.map(norm); }); if (repos.some((p) => names.includes(p))) why.push(id); }
    // the POOL.md hash half applies to GitHub `owner/repo` names only; a label such as "agentsmith-multihub (authored)" is not a repository
    if (x.kind === "hash-half" && repos.filter((p) => OWNER_REPO.test(p)).some((p) => repositoryHalf(sha(p)) === "blind-reserved")) why.push(id);
  }
  return [...new Set(why)];
}

/** The recall filter: reserved items and everything derived from them (transitively) are removed; the removal is counted and recorded. */
export function recall<T extends LibraryItem>(items: readonly T[], r: Registry, evaluation: string, lists: Readonly<Record<string, string[]>> = {}): Recall<T> {
  if (!r.evaluations.some((e) => e.id === evaluation)) throw new Error(`unknown evaluation id: ${evaluation}`);
  const removed = new Set(items.filter((i) => reservedBecause(i, r, evaluation, lists).length > 0).map((i) => i.id));
  for (let grew = true; grew;) { grew = false; for (const i of items) if (!removed.has(i.id) && i.derived_from.some((d) => removed.has(d))) { removed.add(i.id); grew = true; } }
  return { evaluation, items: items.filter((i) => !removed.has(i.id)), removed: [...removed].sort(), removed_count: removed.size, filter_version: FILTER_VERSION, reservation_set_hash: reservationSetHash(r) };
}
