// Compiler coverage of the recovered, flattened contracts against the PINNED solc set of the tools image. Measurement only: nothing is downloaded.
// usage (from wt-s4): npx tsx ../recover/compilers.mts ../recover/flat-index.json ../recover/solc-meta/list.json ../recover/compiler-coverage.json
import { readFileSync, writeFileSync } from "node:fs";
import { selectSolc, pragmaPredicate } from "../wt-s4/apps/api/src/engine/tools/solc-select.js";

const [ixPath, listPath, out] = process.argv.slice(2) as [string, string, string];
const PINNED = ["0.4.11", "0.4.15", "0.4.26", "0.8.28", "0.8.30", "0.8.33"];
const ix = JSON.parse(readFileSync(ixPath, "utf8")) as { entry: string; path: string; compiler: string; contract: string; target: string; role: string }[];
const list = JSON.parse(readFileSync(listPath, "utf8")) as { builds: { path: string; version: string; longVersion: string; sha256: string; keccak256: string; prerelease?: string }[] };
const releases = list.builds.filter((b) => !b.prerelease).map((b) => b.version);
const exact = (c: string) => (/^v?(\d+\.\d+\.\d+)/.exec(c ?? "") ?? [])[1] ?? null;

const rows = ix.map((it) => {
  const src = readFileSync(it.path, "utf8");
  const s = selectSolc(src, PINNED);
  const verified = exact(it.compiler);
  const preds = s.pragmas.map(pragmaPredicate);
  // the minimal additional pin that would let this file compile: its exact verified version if released, else the highest release the pragmas allow
  const allowed = releases.filter((r) => preds.length && preds.every((p) => p && p(r.split(".").map(Number) as never)));
  return { entry: it.entry, target: it.target, role: it.role, contract: it.contract, path: it.path, verified_compiler: it.compiler, pragmas: s.pragmas,
    pinned_ok: s.ok, chosen: s.ok ? s.version : null, code: s.ok ? null : s.code, exact_pinned: verified !== null && PINNED.includes(verified),
    proposal: s.ok ? null : verified && releases.includes(verified) ? verified : allowed.length ? allowed[allowed.length - 1] : null };
});
const blocked = rows.filter((r) => !r.pinned_ok);
const by = <T,>(xs: T[], k: (x: T) => string) => xs.reduce((m, x) => ((m[k(x)] = (m[k(x)] ?? 0) + 1), m), {} as Record<string, number>);
// greedy: which extra versions cover the most blocked files (each blocked file is covered by any release its pragmas allow)
const coverSets = blocked.map((r) => { const preds = r.pragmas.map(pragmaPredicate); return new Set(releases.filter((v) => preds.length && preds.every((p) => p && p(v.split(".").map(Number) as never)))); });
const greedy: { version: string; covers: number; cumulative: number }[] = []; const left = new Set(coverSets.map((_, i) => i));
while (left.size && greedy.length < 12) {
  const counts = new Map<string, number>(); for (const i of left) for (const v of coverSets[i]!) counts.set(v, (counts.get(v) ?? 0) + 1);
  const best = [...counts.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? 1 : -1))[0]; if (!best) break;
  for (const i of [...left]) if (coverSets[i]!.has(best[0])) left.delete(i);
  greedy.push({ version: best[0], covers: best[1], cumulative: blocked.length - left.size });
}
const meta = (v: string) => { const b = list.builds.find((x) => x.version === v && !x.prerelease); return b ? { version: v, file: b.path, longVersion: b.longVersion, sha256: b.sha256, keccak256: b.keccak256, url: `https://raw.githubusercontent.com/ethereum/solc-bin/gh-pages/linux-amd64/${encodeURIComponent(b.path)}` } : { version: v, missing: true }; };
const summary = { files: rows.length, entries: new Set(rows.map((r) => r.entry)).size, pinned: PINNED, pinned_ok: rows.length - blocked.length, blocked: blocked.length,
  blocked_entries: new Set(blocked.map((r) => r.entry)).size, blocked_codes: by(blocked, (r) => r.code!), compiled_with_exact_verified_version: rows.filter((r) => r.exact_pinned).length,
  chosen: by(rows.filter((r) => r.pinned_ok), (r) => r.chosen!), blocked_by_verified_minor: by(blocked, (r) => (exact(r.verified_compiler) ?? "?").split(".").slice(0, 2).join(".")),
  greedy_additional_pins: greedy.map((g) => ({ ...g, ...meta(g.version) })), unreachable_by_any_release: left.size };
writeFileSync(out, JSON.stringify({ summary, rows }, null, 1));
console.log(JSON.stringify({ ...summary, greedy_additional_pins: greedy }, null, 1));
