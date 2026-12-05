/**
 * Rule /2 label check (Grok b06039ef #24, step 10). PROPOSAL for Grok's review; not run. One run, on the plaintext --heldout directory,
 * after the builder and BEFORE tarring. It reads the label and code files IN CODE and prints only counts: no value, id, project, path or
 * name. Any error prints one fixed string.
 *
 * Per pair directory (pairs/<id>/label.json, vulnerable.sol, fixed.sol) it counts:
 *   - label.json whose sha256 is a label_sha256 of the committed eval/brief/N-12/heldout-2-manifest.json;
 *   - pairs whose (vulnerable, fixed, label) sha256 triple equals one manifest entry;
 *   - for each of the eight keys, labels where it is non-empty (label-check-1's keyCounts);
 *   - labels whose location.function is present in vulnerable.sol, and whose text differs in fixed.sol (functionText of the builder).
 * FULL = every count equals the manifest's pair count, and the pair triples are exactly the manifest's set, each once (Grok #28.2).
 * Both manifest copies (the committed repo copy and <heldout>/heldout-2-manifest.json) must be byte-identical (Grok #28.1). H numbers may be reported only on FULL (Grok #24.6).
 *
 *   npx tsx scripts/calibration/label-check-2.ts <the --heldout directory, outside the repository>
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { KEYS, keyCounts } from "./label-check-1.js";
import { functionText } from "./pairs-2.js";

const sha = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");
export type PairFiles = { label: string; vulnerable: string; fixed: string };
export type ManifestPair = { vulnerable_sha256: string; fixed_sha256: string; label_sha256: string };

/** counts only */
export function labelCounts(files: PairFiles[], manifest: ManifestPair[]): { lines: Array<[string, number]>; full: boolean } {
  const labelShas = new Set(manifest.map((p) => p.label_sha256));
  const triples = new Set(manifest.map((p) => `${p.vulnerable_sha256}|${p.fixed_sha256}|${p.label_sha256}`));
  const parsed = files.map((f) => { try { return JSON.parse(f.label) as Record<string, unknown>; } catch { return {}; } });
  const fnOf = (l: Record<string, unknown>) => { const loc = l.location as Record<string, unknown> | undefined; return typeof loc?.function === "string" ? loc.function : ""; };
  let present = 0; let changed = 0;
  files.forEach((f, i) => { const fn = fnOf(parsed[i]!); const v = fn ? functionText(f.vulnerable, fn) : ""; if (v) { present++; if (functionText(f.fixed, fn) !== v) changed++; } });
  const fileTriples = new Set(files.map((f) => `${sha(f.vulnerable)}|${sha(f.fixed)}|${sha(f.label)}`));
  const bijection = fileTriples.size === manifest.length && triples.size === manifest.length && [...fileTriples].every((t) => triples.has(t));
  const lines: Array<[string, number]> = [
    ["manifest pairs", manifest.length], ["pair directories", files.length],
    ["label.json matching a manifest label_sha256", files.filter((f) => labelShas.has(sha(f.label))).length],
    ["pairs whose vulnerable/fixed/label sha256 triple is a manifest entry", files.filter((f) => triples.has(`${sha(f.vulnerable)}|${sha(f.fixed)}|${sha(f.label)}`)).length],
    ...Object.entries(keyCounts(parsed)).map(([k, n]) => [`${k} non-empty`, n] as [string, number]),
    ["labelled function present in vulnerable.sol", present], ["labelled function changed in fixed.sol", changed],
  ];
  lines.push(["distinct pair triples, equal to the manifest's set", bijection ? fileTriples.size : 0]);
  const full = manifest.length > 0 && bijection && lines.every(([, n]) => n === manifest.length);
  return { lines, full };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) {
  try {
    const dir = process.argv[2]; const ROOT = resolve(new URL("../..", import.meta.url).pathname);
    if (!dir || resolve(dir) === ROOT || resolve(dir).startsWith(`${ROOT}/`)) { console.error("give the --heldout directory (outside the repository)"); process.exit(2); }
    const repoCopy = readFileSync(join(ROOT, "eval/brief/N-12/heldout-2-manifest.json")); const heldCopy = readFileSync(join(dir, "heldout-2-manifest.json"));
    if (!repoCopy.equals(heldCopy)) throw new Error("manifest copies differ"); // Grok #28.1: the committed copy and the heldout copy are byte-identical
    const manifest = (JSON.parse(repoCopy.toString("utf8")) as { pairs: ManifestPair[] }).pairs;
    const files = readdirSync(join(dir, "pairs")).map((id) => ({ label: readFileSync(join(dir, "pairs", id, "label.json"), "utf8"),
      vulnerable: readFileSync(join(dir, "pairs", id, "vulnerable.sol"), "utf8"), fixed: readFileSync(join(dir, "pairs", id, "fixed.sol"), "utf8") }));
    const { lines, full } = labelCounts(files, manifest);
    for (const [k, n] of lines) console.log(`[label-check-2] ${k}: ${n}`);
    console.log(`[label-check-2] keys checked: ${KEYS.length}; FULL: ${full ? "yes" : "no"}`);
    process.exit(full ? 0 : 1);
  } catch { console.error("[label-check-2] failed"); process.exit(1); }
}
