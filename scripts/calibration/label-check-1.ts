/**
 * Rule /1 label structure check (Grok b06039ef #7 B1). PROPOSAL for Grok's review; not run.
 *
 * pairs.ts (/1) wrote each held-out label.json with JSON.stringify(o, Object.keys(o).sort()): an array replacer, which is an allow-list
 * at every level, so nested keys not named at the top level are dropped. This check reads the custody copy's label files IN CODE and
 * prints only counts: how many label files, how many hash to a label_sha256 of the committed /1 manifest, and for each key how many
 * labels carry it non-empty. No value, id, project or path is printed.
 *
 *   npx tsx scripts/calibration/label-check-1.ts <held-out /1 directory outside the repository>
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

export const KEYS = ["location.contract", "location.function", "location.lines", "provenance.path", "provenance.repository", "provenance.fixed_commit", "confirmation.levels", "confirmation.finding"] as const;
/** counts of labels whose dotted key is present and non-empty */
export function keyCounts(labels: unknown[]): Record<string, number> {
  const get = (o: unknown, k: string) => k.split(".").reduce<unknown>((x, p) => (x && typeof x === "object" ? (x as Record<string, unknown>)[p] : undefined), o);
  const nonEmpty = (v: unknown) => v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && v.length === 0) && !(typeof v === "object" && !Array.isArray(v) && Object.keys(v as object).length === 0);
  return Object.fromEntries(KEYS.map((k) => [k, labels.filter((l) => nonEmpty(get(l, k))).length]));
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) {
  try {
    const dir = process.argv[2]; const ROOT = resolve(new URL("../..", import.meta.url).pathname);
    if (!dir || resolve(dir).startsWith(`${ROOT}/`)) { console.error("give the /1 held-out directory (outside the repository)"); process.exit(2); }
    const manifest = JSON.parse(readFileSync(join(ROOT, "eval/brief/Q-017/heldout-manifest.json"), "utf8")) as { pairs: Array<{ label_sha256: string }> };
    const want = new Set(manifest.pairs.map((p) => p.label_sha256));
    const texts = readdirSync(join(dir, "pairs")).map((id) => readFileSync(join(dir, "pairs", id, "label.json"), "utf8"));
    const matched = texts.filter((t) => want.has(createHash("sha256").update(t).digest("hex"))).length;
    console.log(`[label-check-1] label files ${texts.length}; matching a manifest label_sha256 ${matched} of ${want.size}`);
    for (const [k, n] of Object.entries(keyCounts(texts.map((t) => JSON.parse(t))))) console.log(`[label-check-1] ${k} non-empty: ${n}`);
  } catch { console.error("[label-check-1] failed"); process.exit(1); }
}
