import { describe, expect, it } from "vitest";
import { CAPABILITIES } from "../engine/capabilities.js";
import { capabilityGaps, scoutRunBody, coverage, GAP_COUNT, GAP_REWARD_USD, rewardUsd, suggestionBody, suggestionOpportunity, type SuggestionRow } from "./suggestions.js";

// Suggested bounties (0053), without a database: the body contract, engine coverage of needed_capability, gap counting and
// "proposal due", and the observation an approval records. The routes, auth, dedupe, rate limit and no-fetch are in
// integration/bounty-suggestions.integration.test.ts.
const body = (over: Record<string, unknown> = {}) => ({ title: "SYNTHETIC Vault contest", url: "https://contests.example/vault", source_url: "https://x.com/someone/status/1",
  platform: "Example", max_reward_text: "up to $40,000", scope_summary: "Vault.sol", code_url: null, deadline: null, kind: "contract", needed_capability: "solidity-reentrancy", ...over });
let n = 0;
const row = (over: Partial<SuggestionRow> = {}): SuggestionRow => ({ id: `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`, title: "t", url: `https://e.example/${n}`, source_url: "https://x.com/a/status/1",
  platform: "p", max_reward_text: "", scope_summary: "", code_url: null, deadline: null, kind: "contract", needed_capability: "rust-anchor", source: "x-scout", created_by: "grok",
  created_at: "2026-12-05T00:00:00.000Z", status: "suggested", decided_by: null, decided_at: null, decision_note: null, program_id: null,
  official_link_kind: null, unverified_link: null, poster_handle: null, poster_is_project: false, project_account_evidence_url: null, trust_level: null, trust_score: null, trust_basis: null,
  payout_model: null, bond_required: false, bond_text: null, reward_pool_text: null, code_tags: [], chains: [], match_basis: null, ...over });

describe("the submission contract", () => {
  it("accepts the documented body; deadline may be a date or a date-time; the capability is lower-cased", () => {
    expect(suggestionBody.parse(body()).needed_capability).toBe("solidity-reentrancy");
    expect(suggestionBody.parse(body({ deadline: "2026-12-31", needed_capability: "Rust-Anchor" })).needed_capability).toBe("rust-anchor");
    expect(() => suggestionBody.parse(body({ deadline: "2026-12-31T12:00:00Z" }))).not.toThrow();
  });
  for (const [what, over] of [
    ["an unknown field", { extra: 1 }], ["a non-http URL", { url: "file:///etc/passwd" }], ["a javascript: URL", { source_url: "javascript:alert(1)" }],
    ["credentials in a URL", { url: "https://u:p@e.example/" }], ["a missing kind", { kind: undefined }], ["another kind", { kind: "mobile" }],
    ["a capability that is not a slug", { needed_capability: "web api auth" }], ["a code_url that is not a URL", { code_url: "github" }], ["a free-text deadline", { deadline: "next week" }],
    ["an overlong title", { title: "x".repeat(301) }],
  ] as const) it(`refuses ${what}`, () => { expect(() => suggestionBody.parse(body(over))).toThrow(); });
});

describe("needed_capability against the engine inventory", () => {
  it("a Solidity class an active engine checks is covered, and names the engines", () => {
    const c = coverage("solidity-reentrancy");
    expect(c.covered).toBe(true); expect(c.engines).toEqual(expect.arrayContaining(["slither", "solidity-structural-specialists"]));
    expect(coverage("evm-access-control").covered).toBe(true);
    expect(coverage("solidity-oracle-manipulation").covered).toBe(true); // foundry-forge and claude-path
  });
  it("other languages, web and API targets, process steps and unknown classes are gaps", () => {
    for (const cap of ["rust-anchor", "web-api-auth", "move-resource", "cairo-felt-overflow", "solidity", "solidity-reproduction", "solidity-made-up-class"]) {
      const c = coverage(cap); expect(c.covered, cap).toBe(false); expect(c.reason, cap).toMatch(/^capability gap/);
    }
  });
  it("only ACTIVE engines count: a class checked only by a prepared engine is a gap", () => {
    const prepared = CAPABILITIES.map((c) => ({ ...c, status: "prepared" as const }));
    expect(coverage("solidity-reentrancy", prepared).covered).toBe(false);
  });
});

describe("gaps and proposal due", () => {
  it("rewards count only when the text says USD; an unknown reward is counted as unknown, never zero", () => {
    expect([rewardUsd("up to $250,000"), rewardUsd("100k USDC"), rewardUsd("500,000 OP"), rewardUsd("")]).toEqual([250000, 100000, null, null]);
  });
  it("counts gaps by capability, ignores covered and rejected suggestions, and is due at 3 suggestions or one >= $50k", () => {
    const g = capabilityGaps([
      row({ needed_capability: "rust-anchor", max_reward_text: "$10,000" }), row({ needed_capability: "rust-anchor", max_reward_text: "$5,000" }),
      row({ needed_capability: "rust-anchor", max_reward_text: "see programme" }),
      row({ needed_capability: "web-api-auth", max_reward_text: "up to $50,000" }),
      row({ needed_capability: "move-resource", max_reward_text: "$1,000" }), row({ needed_capability: "move-resource", max_reward_text: "$90,000", status: "rejected" }),
      row({ needed_capability: "solidity-reentrancy", max_reward_text: "$1,000,000" }),
    ]);
    const by = Object.fromEntries(g.map((x) => [x.capability, x]));
    expect(Object.keys(by).sort()).toEqual(["move-resource", "rust-anchor", "web-api-auth"]);
    expect(by["rust-anchor"]).toMatchObject({ count: GAP_COUNT, reward_usd_total: 15000, reward_usd_max: 10000, reward_unknown: 1, proposal_due: true });
    expect(by["web-api-auth"]).toMatchObject({ count: 1, reward_usd_max: GAP_REWARD_USD, proposal_due: true });
    expect(by["move-resource"]).toMatchObject({ count: 1, proposal_due: false, due_reason: null });
    expect(by["rust-anchor"]!.evidence).toHaveLength(3);
    expect(by["rust-anchor"]!.due_reason).toContain('new engine candidate for rust-anchor');
    expect(g.map((x) => x.capability)).toEqual(["web-api-auth", "rust-anchor", "move-resource"]); // heaviest reward first
  });
});

describe("what an approval records", () => {
  it("the scout's fields as stated, under its own reference; nothing it could not state is filled in", () => {
    const s = row({ title: "Vault", url: "https://contests.example/vault", platform: "Example", max_reward_text: "up to $40,000", scope_summary: "Vault.sol", code_url: "https://github.com/example/vault" });
    const o = suggestionOpportunity(s);
    expect(o).toMatchObject({ sourceRef: `x-scout:${s.id}`, projectName: "Vault", platform: "Example", officialUrl: "https://contests.example/vault", otherUrls: ["https://github.com/example/vault"],
      maxReward: 40000, rewardCurrency: "USD", rewardType: "up_to", statusClaim: null, kycRequired: null, assetTypes: ["smart contract"] });
    expect(suggestionOpportunity(row({ max_reward_text: "TBA" }))).toMatchObject({ maxReward: null, rewardCurrency: null, unresolved: expect.arrayContaining(["maxReward"]) });
  });
});

describe("the scout run log contract", () => {
  const run = (over: Record<string, unknown> = {}) => ({ started_at: "2026-12-05T07:00:00Z", finished_at: "2026-12-05T07:02:00Z", queries: ["bug bounty launch"], posts_seen: 84, candidates: 5, kept: 3,
    dropped: [{ url: "https://x.com/a/status/2", reason: "not a security bounty" }], suggestions: ["0b6c3c0e-8d7e-4c55-9d38-5f0f8f1f3a11"], ...over });
  it("accepts a run; status defaults to succeeded; a failed run must say why", () => {
    expect(scoutRunBody.parse(run())).toMatchObject({ status: "succeeded", error: null, next_run_at: null });
    expect(() => scoutRunBody.parse(run({ status: "failed", error: "X search timed out" }))).not.toThrow();
    expect(() => scoutRunBody.parse(run({ status: "failed" }))).toThrow();
    expect(() => scoutRunBody.parse(run({ error: "x" }))).toThrow();
  });
  it("refuses unknown fields, a finish before the start, and oversized lists", () => {
    expect(() => scoutRunBody.parse(run({ extra: 1 }))).toThrow();
    expect(() => scoutRunBody.parse(run({ finished_at: "2026-12-05T06:00:00Z" }))).toThrow();
    expect(() => scoutRunBody.parse(run({ dropped: Array.from({ length: 501 }, () => ({ url: "u", reason: "r" })) }))).toThrow();
    expect(() => scoutRunBody.parse(run({ suggestions: ["not-a-uuid"] }))).toThrow();
  });
});

describe("unverified_link accepts the link as text, or true / false", () => {
  it("true moves the link out of url: the entry has no official link", () => {
    const b = suggestionBody.parse(body({ unverified_link: true, official_link_kind: "project_docs" }));
    expect(b).toMatchObject({ url: null, unverified_link: "https://contests.example/vault", official_link_kind: null });
  });
  it("true with no url, and false, mean nothing unverified; text is kept as it is", () => {
    expect(suggestionBody.parse(body({ url: null, unverified_link: true })).unverified_link).toBeNull();
    expect(suggestionBody.parse(body({ unverified_link: false }))).toMatchObject({ url: "https://contests.example/vault", unverified_link: null });
    expect(suggestionBody.parse(body({ url: null, unverified_link: "https://maybe.example/bounty" })).unverified_link).toBe("https://maybe.example/bounty");
    expect(suggestionBody.parse(body()).unverified_link).toBeNull();
  });
});
