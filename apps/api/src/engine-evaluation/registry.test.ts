import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { COMPONENTS, METRICS, metricAppliesTo } from "./catalogue.js";
import { buildRegistry, renderRegistryModule } from "./extract.js";
import { REGISTRY } from "./registry.generated.js";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../../..");

describe("engine evidence registry", () => {
  it("the committed registry is exactly what the generator produces from the committed records (no hand edits, no stale values)", () => {
    expect(readFileSync(join(here, "registry.generated.ts"), "utf8")).toBe(renderRegistryModule(buildRegistry(root)));
  });

  it("every value names a source file whose current hash it carries", () => {
    for (const m of REGISTRY.measurements) {
      const sha = createHash("sha256").update(readFileSync(join(root, m.source.path), "utf8")).digest("hex");
      expect(m.source.sha256, m.id).toBe(sha);
      expect(m.source.pointer.length, m.id).toBeGreaterThan(5);
      expect(m.recorded_on, m.id).toMatch(/^\d{4}-\d\d-\d\d$/);
      expect(m.engine_version.length, m.id).toBeGreaterThan(2);
      expect(m.exposure_evidence.length, m.id).toBeGreaterThan(10);
    }
  });

  it("holds only real proportions of known metrics on components they apply to; nothing with a zero denominator", () => {
    expect(REGISTRY.measurements.length).toBeGreaterThan(20);
    for (const m of REGISTRY.measurements) {
      expect(Number.isInteger(m.numerator) && Number.isInteger(m.denominator) && m.denominator > 0 && m.numerator <= m.denominator, m.id).toBe(true);
      const metric = METRICS.find((x) => x.id === m.metric); const c = COMPONENTS.find((x) => x.id === m.component);
      expect(metric && c && metricAppliesTo(metric, c.kinds), m.id).toBe(true);
    }
    expect(new Set(REGISTRY.measurements.map((m) => m.id)).size).toBe(REGISTRY.measurements.length);
  });

  it("recomputes values from the records (spot checks against the raw files)", () => {
    const h4 = REGISTRY.measurements.find((m) => m.id === "structural:recall.strict:heldout4:heldout4-run1-candidate3-structural.json")!;
    const raw = JSON.parse(readFileSync(join(root, "eval/results/heldout4-run1-candidate3-structural.json"), "utf8")).score.total;
    expect([h4.numerator, h4.denominator]).toEqual([raw.tp, raw.tp + raw.fn]);
    expect(h4.engine_version).toBe("structural-candidate-3@48d9a38");
    const apex = REGISTRY.measurements.find((m) => m.id === "apex:coverage.contracts:usx:apex-shadow.json")!;
    expect([apex.numerator, apex.denominator]).toEqual([2, 15]);
    expect(REGISTRY.measurements.some((m) => m.component === "grok" || m.component === "combined" || m.component === "claude")).toBe(false);
  });

  it("breakdowns: per class, per rule and calibration, each recomputed from its record with its hash", () => {
    const by = (id: string) => REGISTRY.breakdowns.find((b) => b.id === id)!;
    const raw = JSON.parse(readFileSync(join(root, "eval/results/heldout4-run1-candidate3-structural.json"), "utf8")).score.perClass;
    for (const it of by("structural:per_class:heldout4").items) expect([it.numerator, it.denominator]).toEqual([raw[it.key].tp, raw[it.key].tp + raw[it.key].fn]);
    expect(by("baseline:per_class:heldout4").items.map((i) => i.key)).toEqual(by("structural:per_class:heldout4").items.map((i) => i.key));
    expect(by("weirdness:by_rule:smartbugs-h2").items.find((i) => i.key === "W4")).toEqual({ key: "W4", numerator: 5, denominator: 6 });
    const cal = by("weirdness:calibration:crytic");
    expect(cal.items.map((i) => i.key)).toEqual(["low", "medium", "high"]); expect(cal.items.reduce((n, i) => n + i.denominator, 0)).toBe(27);
    for (const b of REGISTRY.breakdowns) expect(b.source.sha256).toBe(createHash("sha256").update(readFileSync(join(root, b.source.path), "utf8")).digest("hex"));
  });

  it("every catalogue currentVersion names a version the registry actually records", async () => {
    const { COMPONENTS } = await import("./catalogue.js");
    for (const c of COMPONENTS.filter((x) => x.currentVersion)) expect(REGISTRY.measurements.some((m) => m.component === c.id && m.engine_version === c.currentVersion), c.id).toBe(true);
  });
});
