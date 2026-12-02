import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buildReplay, renderReplayModule, REPLAY_SOURCE } from "./replay.js";
import { REPLAY } from "./replay.generated.js";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../../..");

describe("Mission Control replay", () => {
  it("the committed replay is exactly what the generator produces from the recorded rehearsal", () => {
    expect(readFileSync(join(here, "replay.generated.ts"), "utf8")).toBe(renderReplayModule(buildReplay(root)));
  });

  it("carries the record's current hash and says it is a replay of a synthetic fixture", () => {
    expect(REPLAY.source.sha256).toBe(createHash("sha256").update(readFileSync(join(root, REPLAY_SOURCE), "utf8")).digest("hex"));
    expect(REPLAY.label).toMatch(/^REPLAY/); expect(REPLAY.label).toMatch(/synthetic/); expect(REPLAY.label).toMatch(/not live/i);
    expect(REPLAY.stages.map((s) => s.key)).toEqual(["scout", "map", "propose", "approve", "investigate", "dossier"]);
  });

  it("every figure is the record's own (spot checks against the raw rehearsal evidence)", () => {
    const e = JSON.parse(readFileSync(join(root, REPLAY_SOURCE), "utf8"));
    const facts = (k: string) => Object.fromEntries(REPLAY.stages.find((s) => s.key === k)!.facts);
    expect(facts("investigate")["Leads (structural)"]).toBe(String(e.engine_accounting_run.structural.hypotheses));
    expect(facts("investigate")["Challenges"]).toBe(String(e.engine_accounting_run.challenge.evaluations_recorded));
    expect(Number(facts("investigate")["Supported"]) + Number(facts("investigate")["Weakened"]) + Number(facts("investigate")["Inconclusive"])).toBe(e.engine_accounting_run.challenge.evaluations_recorded);
    expect(facts("dossier")["Entries"]).toBe(String(e.dossier_summary.entries));
    expect(REPLAY.target.commit).toBe(e.pin.commit);
    for (const s of REPLAY.stages) expect(s.recorded_ms).toBeGreaterThanOrEqual(0);
  });

  it("the replay investigation has the run's own files, functions, leads and tiers", () => {
    const v = REPLAY.investigation;
    expect(v.files.map((f) => f.path)).toEqual(["contracts/Admin.sol", "contracts/Bank.sol", "contracts/Bank2.sol", "contracts/Misc.sol", "contracts/ModArg.sol"]);
    expect(v.files.find((f) => f.path === "contracts/Bank.sol")!.text).toBe(readFileSync(join(root, "eval/dev/contracts/Bank.sol"), "utf8"));
    expect(v.functions).toHaveLength(42); expect(v.leads).toHaveLength(18);
    const tiers: Record<string, number> = {}; for (const l of v.leads) tiers[l.tier] = (tiers[l.tier] ?? 0) + 1;
    expect(tiers).toEqual({ inconclusive: 15, weakened: 2, hypothesis: 1 }); // same-family support does not raise a tier
    expect(v.leads.find((l) => l.function === "withdrawBad")).toMatchObject({ class: "reentrancy", contract: "Bank", tier: "weakened" });
    expect(v.steps.map((s) => [s.key, s.ms])).toEqual([["acquire_repository", 322], ["analyze_structure", 245], ["challenge_leads", 339], ["build_dossier", 56]]);
  });
});
