/**
 * RE-PRECISION/2 universes and exploit locations (prereg: eval/brief/RE-PRECISION/v2/prereg.md). Development data only.
 *
 * SEEN: the 623 rows of v1's universe (eval/brief/RE-PRECISION/universe.json), unchanged, plus a location for each positive.
 * FRESH (not in v1's universe by sha256):
 *  - N-13 included controls of the other kinds (UC-REQUIRE, AC-GUARD, AR-CHECK): their FIXED twins (non-reentrancy files);
 *  A fixed twin of a NON-reentrancy pair is a non-reentrancy file (role negative-library); only a reentrancy pair's fixed twin is
 *  negative-fixed-twin.
 *  - Q-017 development pairs (eval/brief/Q-017/dev-pairs.json; store /root/.cache/agentsmith-pairs/pairs/<id>/): both versions;
 *  - library entries with partition `synthetic` (authored twin pairs): both versions.
 * Every file is hashed from its bytes; a fresh file whose sha256 is in the seen universe is not fresh and is skipped (counted). Sealed
 * check on every fresh file: the same reading as v1 (every `*sha256` field of the pairs of the two held-out manifests); matches are
 * dropped and counted only.
 *
 * LOCATION (fixed before the run, from sources independent of the engines' output). A location is { functions, lines, ranges, source }.
 *  - SmartBugs file (and the N-13 vulnerable twins, which are SmartBugs originals): eval/brief/N-11/labels.json (dataset lines and
 *    the functions that enclose them).
 *  - Q-017 dev pair: the pair record's `location` (functions split on ", ", lines as a range).
 *  - synthetic pair: words of the entry's explanation.md that name a non-view public/external function declared in the file.
 *  - recovered contract: functions called as `x.f(` / `x.f{..}(` in the entry's DeFiHackLabs PoC (the local copy whose sha256 equals the
 *    library record's `reproduction.sha256`), intersected with the non-view public/external functions declared in the file, minus the
 *    ERC20 core (TOKEN_CORE). Empty -> location unknown.
 *
 *   npx tsx scripts/re-precision/v2/universe-v2.ts <library-store> <n13-mutation-store> <pairs-store> <out-dir>
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { ProgramIndex } from "../../../apps/api/src/analysis/solidity/index.js";
import { roleOf, sealedHashes, type Role } from "../universe.js";

export type Location = { functions: string[]; lines: number[]; ranges: Array<[number, number]>; source: string };
export interface RowV2 { id: string; path: string; sha256: string; role: Role; class: string; memberships: string[]; set: "seen" | "fresh"; location: Location | null }

export const TOKEN_CORE: readonly string[] = ["transfer", "transferFrom", "approve", "increaseAllowance", "decreaseAllowance", "permit"];
export const LINE_SLACK = 5;
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");

/** names of non-view, non-pure public/external functions declared in contracts (not interfaces or libraries) of the file */
export function declaredStateChanging(path: string, text: string): Set<string> {
  const ix = new ProgramIndex([{ path, text }]); const out = new Set<string>();
  for (const c of ix.contracts.values()) if (c.kind === "contract" || c.kind === "abstract")
    for (const f of c.functions) if (f.kind === "function" && (f.visibility === "public" || f.visibility === "external") && f.mutability !== "view" && f.mutability !== "pure") out.add(f.name);
  return out;
}
/** member calls of a PoC: `x.f(`, `x.f{value: ...}(`, `I(x).f(` */
export function pocCalls(poc: string): Set<string> {
  const out = new Set<string>(); const re = /\.\s*([A-Za-z_]\w*)\s*(?:\{[^{}]*\})?\s*\(/g; let m: RegExpExecArray | null;
  const text = poc.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, "");
  while ((m = re.exec(text))) out.add(m[1]!);
  return out;
}
export function recoveredLocation(fileFns: Set<string>, poc: string): string[] {
  const calls = pocCalls(poc);
  return [...fileFns].filter((f) => calls.has(f) && !TOKEN_CORE.includes(f)).sort();
}
export function explanationLocation(fileFns: Set<string>, explanation: string): string[] {
  const words = new Set(explanation.replace(/<!--[\s\S]*?-->/g, "").match(/[A-Za-z_]\w*/g) ?? []);
  return [...fileFns].filter((f) => words.has(f)).sort();
}

function main(): void {
  const [store, mutStore, pairsStore, outDir] = process.argv.slice(2) as [string, string, string, string];
  const root = new URL("../../..", import.meta.url).pathname;
  const lib = JSON.parse(readFileSync(join(root, "library/records/entries.json"), "utf8")).entries as any[];
  const libById = new Map(lib.map((e) => [e.id, e]));
  const n11 = JSON.parse(readFileSync(join(root, "eval/brief/N-11/labels.json"), "utf8")).labels as Record<string, { lines: number[]; functions: string[] }>;
  const seenRows = JSON.parse(readFileSync(join(root, "eval/brief/RE-PRECISION/universe.json"), "utf8")) as any[];
  const seenSha = new Set(seenRows.map((r) => r.sha256));
  const pocOf = (entry: string): string | null => {
    const r = libById.get(entry)?.parts?.reproduction; if (!r?.where || !r.sha256) return null;
    const m = /\/blob\/[0-9a-f]{40}\/(.+)$/.exec(r.where); if (!m) return null;
    const p = join(store, "sources", "defihacklabs", m[1]!); if (!existsSync(p)) return null;
    const b = readFileSync(p); return sha(b) === r.sha256 ? b.toString("utf8") : null;
  };
  const locStats: Record<string, number> = {};
  const note = (k: string) => { locStats[k] = (locStats[k] ?? 0) + 1; };

  // ---- seen: v1 rows + location for positives
  const seen: RowV2[] = seenRows.map((r) => {
    let location: Location | null = null;
    if (r.role === "positive") {
      const sb = r.memberships.map((m: string) => /:sb:(sb-[^:]+)$/.exec(m)?.[1]).find(Boolean) as string | undefined;
      if (sb && n11[sb]) { location = { functions: n11[sb]!.functions, lines: n11[sb]!.lines, ranges: [], source: "N-11 SmartBugs labels" }; note("seen:N-11"); }
      else {
        const text = readFileSync(r.path, "utf8"); const fns = declaredStateChanging(r.path, text); const all = new Set<string>(); let pocs = 0;
        for (const m of r.memberships as string[]) { const e = /^recovered:rec:([^/]+)\//.exec(m)?.[1]; if (!e) continue; const poc = pocOf(e); if (!poc) continue; pocs++; recoveredLocation(fns, poc).forEach((f) => all.add(f)); }
        if (all.size) { location = { functions: [...all].sort(), lines: [], ranges: [], source: "DeFiHackLabs PoC member calls x declared state-changing functions" }; note("seen:PoC"); }
        else note(pocs ? "seen:unknown(no PoC call matches a declared function)" : "seen:unknown(no local PoC)");
      }
    }
    return { ...r, set: "seen", location };
  });

  // ---- fresh
  const fresh = new Map<string, RowV2>(); const skipped: Record<string, number> = {};
  const addFresh = (id: string, path: string, cls: string, member: string, fixedTwin: boolean, location: Location | null, expectSha?: string) => {
    if (!existsSync(path)) { skipped["missing file"] = (skipped["missing file"] ?? 0) + 1; return; }
    const h = sha(readFileSync(path));
    if (expectSha && h !== expectSha) { skipped["sha256 differs from its record"] = (skipped["sha256 differs from its record"] ?? 0) + 1; return; }
    if (seenSha.has(h)) { skipped["already in the seen universe"] = (skipped["already in the seen universe"] ?? 0) + 1; return; }
    const r = fresh.get(h);
    if (r) { r.memberships.push(`${member}:${id}`); return; }
    fresh.set(h, { id, path, sha256: h, role: fixedTwin && cls !== "reentrancy" ? roleOf([cls], false) : roleOf([cls], fixedTwin), class: fixedTwin ? `fixed:${cls}` : cls, memberships: [`${member}:${id}`], set: "fresh", location: !fixedTwin && cls === "reentrancy" ? location : null });
  };
  const controls = JSON.parse(readFileSync(join(root, "eval/brief/N-13/controls.json"), "utf8")).controls as any[];
  for (const c of controls.filter((x) => x.included && !["RE-GUARD", "RE-TRANSFER"].includes(x.kind)))
    addFresh(`n13f:${c.id}`, join(mutStore, "entries", c.id, "fixed.sol"), c.class, `n13-fixed:${c.kind}`, true, null, c.fixed_sha256);
  const dev = JSON.parse(readFileSync(join(root, "eval/brief/Q-017/dev-pairs.json"), "utf8")).pairs as any[];
  for (const p of dev) {
    const cls = p.class === "signature" ? "signature-replay" : p.class;
    const L = p.location; const lines = (L?.lines ?? []) as number[];
    const loc: Location | null = L ? { functions: String(L.function ?? "").split(/,\s*/).filter(Boolean), lines: [], ranges: lines.length === 2 ? [[lines[0]!, lines[1]!]] : [], source: "Q-017 dev pair record location" } : null;
    addFresh(`q17v:${p.id}`, join(pairsStore, p.id, "vulnerable.sol"), cls, "q017-dev-vulnerable", false, loc, p.vulnerable_sha256);
    addFresh(`q17f:${p.id}`, join(pairsStore, p.id, "fixed.sol"), cls, "q017-dev-fixed", true, null, p.fixed_sha256);
  }
  for (const e of lib.filter((x) => x.partition === "synthetic").sort((a, b) => a.id.localeCompare(b.id))) {
    const vp = join(store, e.parts.vulnerable_code.where); const text = existsSync(vp) ? readFileSync(vp, "utf8") : "";
    const ex = e.parts.explanation?.where ? readFileSync(join(store, e.parts.explanation.where), "utf8") : "";
    const fns = explanationLocation(declaredStateChanging(vp, text), ex);
    addFresh(`synv:${e.id}`, vp, e.class, "synthetic-vulnerable", false, fns.length ? { functions: fns, lines: [], ranges: [], source: "synthetic explanation.md names x declared functions" } : null, e.parts.vulnerable_code.sha256);
    addFresh(`synf:${e.id}`, join(store, e.parts.fixed_code.where), e.class, "synthetic-fixed", true, null, e.parts.fixed_code.sha256);
  }
  const sealed = sealedHashes([JSON.parse(readFileSync(join(root, "eval/brief/Q-017/heldout-manifest.json"), "utf8")), JSON.parse(readFileSync(join(root, "eval/brief/N-12/heldout-2-manifest.json"), "utf8"))]);
  const freshAll = [...fresh.values()]; const freshKept = freshAll.filter((r) => !sealed.has(r.sha256));
  const seenSealed = seen.filter((r) => sealed.has(r.sha256)).length;
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, "universe-seen.json"), JSON.stringify(seen, null, 1));
  writeFileSync(join(outDir, "universe-fresh.json"), JSON.stringify(freshKept, null, 1));
  const byRole = (rs: RowV2[]) => rs.reduce<Record<string, number>>((o, r) => { const k = `${r.role}${r.role === "positive" ? (r.location ? "/location-known" : "/location-unknown") : ""}`; o[k] = (o[k] ?? 0) + 1; return o; }, {});
  console.log(JSON.stringify({ seen: { files: seen.length, sealed_matches: seenSealed, by_role: byRole(seen) }, fresh: { reached: freshAll.length, sealed_matches_dropped: freshAll.length - freshKept.length, files: freshKept.length, by_role: byRole(freshKept), skipped }, locations: locStats, sealed_hashes_compared: sealed.size }, null, 1));
}
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop()!)) main();
