// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import type { Api } from "../src/api.js";
import type { Ctx } from "../src/ctx.js";
import { parseHash } from "../src/router.js";
import { renderRoute } from "../src/main.js";
import { renderBounties } from "../src/view-bounties.js";
import { renderInvestigations } from "../src/view-investigations.js";

/** Step 4 hub views: research proposals (approve / reject / start, follow the run) and investigations by finding tier. */
type Call = { method: string; path: string; body?: unknown };
function fakeCtx(handler: (path: string, body?: unknown) => unknown): Ctx & { calls: Call[] } {
  const calls: Call[] = [];
  const api: Api = {
    get: (async (path: string) => { calls.push({ method: "GET", path }); return handler(path); }) as Api["get"],
    post: (async (path: string, body: unknown) => { calls.push({ method: "POST", path, body }); return handler(path, body); }) as Api["post"],
  };
  return { api, go: vi.fn(), calls } as never;
}
const settled = async (el: HTMLElement, text: RegExp) => vi.waitFor(() => expect(el.textContent).toMatch(text));
const C = "a".repeat(40);
const proposal = (o: Record<string, unknown> = {}) => ({ id: "p1", bounty_program_id: "b1", project_name: "Vault", canonical_key: "immunefi:vault", repository: "acme/vault", commit_sha: null, repository_source: { kind: "programme_link" },
  scope: { statement: "the whole repository is analysed" }, reasons: ["Vault: eligibility eligible", "acme/vault is linked from the programme record"], credibility: { eligibility_tier: "eligible", verification: "official_confirmed", max_reward: 100000 },
  proposed_by: "agentsmith-proposer", proposed_at: "2026-11-29T00:00:00Z", expires_at: "2026-12-29T00:00:00Z", proposal_sha256: "f".repeat(64), decision_id: null, decision: null, decided_by: null, decided_at: null,
  approved_ref: null, commit_binding: null, stages: null, note: null, approval_expires_at: null, decision_sha256: null, run_id: null, run_status: null, state: "open", ...o });

describe("research proposals tab", () => {
  it("says so when the approval records are not installed (legacy database)", async () => {
    const el = renderBounties(fakeCtx(() => ({ installed: false, items: [] })), "proposals", undefined, {});
    await settled(el, /Approval records are not installed here/);
  });
  it("shows reasons, credibility and state; an approval needs the exact commit and records the name typed", async () => {
    const ctx = fakeCtx((path) => (path === "/v1/research/proposals" ? { installed: true, items: [proposal()] } : { decision_id: "d1", decision: "approved", ref: C, idempotent: false }));
    const el = renderBounties(ctx, "proposals", undefined, {}); document.body.append(el);
    await settled(el, /Vault → acme\/vault/);
    expect(el.textContent).toMatch(/eligibility: eligible/); expect(el.textContent).toMatch(/linked from the programme record/); expect(el.textContent).toMatch(/not known yet: the approver pins one/);
    const approve = [...el.querySelectorAll("button")].find((b) => b.textContent === "Approve this commit")!;
    approve.click();
    await settled(el, /Give the exact 40-character commit/);
    expect(ctx.calls.some((c) => c.method === "POST")).toBe(false); // nothing is sent without a commit
    (el.querySelector('input[aria-label="commit for acme/vault"]') as HTMLInputElement).value = C;
    (el.querySelector("#prop-who") as HTMLInputElement).value = "owner";
    approve.click();
    await vi.waitFor(() => expect(ctx.calls.find((c) => c.method === "POST")).toBeTruthy());
    expect(ctx.calls.find((c) => c.method === "POST")).toEqual({ method: "POST", path: "/v1/research/proposals/p1/decision", body: { decision: "approved", decided_by: "owner", commit: C } });
    el.remove();
  });
  it("an approved proposal can start its ONE run; a started one links to the run", async () => {
    const ctx = fakeCtx((path) => (path === "/v1/research/proposals" ? { installed: true, items: [proposal({ id: "p2", state: "approved", decision: "approved", decision_id: "d2", decided_by: "owner", decided_at: "2026-11-29T01:00:00Z", approved_ref: C, commit_binding: "exact_commit" }),
      proposal({ id: "p3", state: "approved", decision: "approved", decision_id: "d3", approved_ref: C, run_id: "r3", run_status: "running" }), proposal({ id: "p4", state: "rejected", decision: "rejected" })] } : { run_id: "r2", reused: false }));
    const el = renderBounties(ctx, "proposals", undefined, {});
    await settled(el, /approved by owner/);
    expect(el.querySelector('a[href="#/operations?run=r3"]')).not.toBeNull();
    const rejected = el.querySelector('article[data-state="rejected"]')!;
    expect(rejected.querySelector("button")).toBeNull(); // a rejected proposal has no action
    [...el.querySelectorAll("button")].find((b) => b.textContent === "Start the approved run")!.click();
    await settled(el, /Run queued under your approval/);
    expect(ctx.calls.find((c) => c.method === "POST")!.path).toBe("/v1/research/approvals/d2/start");
  });
});

const rec = (tier: string, o: Record<string, unknown> = {}) => ({ investigation_id: `i-${tier}`, lead_key: "k".repeat(64), class: "unchecked-call", anchor: { contract: "SecureAuction", function: "withdraw", class: "unchecked-call", file: "denial_of_service/auction.sol" }, tier,
  tier_decision: { clause: tier === "reproduced" ? "R" : "I", reason: tier === "reproduced" ? "T-UC-SEND@1 (O-SILENT@1) fired in two identical verified runs" : "every evaluation was inconclusive", disagreement: false, corroboration_only: [] },
  hypotheses: [{ hypothesis_id: "h1", generator: "solidity-structural-specialists@1", analysis_family: "agentsmith-solidity-parser", tier, claim: "c" }, { hypothesis_id: "h2", generator: "slither@0.11.3", analysis_family: "slither-ir", tier, claim: "c" }],
  engines: [{ engine: "slither@0.11.3", family: "slither-ir", roles: ["generator"], label: null }, { engine: "foundry-forge@1.5.1", family: "evm-execution", roles: ["reproducer"], label: null }],
  independence: { generator_families: ["agentsmith-solidity-parser", "slither-ir"], independent_generation: true, cross_family_supports: 2, same_family_supports: 1 },
  links: [{ kind: "same_lead_key", from: { engine: "solidity-structural-specialists@1" }, to: { engine: "slither@0.11.3", hypothesis_id: "h2" }, independence: "cross-family", effect: "independent_generation", note: "independent GENERATION, not validation" }],
  challenges: [{ hypothesis_id: "h1", challenger: "template reproduction (T-UC-SEND@1)", challenger_family: "evm-execution", kind: "evaluation", independence: "cross-family", status: "applied", outcome: "supports", counts_for_tier: true, reason: "oracle_fired" }],
  traceability: { anchors: [{ path: "denial_of_service/auction.sol", line_start: 51, line_end: 51, role: "primary", excerpt_sha256: "e".repeat(64), blob_sha256: "b".repeat(64) }], tools: [{ engine: "slither", name: "slither", version: "0.11.3", verified: true, manifest_sha256: "m".repeat(64) }],
    reproducible_test: tier === "reproduced" ? { template: "T-UC-SEND@1", harness: [{ path: "test/Repro.t.sol", blob_sha256: "a".repeat(64), rehash_ok: true }], raw_output_sha256: ["1".repeat(64), "2".repeat(64)] } : null },
  record_sha256: "r".repeat(64), ...o });
const summary = { rule: "agentsmith-finding-tier/1", tier_rules: { reproduced: "R: ...", supported: "S: ...", inconclusive: "I: ...", weakened: "W: ...", hypothesis: "H: ..." }, investigations: 2, hypotheses: 4,
  by_tier: { reproduced: 1, supported: 0, inconclusive: 1, weakened: 0, hypothesis: 0 }, hypotheses_by_tier: { reproduced: 2, supported: 0, inconclusive: 2, weakened: 0, hypothesis: 0 },
  by_engine: { "slither@0.11.3": { family: "slither-ir", label: null, hypotheses: 2, investigations: 2, by_tier: { reproduced: 1, supported: 0, inconclusive: 1, weakened: 0, hypothesis: 0 }, evaluations: 0, evaluations_by_outcome: {} } },
  links_by_kind: { same_lead_key: 1 }, challenges: { applied: 1, abstained: 0, not_applicable: 0, not_run: 0, cross_family_applied: 1 }, disagreements: 0,
  measurement_only: { engine: "apex", note: "APEX shadow output is a measurement" }, experimental: [] };

describe("investigations by tier", () => {
  it("is a primary (desktop) view: tier counts, rules, engines, APEX labelled measurement-only; traceability and challenges per record", async () => {
    const ctx = fakeCtx((path) => (path === "/v1/research/snapshots" ? { items: [{ id: "s1" }] } : { summary, items: [rec("reproduced"), rec("inconclusive", { investigation_id: "i2" })] }));
    const el = renderRoute(ctx, parseHash("#/investigations"));
    await settled(el, /SecureAuction\.withdraw/);
    expect(ctx.calls.map((c) => c.path)).toEqual(["/v1/research/snapshots", "/v1/research/snapshots/s1/investigations"]);
    expect(el.textContent).toMatch(/agentsmith-finding-tier\/1/);
    expect(el.textContent).toMatch(/APEX: measurement only/);
    expect(el.textContent).toMatch(/independent generation \(not validation\)/);
    expect(el.textContent).toMatch(/test\/Repro\.t\.sol aaaaaaaaaaaa ✓/);
    expect(el.textContent).toMatch(/corroboration only/);
    expect(el.textContent).not.toMatch(/\bconfirmed\b/i);
    expect(el.querySelectorAll("article.investigation")).toHaveLength(2);
  });
  it("filters by tier from the query", async () => {
    const ctx = fakeCtx(() => ({ summary, items: [rec("reproduced"), rec("inconclusive", { investigation_id: "i2" })] }));
    const el = renderInvestigations(ctx, { snapshot: "s9", tier: "reproduced" });
    await settled(el, /SecureAuction/);
    expect(ctx.calls[0]!.path).toBe("/v1/research/snapshots/s9/investigations");
    expect(el.querySelectorAll("article.investigation")).toHaveLength(1);
  });
});
