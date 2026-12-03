import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { CANDIDATES, PROMOTIONS, promotionValid } from "./candidates.js";
import { candidateStage, forgeView, lessonStatus, promotionRequest, proposals, weaknesses } from "./forge.js";
import { LESSONS } from "./lessons.js";
import { QUALIFICATIONS } from "./qualification.generated.js";
import { qualify, SUITES } from "./qualify.js";

const ROOT = resolve(import.meta.dirname, "../../../../..");

describe("Forge: records are derived, never asserted", () => {
  it("the committed qualification record is exactly what the suites produce now (no hand-edited results)", () => {
    expect(SUITES.map((s) => qualify(ROOT, s))).toEqual(QUALIFICATIONS);
  });
  it("the web panel's Forge snapshot (apps/web/test/fixtures/forge.json) is exactly the record the API serves now", () => {
    const snap = JSON.parse(readFileSync(join(ROOT, "apps/web/test/fixtures/forge.json"), "utf8")) as unknown;
    expect(snap).toEqual(JSON.parse(JSON.stringify(forgeView())));
  });
  it("candidate #1 (H2 v2) qualifies on synthetic twins: fixes both defect cases, loses none", () => {
    const q = QUALIFICATIONS.find((x) => x.suite === "S-H2-STATE")!;
    expect(q.summary).toMatchObject({ cases: 11, incumbent_pass: 9, candidate_pass: 11, regressions: [] });
    expect(q.summary.fixed.sort()).toEqual(["state2/InheritedLedgerLines.sol", "state2/MultiGateIndirect.sol"]);
    expect(q.verdict).toBe("qualified-for-real-code-measurement");
  });
  it("no lesson is 'helped' from synthetic evidence; statuses follow candidates and qualification", () => {
    const st = Object.fromEntries(LESSONS.map((l) => [l.id, lessonStatus(l).status]));
    expect(st).toEqual({ L1: "fix-qualified-on-synthetic-twins", L2: "fix-qualified-on-synthetic-twins", L3: "fix-built", L4: "open", L5: "open", L6: "open", L7: "fix-qualified-on-synthetic-twins", L8: "open", L9: "fix-built", L10: "open", L11: "open" });
    expect(forgeView().learning).toEqual({ lessons_recorded: 11, lessons_helped_on_real_code: 0, improvements_measured: 0 });
  });
  it("every lesson and weakness points at committed evidence, and every proposal cites what it acts on", () => {
    for (const l of LESSONS) for (const e of l.evidence) expect(existsSync(join(ROOT, e)), `${l.id}: ${e}`).toBe(true);
    const ws = weaknesses(); for (const w of ws) for (const e of w.evidence) expect(existsSync(join(ROOT, e)), `${w.id}: ${e}`).toBe(true);
    expect(ws.map((w) => w.id).sort()).toEqual(["W-BLIND-K3", "W-MODEL-L1", "W-MODEL-L2", "W-MODEL-L7", "W-OVERLAP-LOOP-1", "W-REACH-CHALLENGE", "W-REACH-FOUNDRY", "W-REACH-LOOP-1"]);
    const ps = proposals(ws); for (const p of ps) { expect(p.addresses.length).toBeGreaterThan(0); for (const a of p.addresses) expect(ws.some((w) => w.id === a)).toBe(true); }
    expect(ps.map((p) => p.id)).toEqual(["P-MODEL-DEFECT", "P-REACH", "P-BLIND-K3", "P-OVERLAP"]);
    for (const c of CANDIDATES) { for (const l of c.acts_on) expect(LESSONS.some((x) => x.id === l)).toBe(true); if (c.proposal) expect(ps.some((p) => p.id === c.proposal)).toBe(true); }
  });
});

describe("Forge: the Brain proposes; it never promotes", () => {
  it("a promotion request is never granted and names what is missing", () => {
    for (const c of CANDIDATES) { const r = promotionRequest(c.id); expect(r.granted).toBe(false); expect(r.ready).toBe(false); expect(r.missing).toContain("the owner's approval"); }
    expect(candidateStage(CANDIDATES.find((c) => c.id === "C-H2-STATE-2")!).stage).toBe("qualified-for-real-code-measurement");
  });
  it("no promotion exists, and an invalid one would not count", () => {
    expect(PROMOTIONS).toEqual([]);
    expect(promotionValid({ candidate: "C-H2-STATE-2", approved_by_owner: { by: "owner", date: "2026-12-03" }, independent_review: { reviewer: "claude", author: "claude", record: "x" }, blind_measurement: "eval/dev/x" }).why)
      .toEqual(["the reviewer is not independent of the author", "no blind measurement record"]);
  });
  it("no code outside candidates.ts writes promotions", () => {
    const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? files(join(d, e.name)) : e.name.endsWith(".ts") && !e.name.endsWith(".test.ts") ? [join(d, e.name)] : []);
    const offenders = files(join(ROOT, "apps/api/src")).filter((f) => !f.endsWith("forge/candidates.ts")).filter((f) => /PROMOTIONS\s*(\.push|\[|=)|Promotion\s*=\s*\{/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });
});
