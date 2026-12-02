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
});
