import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { REAL_MISSES } from "./real-misses.generated.js";
import { SCORING_RESULT_GLOBS, SCORING_SOURCES } from "./sources.js";
import { weaknesses } from "./forge.js";

const ROOT = resolve(import.meta.dirname, "../../../../..");
// the files a glob of the form "<dir>/<star>/<name>" names (the only form SCORING_RESULT_GLOBS uses)
function expand(glob: string): string[] {
  const m = /^(.+)\/\*\/([^/*]+)$/.exec(glob); if (!m) throw new Error(`unsupported glob ${glob}`);
  const [, dir, name] = m as unknown as [string, string, string];
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(join(ROOT, dir, d.name, name))).map((d) => `${dir}/${d.name}/${name}`);
}

describe("Forge weakness sources: registered, pinned, read", () => {
  it("every scoring result in the repository is a registered source (a new result cannot exist unseen by the Forge)", () => {
    const found = SCORING_RESULT_GLOBS.flatMap(expand).sort();
    expect(found.length).toBeGreaterThan(0);
    expect(found).toEqual(SCORING_SOURCES.map((s) => s.path).sort());
  });
  it("each source's generated copy is the committed file byte for byte (sha256) and holds the same content", () => {
    for (const s of SCORING_SOURCES) {
      const raw = readFileSync(join(ROOT, s.path));
      expect(createHash("sha256").update(raw).digest("hex"), s.path).toBe(s.sha256);
      expect(s.data_kind).toBe("dev");
    }
    expect(JSON.parse(readFileSync(join(ROOT, SCORING_SOURCES[0]!.path), "utf8"))).toEqual(REAL_MISSES);
  });
  it("the real-pair source is dev only and agrees with the Phase 1 scoreboard's miss split (27 of 31: 17, 6, 2, 2)", () => {
    expect([REAL_MISSES.data_kind, REAL_MISSES.heldout, REAL_MISSES.n, REAL_MISSES.missed]).toEqual(["dev", false, 31, 27]);
    const sb = JSON.parse(readFileSync(join(ROOT, "eval/brief/P1-scoreboard/scoreboard.json"), "utf8")) as { metrics: { "2_still_missed": { missed: number; by_reason: Record<string, number> } } };
    const want = Object.fromEntries(Object.entries(sb.metrics["2_still_missed"].by_reason).filter(([, v]) => v > 0));
    expect(REAL_MISSES.by_reason).toEqual(want);
    expect(REAL_MISSES.missed).toBe(sb.metrics["2_still_missed"].missed);
  });
  it("every engine-candidate miss lands in one capability-gap weakness, every N-30 miss in one mapping weakness, every location miss in one location weakness", () => {
    const ws = weaknesses();
    const want = (m: (typeof REAL_MISSES.misses)[number]) => (m.route === "N-30" ? `W-MAP-${m.id}` : m.route === "function-attribution" ? `W-LOC-${m.id}` : `W-GAP-${m.needed_capability}`);
    for (const m of REAL_MISSES.misses) {
      const hits = ws.filter((w) => w.statement.includes(m.id) && (w.id.startsWith("W-GAP-") || w.kind === "mapping" || w.kind === "location"));
      expect(hits.map((w) => w.id), m.id).toEqual([want(m)]);
    }
  });
});
