// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { findingCard, findingsBody, rung, type ReviewItem } from "../src/view-review.js";
import { parseHash } from "../src/router.js";

// Test fixture only (shape of GET /v1/review/findings).
const item = (over: Partial<ReviewItem>): ReviewItem => ({ id: "i", class: "reentrancy", contract: "Bank", function: "withdrawBad", tier: "weakened", claim: "external call before state update",
  spans: [{ path: "contracts/Bank.sol", a: 15, b: 17 }], evals: [{ who: "reentrancy-execution-validator@1+r1abc", out: "weakens", independence: "same-family" }], reproduced: false, engines: ["structural"], first_seen: null,
  snapshot: { id: "s", repository: "acme/vault", commit: "d".repeat(40), run_id: "11111111-1111-4111-8111-111111111111", sealed_at: "2026-12-02T00:00:00Z" }, bounty: { id: "b", project: "Vault" }, ...over });

describe("Review", () => {
  it("the ladder lights only what the records show; confirm and submit are never lit by the system", () => {
    expect(rung(item({ evals: [] , tier: "hypothesis" }))).toBe(0);
    expect(rung(item({}))).toBe(1);
    expect(rung(item({ reproduced: true, tier: "reproduced" }))).toBe(2);
    const card = findingCard(item({ reproduced: true, tier: "reproduced", evals: [{ who: "foundry", out: "supports", independence: "cross-family" }] }));
    const states = [...card.querySelectorAll(".rv-ladder li")].map((l) => l.className);
    expect(states).toEqual(["done", "done", "here", "human", "human"]);
  });

  it("a weakened finding shows the failed challenge, its code lines, the verdict without version noise, and opens its investigation", () => {
    const card = findingCard(item({}));
    expect([...card.querySelectorAll(".rv-ladder li")][1]!.className).toBe("fail");
    expect(card.textContent).toContain("Bank.withdrawBad"); expect(card.textContent).toContain("Bank.sol:15-17");
    expect(card.textContent).toContain("✕ reentrancy-execution-validator → weakens"); expect(card.textContent).not.toContain("@1+r1abc");
    expect(card.getAttribute("href")).toBe("#/mission/run/11111111-1111-4111-8111-111111111111");
  });

  it("says when there is nothing to review, and that nothing is submitted automatically", () => {
    const el = findingsBody({ snapshots: 0, by_tier: { reproduced: 0, supported: 0, inconclusive: 0, hypothesis: 0, weakened: 0 }, human_review: { available: false, note: "" }, items: [] });
    expect(el.textContent).toContain("No investigation has run"); expect(el.textContent).toContain("nothing is submitted automatically");
    expect(parseHash("#/review")).toMatchObject({ name: "review" });
  });
});
