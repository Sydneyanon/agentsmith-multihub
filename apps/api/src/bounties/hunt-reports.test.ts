import { describe, expect, it } from "vitest";
import { huntReportBody, shapeHuntReport, submitHuntReport } from "./hunt-reports.js";

// Hunt reports (0054), without a database: the body contract the claude participant route accepts, and the derived proven/total
// counts. Auth, versions, append-only, the daily limit, the owner routes and the rollback are in
// integration/hunt-reports.integration.test.ts.
const claim = (over: Record<string, unknown> = {}) => ({ title: "SYNTHETIC withdraw can be called twice", severity: "high", plain: "Someone can take the same money out twice.", proof: "replayed", ...over });
const body = (over: Record<string, unknown> = {}) => ({ slug: "synthetic-vault-2026", title: "SYNTHETIC Vault contest", platform: "Code4rena", contest_url: "https://contests.example/vault",
  status: "ready_for_owner", pool_usd: 100000, est_payout_usd: 4000, summary: "SYNTHETIC: two possible problems, one proven.", claims: [claim(), claim({ severity: "low", proof: "not_replayed", proof_command: "forge test --mt testTwice", est_payout_usd: 250, crowding: "likely found by many" })],
  tokens_used: 1200000, ...over });

describe("the submission contract", () => {
  it("accepts the documented body; pool, payout and tokens may be null or left out", () => {
    expect(huntReportBody.parse(body()).claims).toHaveLength(2);
    const minimal = huntReportBody.parse(body({ pool_usd: undefined, est_payout_usd: undefined, tokens_used: undefined, claims: [] }));
    expect([minimal.pool_usd, minimal.est_payout_usd, minimal.tokens_used]).toEqual([null, null, null]);
    expect(() => huntReportBody.parse(body({ pool_usd: null, status: "hunting" }))).not.toThrow();
    expect(() => huntReportBody.parse(body({ status: "nothing_found", claims: [] }))).not.toThrow();
    expect(() => huntReportBody.parse(body({ slug: "a".repeat(100) }))).not.toThrow();
  });
  for (const [what, over] of [
    ["an unknown field", { extra: 1 }], ["a version (the hub numbers versions)", { version: 3 }], ["created_by in the body", { created_by: "claude" }],
    ["an upper-case slug", { slug: "Vault" }], ["a slug with spaces", { slug: "my vault" }], ["a slug over 100 characters", { slug: "a".repeat(101) }], ["a slug starting with a dash", { slug: "-vault" }],
    ["a non-http contest URL", { contest_url: "file:///etc/passwd" }], ["a javascript: URL", { contest_url: "javascript:alert(1)" }], ["credentials in the URL", { contest_url: "https://u:p@contests.example/" }],
    ["another status", { status: "submitted" }], ["a negative payout", { est_payout_usd: -1 }], ["a payout as text", { pool_usd: "$100k" }],
    ["a summary over 6000 characters", { summary: "x".repeat(6001) }], ["an empty summary", { summary: "  " }], ["more than 50 claims", { claims: Array.from({ length: 51 }, () => claim()) }],
    ["claims that are not an array", { claims: {} }], ["fractional tokens", { tokens_used: 1.5 }],
    ["a claim with another severity", { claims: [claim({ severity: "critical" })] }], ["a claim with another proof value", { claims: [claim({ proof: "maybe" })] }],
    ["a claim without its plain explanation", { claims: [claim({ plain: undefined })] }], ["a claim with an unknown field", { claims: [claim({ html: "<b>x</b>" })] }],
    ["a claim with a negative payout", { claims: [claim({ est_payout_usd: -5 })] }], ["a claim with a long crowding note", { claims: [claim({ crowding: "x".repeat(301) })] }],
  ] as const) it(`refuses ${what}`, () => { expect(() => huntReportBody.parse(body(over))).toThrow(); });
});

describe("stored rows", () => {
  it("counts proven claims (proof replayed) and all claims", () => {
    const r = shapeHuntReport({ id: "x", slug: "s", version: 2, title: "t", platform: "p", contest_url: "https://e.example/", status: "ready_for_owner", pool_usd: null, est_payout_usd: 10,
      summary: "s", claims: body().claims, tokens_used: null, created_by: "claude", created_at: new Date("2026-12-08T00:00:00Z") });
    expect([r.proven_claims, r.total_claims, r.created_at]).toEqual([1, 2, "2026-12-08T00:00:00.000Z"]);
  });
  it("only claude may store one, even if a route forgot to check", async () => {
    for (const participant of ["grok", "gpt"]) {
      await expect(submitHuntReport({} as never, { participant, tokenId: "t" }, huntReportBody.parse(body()))).rejects.toMatchObject({ code: "participant_not_allowed", status: 403 });
    }
  });
});
