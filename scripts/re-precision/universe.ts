/**
 * RE-PRECISION universe (prereg: eval/brief/RE-PRECISION/prereg.md). Development data only:
 *  - SmartBugs-curated: every library entry with source `smartbugs-curated` (vulnerable file from the library store);
 *  - recovered contracts: every row of the overnight recovered flat index without an error, classed by its library entry;
 *  - N-13 dev pairs: the included RE-GUARD and RE-TRANSFER mutation controls (vulnerable twin and fixed twin).
 * Files are identified by sha256 (recomputed here from the bytes); a file reached twice (an N-13 vulnerable twin is its SmartBugs
 * original) is one row with several memberships. Sealed exclusion: every file whose sha256 equals ANY `*sha256` field of a pair in
 * eval/brief/Q-017/heldout-manifest.json or eval/brief/N-12/heldout-2-manifest.json (the readiness.ts reading) is dropped; only the count
 * is reported. No sealed path is opened.
 *
 *   npx tsx scripts/re-precision/universe.ts <library-store> <recovered-flat-index.json> <n13-mutation-store> <out.json>
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";

export type Role = "positive" | "negative-library" | "negative-fixed-twin" | "unscored";
export interface Row { id: string; path: string; sha256: string; role: Role; class: string; classes: string[]; memberships: string[] }

const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");

/** every `*sha256` string of every pair of a held-out manifest (scripts/readiness.ts / brain/readiness.ts `slice`) */
export function sealedHashes(manifests: ReadonlyArray<{ pairs?: Array<Record<string, unknown>> }>): Set<string> {
  const out = new Set<string>();
  for (const m of manifests) for (const p of m.pairs ?? []) for (const [k, v] of Object.entries(p)) if (k.endsWith("sha256") && typeof v === "string") out.add(v);
  return out;
}

/**
 * A file's scoring role from the classes of every entry it belongs to: a fixed reentrancy twin -> negative-fixed-twin; only reentrancy
 * -> positive; reentrancy AND another known class (the same file under two incidents) -> unscored (conflict); no known class
 * (`unclassified`) -> unscored; otherwise -> negative-library.
 */
export function roleOf(classes: readonly string[], fixedTwin: boolean): Role {
  if (fixedTwin) return "negative-fixed-twin";
  const known = [...new Set(classes.filter((c) => c && c !== "unclassified"))];
  if (!known.length) return "unscored";
  if (known.includes("reentrancy")) return known.length === 1 ? "positive" : "unscored";
  return "negative-library";
}

function main(): void {
  const [store, flatF, mutStore, outF] = process.argv.slice(2) as [string, string, string, string];
  const root = new URL("../..", import.meta.url).pathname;
  const lib = JSON.parse(readFileSync(join(root, "library/records/entries.json"), "utf8")) as { entries: Array<{ id: string; source: string; class: string; parts: { vulnerable_code?: { where?: string | null } } }> };
  const classOf = new Map(lib.entries.map((e) => [e.id, e.class]));
  const rows = new Map<string, Row>();
  const add = (id: string, path: string, cls: string, member: string, fixedTwin: boolean) => {
    const h = sha(readFileSync(path)); const r = rows.get(h);
    if (r) { if ((r.role === "negative-fixed-twin") !== fixedTwin) throw new Error(`${id}: a fixed twin equals another file`); r.memberships.push(`${member}:${id}`); r.classes.push(cls); r.role = roleOf(r.classes, fixedTwin); return; }
    rows.set(h, { id, path, sha256: h, role: roleOf([cls], fixedTwin), class: fixedTwin ? `fixed:${cls}` : cls, classes: [cls], memberships: [`${member}:${id}`] });
  };
  for (const e of lib.entries.filter((x) => x.source === "smartbugs-curated").sort((a, b) => a.id.localeCompare(b.id)))
    add(`sb:${e.id}`, join(store, e.parts.vulnerable_code!.where!), e.class, "smartbugs-curated", false);
  const flat = JSON.parse(readFileSync(flatF, "utf8")) as Array<{ entry: string; target: string; path: string; error?: unknown }>;
  for (const x of flat) if (!x.error) add(`rec:${x.entry}/${x.target}`, x.path, classOf.get(x.entry) ?? "unclassified", "recovered", false);
  const controls = JSON.parse(readFileSync(join(root, "eval/brief/N-13/controls.json"), "utf8")) as { controls: Array<{ id: string; kind: string; class: string; included: boolean }> };
  for (const c of controls.controls.filter((x) => x.included && (x.kind === "RE-GUARD" || x.kind === "RE-TRANSFER"))) {
    add(`n13v:${c.id}`, join(mutStore, "entries", c.id, "vulnerable.sol"), c.class, `n13-vulnerable:${c.kind}`, false);
    add(`n13f:${c.id}`, join(mutStore, "entries", c.id, "fixed.sol"), c.class, `n13-fixed:${c.kind}`, true);
  }
  const sealed = sealedHashes([JSON.parse(readFileSync(join(root, "eval/brief/Q-017/heldout-manifest.json"), "utf8")), JSON.parse(readFileSync(join(root, "eval/brief/N-12/heldout-2-manifest.json"), "utf8"))]);
  const all = [...rows.values()]; const kept = all.filter((r) => !sealed.has(r.sha256));
  const count = (rs: Row[]) => rs.reduce<Record<string, number>>((o, r) => { o[r.role] = (o[r.role] ?? 0) + 1; return o; }, {});
  writeFileSync(outF, JSON.stringify(kept, null, 1));
  const summary = { files_reached: all.length, sealed_matches_dropped: all.length - kept.length, files: kept.length, by_role: count(kept), sealed_hashes_compared: sealed.size, out_sha256: sha(readFileSync(outF)) };
  console.log(JSON.stringify(summary));
}
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop()!)) main();
