import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Ledger } from "../../apps/api/src/brain/loop/loop.js";
import { existsRepo, isSealedPath, n30LibraryFromMatrix, rate, readRepoFile, sha256, type ResolvedCandidate } from "./loop-candidates.js";
import { canonical, proposeEvents, runCandidate, sealedGate, validateProposal, type GateResult, type StageRecord } from "./run-candidate.js";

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
const THREAD = { uuid: "fe077795-0000-4000-8000-000000000015", message: 15 };
/** a complete (interim, unsigned) lead pass for the current prereg.json */
const fullPass = (over: Record<string, unknown> = {}) => ({ prereg_sha256: sha256(readFileSync(join(root, "pre/prereg.json"))), candidate: "T-1",
  sealed_command: "npx tsx code/grade.ts <sealed>", approver: "lead", council_thread: THREAD, ...over });

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "b11-"));
  put("eval/loop/ledger.json", JSON.stringify(ledger()));
  put("pre/prereg.md", "prereg text"); put("code/cand.ts", "code v1"); put("dev/data.json", JSON.stringify({ k: 3, n: 10 }));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));
const run = (o: { append?: boolean; dryRun?: boolean } = {}) => runCandidate("T-1", { root, adapters: { "T-1": T }, log: quiet, now: new Date("2026-12-05T00:00:00Z"), ...o });

describe("B11 stages: resume and invalidation", () => {
  it("a rerun with unchanged inputs resumes every stage but the sealed gate (never resumed)", () => {
    const a = run(); expect(Object.values(a.stages).every((s) => !s.resumed)).toBe(true);
    const b = run(); expect(Object.entries(b.stages).every(([k, s]) => s.resumed === (k !== "04-sealed-gate"))).toBe(true);
    expect(b.stages["04-sealed-gate"].record.output_sha256).toBe(a.stages["04-sealed-gate"].record.output_sha256);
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
    put(leadPass, JSON.stringify(fullPass({ prereg_sha256: "0".repeat(64) })));
    expect(sealedGate(root, T, leadPass).refusals).toEqual([expect.stringMatching(/prereg_sha256 000000000000 does not match the current prereg.json/)]);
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
    put(leadPass, JSON.stringify(fullPass()));
    expect(sealedGate(root, T, leadPass)).toMatchObject({ allowed: true, refusals: [], command: "npx tsx code/grade.ts <sealed>", prereg_sha256: pre });
    const r = run(); expect(r.stages["04-sealed-gate"].record.output).toMatchObject({ allowed: true });
    const ev = JSON.parse(readFileSync(join(root, "eval/loop/runs/T-1/ledger-proposal.json"), "utf8")).events;
    expect(ev[1]).toMatchObject({ stage: "test", kind: "waiting" });
  });
  it("refuses a candidate the ledger already graded", () => {
    pinAll(); put(leadPass, JSON.stringify(fullPass()));
    const graded = { ...T, improvement: { verdict: "fail" } as unknown as NonNullable<ResolvedCandidate["improvement"]> };
    expect(sealedGate(root, graded, leadPass)).toMatchObject({ allowed: false, command: null });
    expect(sealedGate(root, graded, leadPass).refusals[0]).toMatch(/already graded \(fail\)/);
  });
  it("a changed lead pass invalidates the gate stage", () => {
    pinAll(); run(); put(leadPass, JSON.stringify({ prereg_sha256: "x", by: "lead" }));
    expect(run().stages["04-sealed-gate"].resumed).toBe(false);
  });
  it("a pin of a sentinel string ('missing', 'none', 'absent') never passes, and a pinned file must exist", () => {
    for (const sentinel of ["missing", "none", "absent", "sealed: not hashed", "A".repeat(64)]) {
      preregPinning({ "pre/prereg.md": sha256("prereg text"), "code/cand.ts": sha256("code v1"), "code/gone.ts": sentinel });
      put(leadPass, JSON.stringify(fullPass()));
      const g = sealedGate(root, T, leadPass);
      expect(g.allowed).toBe(false);
      expect(g.refusals).toEqual(expect.arrayContaining([expect.stringMatching(/^code\/gone\.ts: pin .* is not a sha256/), "code/gone.ts: pinned file is absent"]));
    }
    // a well-formed pin of an absent file is refused too
    preregPinning({ "pre/prereg.md": sha256("prereg text"), "code/cand.ts": sha256("code v1"), "code/gone.ts": sha256("x") });
    put(leadPass, JSON.stringify(fullPass()));
    expect(sealedGate(root, T, leadPass).refusals).toEqual(["code/gone.ts: pinned file is absent"]);
  });
  it("the lead pass needs prereg sha, candidate, the exact sealed command, an approver and a council thread (uuid + message)", () => {
    pinAll();
    put(leadPass, JSON.stringify(fullPass())); expect(sealedGate(root, T, leadPass).allowed).toBe(true);
    const cases: Array<[Record<string, unknown>, RegExp]> = [
      [{ candidate: "N-30" }, /candidate "N-30" is not T-1/], [{ candidate: undefined }, /candidate null is not T-1/],
      [{ sealed_command: "npx tsx code/grade.ts <sealed> --extra" }, /sealed_command does not match/], [{ sealed_command: undefined }, /sealed_command does not match/],
      [{ approver: "" }, /names no approver/], [{ approver: undefined }, /names no approver/],
      [{ council_thread: undefined }, /council_thread.uuid/], [{ council_thread: { uuid: "fe077795", message: 15 } }, /council_thread.uuid/],
      [{ council_thread: { uuid: THREAD.uuid } }, /council_thread.message/], [{ council_thread: { uuid: THREAD.uuid, message: 0 } }, /council_thread.message/],
      [{ prereg_sha256: undefined }, /prereg_sha256 missing/],
    ];
    for (const [over, re] of cases) {
      put(leadPass, JSON.stringify(fullPass(over)));
      const g = sealedGate(root, T, leadPass); expect(g.allowed).toBe(false); expect(g.command).toBeNull();
      expect(g.refusals.some((r) => re.test(r))).toBe(true);
    }
    // the old two-field pass (prereg sha + by) no longer passes
    put(leadPass, JSON.stringify({ prereg_sha256: sha256(readFileSync(join(root, "pre/prereg.json"))), by: "lead" }));
    expect(sealedGate(root, T, leadPass).refusals.length).toBeGreaterThanOrEqual(4);
  });
  it("a forged 04-sealed-gate record (allowed: true, self-hash recomputed) is never resumed: the rerun still refuses", () => {
    pinAll(); run();
    const p4 = join(root, "eval/loop/runs/T-1/04-sealed-gate.json");
    const rec = JSON.parse(readFileSync(p4, "utf8")) as StageRecord<GateResult>;
    expect(rec.output.allowed).toBe(false);
    rec.output = { ...rec.output, allowed: true, refusals: [], command: "npx tsx code/grade.ts <sealed>" }; rec.output_sha256 = sha256(canonical(rec.output));
    writeFileSync(p4, JSON.stringify(rec));
    const logs: string[] = [];
    const b = runCandidate("T-1", { root, adapters: { "T-1": T }, log: (s) => logs.push(s), now: new Date("2026-12-05T00:00:00Z") });
    expect(b.stages["04-sealed-gate"].resumed).toBe(false);
    expect(b.stages["04-sealed-gate"].record.output).toMatchObject({ allowed: false, command: null });
    expect(logs.some((l) => /sealed gate: REFUSED/.test(l))).toBe(true); expect(logs.some((l) => /ALLOWED/.test(l))).toBe(false);
    expect((JSON.parse(readFileSync(p4, "utf8")) as StageRecord<GateResult>).output.allowed).toBe(false); // the forged record was overwritten
    const ev = JSON.parse(readFileSync(join(root, "eval/loop/runs/T-1/ledger-proposal.json"), "utf8")).events;
    expect(ev[1].detail).toMatch(/refused/);
  });
  it("the gate is recomputed on every run even with unchanged inputs (other stages resume)", () => {
    run(); const b = run();
    expect(b.stages["04-sealed-gate"].resumed).toBe(false);
    expect(Object.entries(b.stages).filter(([k]) => k !== "04-sealed-gate").every(([, v]) => v.resumed)).toBe(true);
  });
});

describe("B11 sealed paths through symlinks (built in the temp root; never a real sealed path)", () => {
  it("a file symlink into a sealed dir is refused, by read, by exists and by the gate", () => {
    put("eval/heldout/fake.txt", "FAKE-SEALED-CONTENT");
    symlinkSync(join(root, "eval/heldout/fake.txt"), join(root, "eval/loop/innocent.json"));
    expect(isSealedPath("eval/loop/innocent.json")).toBe(false); // the name alone looks innocent
    expect(() => readRepoFile(root, "eval/loop/innocent.json")).toThrow(/resolves \(through a symlink\) to the sealed path eval\/heldout\/fake.txt/);
    expect(() => existsRepo(root, "eval/loop/innocent.json")).toThrow(/sealed path/);
    preregPinning({ "pre/prereg.md": sha256("prereg text"), "code/cand.ts": sha256("code v1"), "eval/loop/innocent.json": sha256("FAKE-SEALED-CONTENT") });
    put("eval/loop/runs/T-1/lead-pass.json", JSON.stringify(fullPass()));
    const g = sealedGate(root, T, "eval/loop/runs/T-1/lead-pass.json");
    expect(g.allowed).toBe(false); expect(g.refusals.some((r) => /innocent.json: .*sealed path/.test(r))).toBe(true);
    expect(g.pinned.find((x) => x.path === "eval/loop/innocent.json")!.now).toBe("refused");
  });
  it("a directory symlink into a sealed dir is refused", () => {
    put("eval/heldout/fake.txt", "FAKE-SEALED-CONTENT");
    symlinkSync(join(root, "eval/heldout"), join(root, "eval/dl"));
    expect(() => readRepoFile(root, "eval/dl/fake.txt")).toThrow(/sealed path eval\/heldout\/fake.txt/);
  });
  it("a symlink to a lead pass inside a sealed dir is refused, and a link out of the repo is refused", () => {
    pinAll(); put("eval/blind/lp.json", "{}");
    mkdirSync(join(root, "eval/loop/runs/T-1"), { recursive: true });
    symlinkSync(join(root, "eval/blind/lp.json"), join(root, "eval/loop/runs/T-1/lead-pass.json"));
    expect(sealedGate(root, T, "eval/loop/runs/T-1/lead-pass.json").refusals.some((r) => /lead-pass.json: .*sealed path eval\/blind/.test(r))).toBe(true);
    const outside = mkdtempSync(join(tmpdir(), "b11-out-")); writeFileSync(join(outside, "x.json"), "{}");
    symlinkSync(join(outside, "x.json"), join(root, "eval/out.json"));
    expect(() => readRepoFile(root, "eval/out.json")).toThrow(/outside the repo/);
    rmSync(outside, { recursive: true, force: true });
  });
});

describe("B11 candidate ids", () => {
  it("rejects ids that are only dots or contain path separators, before creating any folder", () => {
    for (const id of [".", "..", "...", "a/b", "../x", "a\\b", "", "__proto__"]) {
      expect(() => runCandidate(id, { root, adapters: { "T-1": T }, log: quiet })).toThrow();
    }
    expect(existsSync(join(root, "eval/loop/runs"))).toBe(false);
    expect(existsSync(join(root, "eval/loop/x"))).toBe(false);
  });
  it("an unknown id creates no run folder", () => {
    expect(() => runCandidate("NOPE-1", { root, adapters: { "T-1": T }, log: quiet })).toThrow(/unknown candidate/);
    expect(existsSync(join(root, "eval/loop/runs/NOPE-1"))).toBe(false);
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
  it("memory is a proposal file only, explicitly not graded (never read as a pass)", () => {
    run(); const m = JSON.parse(readFileSync(join(root, "eval/loop/runs/T-1/memory-proposal.json"), "utf8"));
    expect(m.status).toBe("proposal_only"); expect(m.verdict).toBe("not_graded"); expect(m.record.lesson.verdict).toBe("not_graded");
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
