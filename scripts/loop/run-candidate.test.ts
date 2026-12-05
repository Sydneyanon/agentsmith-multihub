import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Ledger } from "../../apps/api/src/brain/loop/loop.js";
import { isSealedPath, n30LibraryFromMatrix, rate, readRepoFile, sha256, type ResolvedCandidate } from "./loop-candidates.js";
import { canonical, proposeEvents, runCandidate, sealedGate, validateProposal } from "./run-candidate.js";

let root: string;
const put = (rel: string, body: string) => { mkdirSync(dirname(join(root, rel)), { recursive: true }); writeFileSync(join(root, rel), body); };
const ledger = (): Ledger => ({ schema: "agentsmith-loop-ledger/1", generated_at: "2026-12-04T00:00:00Z", events: [{ id: "w1", at: "2026-12-04T00:00:00Z", stage: "weaknesses", kind: "completed", detail: "x", evidence: [] }],
  improvements: [], experience: [], retrievals: [], weaknesses: [], components: [], priorities: [], audit: "" });
const quiet = () => {};

/** a test candidate over committed-style files in the temp root */
const T: ResolvedCandidate = {
  id: "T-1", name: "test-candidate/1", source: "adapter", prereg_md: "pre/prereg.md", prereg_json: "pre/prereg.json", decision: null,
  frozen: ["pre/prereg.md", "code/cand.ts"], sealed_command: "npx tsx code/grade.ts <sealed>", improvement: null, blind_spot: "test",
  dev(r) { const b = readRepoFile(r, "dev/data.json"); const j = JSON.parse(b.toString("utf8")) as { k: number; n: number }; return { inputs: { "dev/data.json": sha256(b) }, cells: { recall: rate(j.k, j.n) } }; },
  claim(d) { return { label: "DEV", maturity: "tested_on_development_data", validated: false, claims: [`recall ${JSON.stringify(d.cells.recall)}`], checks: [], limits: ["dev only"] }; },
};
const preregPinning = (files: Record<string, string>) => put("pre/prereg.json", JSON.stringify({ files }));
const pinAll = () => preregPinning({ "pre/prereg.md": sha256("prereg text"), "code/cand.ts": sha256("code v1") });

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "b11-"));
  put("eval/loop/ledger.json", JSON.stringify(ledger()));
  put("pre/prereg.md", "prereg text"); put("code/cand.ts", "code v1"); put("dev/data.json", JSON.stringify({ k: 3, n: 10 }));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));
const run = (o: { append?: boolean; dryRun?: boolean } = {}) => runCandidate("T-1", { root, adapters: { "T-1": T }, log: quiet, now: new Date("2026-12-05T00:00:00Z"), ...o });

describe("B11 stages: resume and invalidation", () => {
  it("a rerun with unchanged inputs resumes every stage", () => {
    const a = run(); expect(Object.values(a.stages).every((s) => !s.resumed)).toBe(true);
    const b = run(); expect(Object.values(b.stages).every((s) => s.resumed)).toBe(true);
    expect(b.stages["03-claim"].record.output_sha256).toBe(a.stages["03-claim"].record.output_sha256);
  });
  it("a changed dev input recomputes the dev stage and every stage after it, and leaves resolve resumed", () => {
    run(); put("dev/data.json", JSON.stringify({ k: 4, n: 10 }));
    const b = run();
    expect(b.stages["01-resolve"].resumed).toBe(true);
    for (const s of ["02-dev-cells", "03-claim", "04-sealed-gate", "05-sentinel", "06-ledger", "07-memory"] as const) expect(b.stages[s].resumed).toBe(false);
  });
  it("a tampered stage record is recomputed, not trusted", () => {
    run(); const p = join(root, "eval/loop/runs/T-1/03-claim.json");
    const rec = JSON.parse(readFileSync(p, "utf8")); rec.output.validated = true; writeFileSync(p, JSON.stringify(rec));
    const b = run(); expect(b.stages["03-claim"].resumed).toBe(false); expect((b.stages["03-claim"].record.output as { validated: boolean }).validated).toBe(false);
  });
  it("canonical hashing ignores key order", () => { expect(canonical({ b: 1, a: [{ d: 2, c: 3 }] })).toBe(canonical({ a: [{ c: 3, d: 2 }], b: 1 })); });
});

describe("B11 sealed gate", () => {
  const leadPass = "eval/loop/runs/T-1/lead-pass.json";
  it("refuses with no prereg.json", () => { expect(sealedGate(root, T, leadPass)).toMatchObject({ allowed: false, refusals: ["no prereg.json for T-1"], command: null }); });
  it("refuses when a frozen file is not pinned, or a pin no longer matches", () => {
    preregPinning({ "pre/prereg.md": sha256("prereg text") });
    expect(sealedGate(root, T, leadPass).refusals).toContain("frozen file code/cand.ts is not pinned by pre/prereg.json");
    pinAll(); put("code/cand.ts", "code v2");
    expect(sealedGate(root, T, leadPass).refusals.some((r) => r.startsWith("code/cand.ts: pinned"))).toBe(true);
  });
  it("refuses without a lead pass, or with a lead pass naming another prereg sha", () => {
    pinAll();
    expect(sealedGate(root, T, leadPass).refusals).toEqual([`no lead approval: ${leadPass} is absent`]);
    put(leadPass, JSON.stringify({ prereg_sha256: "0".repeat(64), by: "lead" }));
    expect(sealedGate(root, T, leadPass).refusals[0]).toMatch(/names prereg sha256 000000000000, the current prereg.json is/);
  });
  it("refuses to hash a pinned sealed path, never opening it", () => {
    preregPinning({ "pre/prereg.md": sha256("prereg text"), "code/cand.ts": sha256("code v1"), "eval/heldout9/x.json": "ab" });
    const g = sealedGate(root, T, leadPass);
    expect(g.allowed).toBe(false); expect(g.pinned.find((p) => p.path === "eval/heldout9/x.json")!.now).toBe("sealed: not hashed");
    expect(() => readRepoFile(root, "eval/benchmark-b/manifest.json")).toThrow(/sealed path/);
    for (const p of ["eval/heldout", "eval/heldout3/a", "eval/adjudications/x", "eval/blind/y", "eval/dev-pool/z", "eval/usx-vs/q", "./eval/benchmark-b", "../x"]) expect(isSealedPath(p)).toBe(true);
    expect(isSealedPath("eval/brief/N-30/prereg.json")).toBe(false);
  });
  it("when allowed, it only returns the command; the run still never grades", () => {
    pinAll(); const pre = sha256(readFileSync(join(root, "pre/prereg.json")));
    put(leadPass, JSON.stringify({ prereg_sha256: pre, by: "lead" }));
    expect(sealedGate(root, T, leadPass)).toMatchObject({ allowed: true, refusals: [], command: "npx tsx code/grade.ts <sealed>", prereg_sha256: pre });
    const r = run(); expect(r.stages["04-sealed-gate"].record.output).toMatchObject({ allowed: true });
    const ev = JSON.parse(readFileSync(join(root, "eval/loop/runs/T-1/ledger-proposal.json"), "utf8")).events;
    expect(ev[1]).toMatchObject({ stage: "test", kind: "waiting" });
  });
  it("refuses a candidate the ledger already graded", () => {
    pinAll(); const pre = sha256(readFileSync(join(root, "pre/prereg.json"))); put(leadPass, JSON.stringify({ prereg_sha256: pre, by: "lead" }));
    const graded = { ...T, improvement: { verdict: "fail" } as unknown as NonNullable<ResolvedCandidate["improvement"]> };
    expect(sealedGate(root, graded, leadPass)).toMatchObject({ allowed: false, command: null });
    expect(sealedGate(root, graded, leadPass).refusals[0]).toMatch(/already graded \(fail\)/);
  });
  it("a changed lead pass invalidates the gate stage", () => {
    pinAll(); run(); put(leadPass, JSON.stringify({ prereg_sha256: "x", by: "lead" }));
    expect(run().stages["04-sealed-gate"].resumed).toBe(false);
  });
});

describe("B11 ledger proposal", () => {
  it("proposed events validate against the ledger in memory and do not write it without --append", () => {
    const before = readFileSync(join(root, "eval/loop/ledger.json"), "utf8");
    const r = run(); expect(r.stages["06-ledger"].record.output).toMatchObject({ problems: [] });
    expect(readFileSync(join(root, "eval/loop/ledger.json"), "utf8")).toBe(before);
    run({ append: true, dryRun: true }); expect(readFileSync(join(root, "eval/loop/ledger.json"), "utf8")).toBe(before);
  });
  it("--append writes the events once, and a rerun sees them already in the ledger", () => {
    run({ append: true });
    const l = JSON.parse(readFileSync(join(root, "eval/loop/ledger.json"), "utf8")) as Ledger;
    expect(l.events.map((e) => e.stage)).toEqual(["weaknesses", "improve", "test"]);
    expect(l.improvements).toEqual([]);
    const again = run({ append: true });
    expect(again.stages["06-ledger"].record.output).toMatchObject({ problems: [] });
    expect((JSON.parse(readFileSync(join(root, "eval/loop/ledger.json"), "utf8")) as Ledger).events).toHaveLength(3);
  });
  it("the validator catches a proposal earlier than the ledger, a dangling input and a duplicate id", () => {
    const l = ledger(); const gate = { allowed: false, refusals: ["r"], prereg_sha256: null, pinned: [], command: null, note: "" };
    const ev = proposeEvents(T, "a".repeat(64), gate, "b".repeat(64), l, new Date("2020-01-01T00:00:00Z"), { claim: "c", gate: "g" });
    expect(ev[0]!.at).toBe("2026-12-04T00:00:00Z"); // never earlier than the last event
    expect(validateProposal(l, ev)).toEqual([]);
    expect(validateProposal(l, [{ ...ev[1]!, inputs: ["nope"] }])).toEqual([`event ${ev[1]!.id}: input nope is not an earlier event`]);
    expect(validateProposal(l, [{ ...ev[0]!, at: "2020-01-01T00:00:00Z" }])[0]).toMatch(/append-only/);
    expect(validateProposal(l, [ev[0]!, ev[0]!])[0]).toMatch(/duplicate event/);
    expect(ev.map((e) => e.kind)).toEqual(["completed", "waiting"]);
  });
  it("memory is a proposal file only, with no verdict", () => {
    run(); const m = JSON.parse(readFileSync(join(root, "eval/loop/runs/T-1/memory-proposal.json"), "utf8"));
    expect(m.status).toBe("proposal_only"); expect(m.record.lesson.verdict).toBeUndefined();
    const s = JSON.parse(readFileSync(join(root, "eval/loop/runs/T-1/sentinel-packet.json"), "utf8"));
    expect(JSON.stringify(s)).not.toContain("recall {"); expect(s.withheld[0]).toMatch(/03-claim/);
  });
});

describe("N-30 dev cells from the matrix", () => {
  const row = (entry: string, cls: string, slither: string, unmapped: string[]) => ({ entry, class: cls, vulnerable: { slither: { result: slither } }, fixed: {}, has_fixed: false, unmapped_signal: unmapped });
  it("counts timestamp for time-manipulation only, and its class precision over every file it marks", () => {
    const r = n30LibraryFromMatrix([row("t1", "time-manipulation", "missed", ["timestamp"]), row("t2", "time-manipulation", "missed", []), row("r1", "reentrancy", "detected", ["timestamp"]),
      row("r2", "reentrancy", "not_analysed", ["timestamp"])]);
    expect(r.recall_incumbent).toMatchObject({ k: 0, n: 2 }); expect(r.recall_candidate).toMatchObject({ k: 1, n: 2 });
    expect(r.class_precision).toMatchObject({ k: 1, n: 2 }); expect(r.time_manipulation_fixed_analysed).toBe(0);
  });
});
