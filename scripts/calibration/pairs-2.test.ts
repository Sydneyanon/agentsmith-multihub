import { describe, expect, it } from "vitest";
import { assign, identities, PER_PROJECT, step5Problems, tokenMatches, type Candidate2 } from "./pairs-2.js";

describe("rule /2 builder helpers", () => {
  it("extracts owner/repo identities from URLs and bare tokens, lowercased", () => {
    const s = identities('see https://github.com/Acme/Vault.git and "acme/router" in notes; path a/b/c is not one');
    expect(s.has("acme/vault")).toBe(true); expect(s.has("acme/router")).toBe(true); expect(s.has("a/b")).toBe(false);
  });
  it("matches a name token as a whole word only", () => {
    expect(tokenMatches("scroll-tech/usx-contracts", "usx")).toBe(true);
    expect(tokenMatches("acme/usxfoo", "usx")).toBe(false);
  });
  it("keeps at most two pairs per project, by the rule's hash rank", () => {
    const xs = ["p1", "p2", "p3", "p4"].map((id) => ({ id, project: "o/r" })).concat([{ id: "q1", project: "o/s" }]);
    const out = assign(xs);
    expect(out.filter((x) => x.project === "o/r")).toHaveLength(PER_PROJECT);
    expect(out.filter((x) => x.project === "o/s")).toHaveLength(1);
    expect(assign([...xs].reverse()).map((x) => x.id).sort()).toEqual(out.map((x) => x.id).sort());
  });
  it("checks the step-5 fields", () => {
    const ok = { class: "signature", severity: "High", finding_url: "https://github.com/code-423n4/2024-01-x-findings/issues/1", path: "src/A.sol" } as Candidate2;
    expect(step5Problems(ok)).toEqual([]);
    expect(step5Problems({ ...ok, class: "arithmetic", severity: "Low", finding_url: "https://example.com", path: "a.vy" } as Candidate2)).toHaveLength(4);
  });
});
