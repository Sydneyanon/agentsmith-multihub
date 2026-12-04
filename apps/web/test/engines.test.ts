// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Library } from "../src/view-library.js";
import { gateText, renderEngineDetail, renderEngineOverview, renderEngines, summaryLine, valueText } from "../src/view-engines.js";
import { REFRESH_MS } from "../src/live.js";
import { parseHash } from "../src/router.js";
import type { EngineEvaluation, EvalMeasurement } from "../src/types.js";

// Test fixture only (shapes of engine-evaluation/1); production values come from the API's evidence registry.
const meas = (over: Partial<EvalMeasurement>): EvalMeasurement => ({
  id: "m", component: "structural", metric: "recall.strict", set: { id: "heldout4", description: "Corpus 4 (synthetic)", kind: "synthetic_heldout" },
  numerator: 20, denominator: 38, clusters: null, exposure: "blind", exposure_evidence: "eval/exposure.json: heldout4 scored once", basis: "verified",
  engine_version: "structural-candidate-3@48d9a38", recorded_on: "2026-11-26", source: { path: "eval/results/heldout4-run1-candidate3-structural.json", sha256: "ab".repeat(32), pointer: "score.total.tp / (tp + fn)" },
  note: null, value: 20 / 38, interval95: { lower: 0.358, upper: 0.689 }, one_sided95: { lower: 0.38, upper: 0.665 },
  sufficiency: { sufficient: false, missing: ["codebase clusters not recorded", "95% interval width 0.332 > 0.30"] }, label: "INSUFFICIENT", band: "no_verdict",
  band_reason: "Not enough evidence: codebase clusters not recorded; 95% interval width 0.332 > 0.30", progress: null, ...over });
const recallOld = meas({ id: "old", engine_version: "structural-candidate-2@9c2d80e", recorded_on: "2026-11-20", numerator: 21, value: 21 / 38 });
const alarm = meas({ id: "fpr", metric: "fpr_ctrl", numerator: 1, denominator: 41, value: 1 / 41, band: "poor", progress: 0, band_reason: "Gate failed: 1 alarm(s); zero tolerance (sentinel-plan §6.1 (gate 0))",
  sufficiency: { sufficient: false, missing: ["K10 exercise minimum not recorded"] } });
const metricDefs = [
  { id: "recall.strict", label: "Strict recall", definition: "strictly matched seeds ÷ seeds", direction: "up" as const, kinds: ["producer"], gate: null, gateSource: null },
  { id: "fpr_ctrl", label: "False alarms on safe controls", definition: "alarmed exercised safe controls ÷ exercised safe controls", direction: "down" as const, kinds: "all_except_measurement_only", gate: "zero" as const, gateSource: "sentinel-plan §6.1 (gate 0)" },
  { id: "fidelity.replay", label: "Replay fidelity", definition: "replayed with agreement ÷ replayed", direction: "up" as const, kinds: ["measurement_only"], gate: null, gateSource: null },
];
const E: EngineEvaluation = {
  version: "engine-evaluation/1", generated_at: "2026-12-02T19:00:00.000Z", read_only: true, thresholds_source: "docs/architecture/sentinel-plan.md §6",
  registry: { version: "engine-evidence-registry/1", measurements: 3, sources: ["a", "b"], generator: "extract.ts" },
  metrics: metricDefs,
  components: [
    { component: { id: "structural", name: "Structural analyzer", kinds: ["producer"], deterministic: true, identities: ["structural-analyzer"], stepKeys: ["analyze_structure"], integration: "integrated", status: "Integrated.", evidence: "rehearsal-1" },
      metrics: [{ metric: "recall.strict", applicable: true, status: "measured", measurements: [meas({}), recallOld] }, { metric: "fpr_ctrl", applicable: true, status: "measured", measurements: [alarm] }, { metric: "fidelity.replay", applicable: false, status: "not_applicable", measurements: [] }],
      measured: 3, activity_in_this_database: [] },
    { component: { id: "grok", name: "Grok", kinds: ["producer"], deterministic: false, identities: [], stepKeys: [], integration: "not_an_engine", status: "Not operational as an engine.", evidence: "council" },
      metrics: [{ metric: "recall.strict", applicable: true, status: "not_measured", measurements: [] }, { metric: "fpr_ctrl", applicable: true, status: "not_measured", measurements: [] }, { metric: "fidelity.replay", applicable: false, status: "not_applicable", measurements: [] }],
      measured: 0, activity_in_this_database: null },
  ],
  comparisons: [],
  questions: [{ id: "Q1", question: "Which individual engine is currently best?", answerable: false, answer: "No verdict: none sufficient.", reasons: ["0 sufficient"], needs: "heldout5 (A22, A23)" }],
  machines: [{ id: "api", name: "API", state: "running", source: "this process", build: { commit: "c".repeat(40), image: null, built_at: null } },
    { id: "collector", name: "Bounty collector", state: "succeeded", source: "bounty_collection_runs", last_run: { started_at: "2026-12-02T18:56:00.000Z", finished_at: null, status: "succeeded", trigger: "schedule", started_by: "scheduler" }, last_24h: { runs: 24, succeeded: 24, by_watchdog: 0 } },
    { id: "worker", name: "Research worker", state: "not_activated", source: "config", connected_sessions: 0 },
    { id: "sentinel", name: "Sentinel (I8)", state: "not_built", source: "docs" }],
};

describe("Engine Evaluation view", () => {
  it("routes #/engines and #/engines/<id>", () => {
    expect(parseHash("#/engines")).toMatchObject({ name: "engines" });
    expect(parseHash("#/engines/structural")).toMatchObject({ name: "engines", id: "structural" });
  });

  it("shows numerator, denominator and the server's interval; never invents a threshold", () => {
    expect(valueText(meas({}))).toBe("20 / 38 = 52.6% (95% CI 35.8%–68.9%)");
    expect(gateText(metricDefs[0]!)).toMatch(/undefined/);
    expect(gateText(metricDefs[1]!)).toMatch(/exactly 0/);
  });

  it("overview: questions, machines, every component, and no overall score", () => {
    const el = renderEngineOverview(E); const text = el.textContent!;
    expect(text).toContain("Which individual engine is currently best?"); expect(text).toContain("No verdict yet");
    for (const s of ["Running", "Last run succeeded", "Not activated", "Not built", "STRUCTURAL ANALYZER", "GROK"]) expect(text).toContain(s);
    // a failed gate is never a "best result"
    expect(el.querySelector(".sn-lines .good")!.textContent).not.toContain("gate failed");
    expect(el.querySelector(".sn-lines .weak")!.textContent).toContain("False alarms on safe controls 1/41 (gate failed)");
    // the Grok tab says it is not an engine
    (el.querySelector('.sn-tabs button[data-id="grok"]') as HTMLElement).click();
    expect(el.textContent).toContain("Not operational as an engine");
    expect(text).toContain("no overall score");
    expect(text).not.toMatch(/overall score:\s*\d/i);
    expect(summaryLine(E)).toBe("3 measurements from 2 records; 0 sufficient for a verdict; 1 gate failure.");
  });

  it("detail: insufficient values are greyed with the missing conditions; a gate failure is shown as failing; not measured is never 0", () => {
    const el = renderEngineDetail(E, "structural");
    const ms = [...el.querySelectorAll(".eval-m")];
    expect(ms.length).toBe(3);
    expect(ms.every((m) => m.classList.contains("is-insufficient"))).toBe(true);
    expect(el.textContent).toContain("Not enough evidence: codebase clusters not recorded; 95% interval width 0.332 > 0.30");
    expect(el.textContent).toContain("Poor / failing"); expect(el.textContent).toContain("Gate failed: 1 alarm");
    expect(el.textContent).toContain("Not applicable");
    const grok = renderEngineDetail(E, "grok");
    expect(grok.textContent).toContain("Not measured"); expect(grok.querySelectorAll(".eval-m").length).toBe(0);
    expect(grok.textContent).not.toMatch(/\b0(\.0)?%/);
  });

  it("detail: every value carries its source, pointer, hash, version, date, exposure and basis", () => {
    const prov = renderEngineDetail(E, "structural").querySelector(".eval-prov")!.textContent!;
    for (const s of ["eval/results/heldout4-run1-candidate3-structural.json", "score.total.tp / (tp + fn)", "abababababababab", "structural-candidate-3@48d9a38", "2026-11-26", "blind: eval/exposure.json", "verified"]) expect(prov).toContain(s);
  });

  it("detail: history is oldest first; an unknown id says so", () => {
    const rows = [...renderEngineDetail(E, "structural").querySelectorAll("tbody tr")].map((r) => r.textContent!);
    expect(rows[0]).toContain("2026-11-20"); expect(rows[0]).toContain("candidate-2");
    expect(renderEngineDetail(E, "nope").textContent).toContain("Unknown engine");
  });

  it("the card leads with the newest engine version's results, largest sample first", async () => {
    const { headline } = await import("../src/view-engines.js");
    const c = E.components[0]!;
    const picked = headline(c);
    expect(picked.find((m) => m.metric === "recall.strict")!.engine_version).toBe("structural-candidate-3@48d9a38");
  });
});

describe("Sentinel overview with the Security Knowledge Library study", () => {
  const LIB = JSON.parse(readFileSync(join(import.meta.dirname, "fixtures", "library.json"), "utf8")) as Library;
  it("the Sentinel overview leads with both sections, and shows a loading error in their place when the library fails", () => {
    const e = E;
    const ok = renderEngineOverview(e, "structural", { ok: true, library: LIB });
    expect(ok.querySelector(".lc-grid")).not.toBeNull(); expect(ok.querySelector(".lc-req")).not.toBeNull();
    const bad = renderEngineOverview(e, "structural", { ok: false, title: "Network error", detail: "x" });
    expect(bad.querySelector("[role=alert]")!.textContent).toContain("could not be loaded"); expect(bad.querySelector(".lc-grid")).toBeNull();
  });
});

describe("Sentinel page refresh", () => {
  it("reloads every 15 s with a Live line and keeps the engine tab the user picked", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] }); vi.setSystemTime(new Date("2026-12-02T19:00:05Z"));
    try {
      let n = 0;
      const ctx = { go: vi.fn(), api: { get: async (p: string) => { if (p === "/v1/engine/evaluation") { n += 1; return E; } throw new Error(p); }, post: async () => ({}) } } as never;
      const el = renderEngines(ctx); document.body.append(el);
      await vi.waitFor(() => expect(el.querySelector(".sn-tabs [role=tab]")).not.toBeNull());
      const tabs = [...el.querySelectorAll<HTMLButtonElement>(".sn-tabs [role=tab]")];
      const other = tabs.find((b) => b.dataset.id !== "structural")!; other.click();
      await vi.advanceTimersByTimeAsync(REFRESH_MS); await vi.waitFor(() => expect(n).toBe(2));
      await vi.waitFor(() => expect(el.querySelector(".sn-tabs .on")?.getAttribute("data-id")).toBe(other.dataset.id));
      expect(el.querySelector(".freshness")!.className).toContain("is-live");
      el.remove();
    } finally { vi.useRealTimers(); }
  });
});
