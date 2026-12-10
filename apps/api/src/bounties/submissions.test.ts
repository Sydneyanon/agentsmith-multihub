import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ackBody, actionBodies, CLOSED, countsOf, daysWaiting, scrubDbError, STATUS_FLOW, STATUSES, SubmissionError, submissionBody, submitPackage, acknowledgeOutcomes } from "./submissions.js";

// Submissions (0058), without a database: the worker's body contract (live only, strict, sizes), the owner's bodies, the status flow,
// days waiting, the counts and the log scrubbing. Auth, the routes, the transitions in the database, the feed, reduce-on-ack, the
// lessons and the rollback are in integration/submissions.integration.test.ts. INVENTED sample data only.
const body = (over: Record<string, unknown> = {}) => ({ mode: "live", package_key: "sample-2026-12-09.vault-c1", programme: "SAMPLE Vault Protocol", platform: "SampleBounty",
  title: "SAMPLE: last withdrawer is short-paid", summary: "SAMPLE: rounding leaves the last withdrawer short by a few wei per share", bug_class: "rounding",
  amount_at_risk_usd: 12500.5, report_text: "SAMPLE REPORT\nline two", proof_text: "SAMPLE PROOF\n[PASS] test_sample()", ...over });

describe("the worker's package body", () => {
  it("accepts the documented body; optional fields may be left out or null", () => {
    expect(submissionBody.parse(body()).bug_class).toBe("rounding");
    const minimal = submissionBody.parse({ mode: "live", package_key: "k-1", programme: "P", platform: "X", title: "T", summary: "S", bug_class: "x" });
    expect([minimal.report_text, minimal.proof_text, minimal.amount_at_risk_usd, minimal.bounty_program_id]).toEqual([undefined, undefined, undefined, undefined]);
    expect(() => submissionBody.parse(body({ report_text: null, proof_text: null, amount_at_risk_usd: null, bounty_program_id: null }))).not.toThrow();
    expect(() => submissionBody.parse(body({ bounty_program_id: "0b6c3c0e-8d7e-4c55-9d38-5f0f8f1f3a11" }))).not.toThrow();
    expect(() => submissionBody.parse(body({ report_text: "x".repeat(200_000) }))).not.toThrow();
    // the run that made it (optional; the same key shape as the progress and results feeds)
    expect(submissionBody.parse(body({ run_key: "sample-2026-12-09.vault" })).run_key).toBe("sample-2026-12-09.vault");
    expect(minimal.run_key).toBeUndefined();
    expect(submissionBody.parse(body({ run_key: null })).run_key).toBeNull();
  });
  for (const [what, over] of [
    ["practice mode", { mode: "practice" }], ["no mode", { mode: undefined }], ["an unknown field", { extra: 1 }], ["a status", { status: "paid" }], ["an outcome", { paid_usd: 5 }],
    ["extracted_at", { extracted_at: "2026-12-09T00:00:00Z" }], ["created_by", { created_by: "claude" }], ["an upper-case key", { package_key: "Key-1" }], ["a two-character key", { package_key: "ab" }],
    ["a programme over 120", { programme: "x".repeat(121) }], ["a two-line title", { title: "a\nb" }], ["a summary over 300", { summary: "x".repeat(301) }], ["an empty summary", { summary: "  " }],
    ["a bug class with spaces", { bug_class: "access control" }], ["an upper-case bug class", { bug_class: "Rounding" }], ["a negative amount", { amount_at_risk_usd: -1 }],
    ["a fraction of a cent", { amount_at_risk_usd: 1.005 }], ["a report over 200,000", { report_text: "x".repeat(200_001) }], ["a proof with NUL", { proof_text: "a\u0000b" }],
    ["a blank report", { report_text: "   " }], ["an upper-case run key", { run_key: "Run-1" }], ["a two-character run key", { run_key: "ab" }], ["a run key with a space", { run_key: "run 1" }], ["a bounty id that is not a uuid", { bounty_program_id: "abc" }],
  ] as const) it(`refuses ${what}`, () => { expect(() => submissionBody.parse(body(over as Record<string, unknown>))).toThrow(); });
  it("the route function itself refuses anyone but claude and anything but live", async () => {
    await expect(submitPackage(undefined as never, { participant: "grok", tokenId: "t" }, submissionBody.parse(body()))).rejects.toMatchObject({ code: "participant_not_allowed", status: 403 });
    await expect(submitPackage(undefined as never, { participant: "claude", tokenId: "t" }, { ...submissionBody.parse(body()), mode: "practice" as never })).rejects.toMatchObject({ code: "live_only", status: 400 });
    await expect(acknowledgeOutcomes(undefined as never, { participant: "gpt", tokenId: "t" }, ackBody.parse({ items: [{ package_key: "k-1", lesson_text: "L" }] }))).rejects.toBeInstanceOf(SubmissionError);
  });
});

describe("the acknowledgement body", () => {
  it("takes 1 to 20 keys with a lesson each, each key once", () => {
    expect(ackBody.parse({ items: [{ package_key: "k-1", lesson_text: "root cause\nwhy rejected" }] }).items).toHaveLength(1);
    expect(() => ackBody.parse({ items: [] })).toThrow();
    expect(() => ackBody.parse({ items: Array.from({ length: 21 }, (_, i) => ({ package_key: `k-${i}`, lesson_text: "L" })) })).toThrow();
    expect(() => ackBody.parse({ items: [{ package_key: "k-1", lesson_text: "L" }, { package_key: "k-1", lesson_text: "M" }] })).toThrow();
    expect(() => ackBody.parse({ items: [{ package_key: "k-1" }] })).toThrow();
    expect(() => ackBody.parse({ items: [{ package_key: "k-1", lesson_text: "x".repeat(20_001) }] })).toThrow();
    expect(() => ackBody.parse({ items: [{ package_key: "k-1", lesson_text: "L", report_text: "x" }] })).toThrow();
    expect(() => ackBody.parse({ items: [{ package_key: "k-1", lesson_text: "L" }], reduce: false })).toThrow();
  });
});

describe("the owner's bodies and the status flow", () => {
  it("each action takes exactly its fields", () => {
    expect(actionBodies.sent.parse({ sent_on: "2026-12-09", platform_ref: "SAMPLE-123" }).platform_ref).toBe("SAMPLE-123");
    expect(() => actionBodies.sent.parse({})).toThrow(); expect(() => actionBodies.sent.parse({ sent_on: "2026-02-30" })).toThrow(); expect(() => actionBodies.sent.parse({ sent_on: "9 Dec" })).toThrow();
    expect(() => actionBodies.paid.parse({})).toThrow(); expect(() => actionBodies.paid.parse({ paid_usd: -5 })).toThrow(); expect(actionBodies.paid.parse({ paid_usd: 2500 }).paid_usd).toBe(2500);
    expect(() => actionBodies.rejected.parse({})).toThrow(); expect(() => actionBodies.rejected.parse({ reason: "a\nb" })).toThrow(); expect(actionBodies.rejected.parse({ reason: "out of scope" }).reason).toBe("out of scope");
    expect(() => actionBodies.not_sending.parse({})).toThrow(); expect(() => actionBodies.duplicate.parse({ extra: 1 })).toThrow(); expect(() => actionBodies.more_info.parse({ status: "paid" })).toThrow();
  });
  it("no outcome before it was sent (except not sending from ready); closed is final", () => {
    expect(STATUS_FLOW.ready).toEqual(["sent", "not_sending"]);
    for (const s of ["paid", "duplicate", "rejected", "more_info"] as const) expect(STATUS_FLOW.ready).not.toContain(s);
    for (const c of CLOSED) expect(STATUS_FLOW[c]).toEqual([]);
    expect(STATUS_FLOW.sent).not.toContain("not_sending"); expect(STATUS_FLOW.more_info).toContain("sent");
    expect(Object.keys(STATUS_FLOW).sort()).toEqual([...STATUSES].sort());
  });
  it("the database guard trigger allows exactly the same flow", () => {
    const sql = readFileSync(join(__dirname, "..", "..", "..", "..", "db", "migrations", "0058_hunt_submissions.sql"), "utf8");
    expect(sql).toContain("(OLD.status = 'ready' AND NEW.status IN ('sent', 'not_sending'))");
    expect(sql).toContain("(OLD.status = 'sent' AND NEW.status IN ('more_info', 'paid', 'duplicate', 'rejected'))");
    expect(sql).toContain("(OLD.status = 'more_info' AND NEW.status IN ('sent', 'paid', 'duplicate', 'rejected'))");
  });
});

describe("days waiting and the counts", () => {
  const now = new Date("2026-12-20T12:00:00Z");
  it("ready counts from arrival, sent from the sending day, closed is not waiting", () => {
    expect(daysWaiting({ status: "ready", sent_on: null, created_at: "2026-12-18T09:00:00Z" }, now)).toBe(2);
    expect(daysWaiting({ status: "sent", sent_on: "2026-12-10", created_at: "2026-12-01T00:00:00Z" }, now)).toBe(10);
    expect(daysWaiting({ status: "more_info", sent_on: "2026-12-20", created_at: "2026-12-01T00:00:00Z" }, now)).toBe(0);
    for (const s of CLOSED) expect(daysWaiting({ status: s, sent_on: "2026-12-10", created_at: "2026-12-01T00:00:00Z" }, now)).toBeNull();
  });
  it("counts: ready, waiting (sent and more information asked), closed and the money paid", () => {
    expect(countsOf([{ status: "ready", paid_usd: null }, { status: "sent", paid_usd: null }, { status: "more_info", paid_usd: null }, { status: "paid", paid_usd: 1000.25 }, { status: "paid", paid_usd: 500 },
      { status: "rejected", paid_usd: null }, { status: "not_sending", paid_usd: null }])).toEqual({ ready: 1, waiting: 2, closed: 4, paid_usd: 1500.25 });
  });
});

describe("SAFETY: a database error never carries a row to a log", () => {
  it("drops detail, where and everything else but the code, the constraint and the column", () => {
    const pg = Object.assign(new Error("new row for relation \"hunt_submissions\" violates check constraint \"x\""), { code: "23514", constraint: "hunt_submissions_rejected_reason",
      detail: "Failing row contains (1, SAMPLE SECRET REPORT TEXT)", where: "SQL statement SAMPLE SECRET", table: "hunt_submissions", schema: "public" });
    const out = scrubDbError(pg) as Error & Record<string, unknown>;
    expect(out).not.toBe(pg);
    expect(JSON.stringify({ ...out, message: out.message, stack: out.stack })).not.toMatch(/SECRET/);
    expect([out.code, out.constraint]).toEqual(["23514", "hunt_submissions_rejected_reason"]);
    expect(out.detail).toBeUndefined(); expect(out.where).toBeUndefined();
    expect((scrubDbError(new Error("SAMPLE SECRET in a plain error")) as Error).message).not.toMatch(/SECRET/);
    const own = new SubmissionError("not_found", 404, "x"); expect(scrubDbError(own)).toBe(own);
  });
  it("the module never calls a logger and the routes never log a body", () => {
    const root = join(__dirname, "..", "..", "..", "..");
    for (const f of ["apps/api/src/bounties/submissions.ts"]) expect(readFileSync(join(root, f), "utf8")).not.toMatch(/console\.|\.log\.(info|warn|error|debug)|request\.log/);
    const council = readFileSync(join(root, "apps/api/src/council/api.ts"), "utf8");
    const block = council.slice(council.indexOf('app.post("/v1/council/participant/submissions"'), council.indexOf('app.post("/v1/council/participant/hack-notes"'));
    expect(block.length).toBeGreaterThan(500); expect(block).not.toMatch(/\.log\./);
  });
});
