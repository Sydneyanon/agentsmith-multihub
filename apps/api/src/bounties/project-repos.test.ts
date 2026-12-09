import { describe, expect, it } from "vitest";
import { bountyNeedle, nameMatches, rankProjectSideCandidates } from "./project-repos.js";
import { todaysSlice } from "./enrich.js";

describe("the text searched for on GitHub is the bounty page's own address", () => {
  it.each([
    ["https://immunefi.com/bug-bounty/sky/information/", "immunefi.com/bug-bounty/sky"],
    ["https://www.immunefi.com/bug-bounty/SparkLend/scope?x=1#a", "immunefi.com/bug-bounty/sparklend"],
    ["https://cantina.xyz/bounties/0b6c3c0e-8d7e-4c55-9d38-5f0f8f1f3a11", "cantina.xyz/bounties/0b6c3c0e-8d7e-4c55-9d38-5f0f8f1f3a11"],
    ["https://docs.across.to/introduction/bug-bounty", "docs.across.to/introduction/bug-bounty"],
  ])("%s", (url, want) => { expect(bountyNeedle(url)).toBe(want); });
  it("a bare site, a GitHub link, an X post or nonsense gives nothing to search for", () => {
    for (const u of ["https://example.org", "https://example.org/", "https://example.org/a", "https://github.com/acme/vault/blob/HEAD/SECURITY.md", "https://x.com/a/status/1", "not a url", null]) expect(bountyNeedle(u), String(u)).toBeNull();
  });
});

describe("a repository counts as the project's only when a name matches", () => {
  it("matches on the project name or the page's slug, 4+ letters", () => {
    expect(nameMatches("makerdao/sky-core", "Sky Protocol", "immunefi.com/bug-bounty/skyecosystem")).toBe(false); // "sky" is too short; "skyecosystem" is not in the name
    expect(nameMatches("sparkdotfi/sparklend-v1-core", "SparkLend", "immunefi.com/bug-bounty/sparklend")).toBe(true);
    expect(nameMatches("across-protocol/contracts", "Across Protocol bug bounty", "docs.across.to/introduction/bug-bounty")).toBe(true);
    expect(nameMatches("someone/awesome-bug-bounties", "SparkLend", "immunefi.com/bug-bounty/sparklend")).toBe(false);
    expect(nameMatches("someone/awesome-bug-bounties", "Across Protocol bug bounty", "docs.across.to/introduction/bug-bounty")).toBe(false);
  });
});

describe("which programmes the project-side pass looks at", () => {
  const f = (value: unknown) => ({ value, source: "community-board", authority: 5, observedAt: "2026-12-01T00:00:00Z", conflicts: [] });
  const row = (id: string, url: string | null, reward: number, over: Record<string, unknown> = {}) => ({ id, verification: "official_confirmed",
    resolved: { projectName: f(id), officialUrl: f(url), maxReward: f(reward), assetTypes: f(["Smart contract"]), ...over } });
  it("takes Immunefi, Cantina and own-page programmes, highest reward first; leaves the platforms the page reader covers", () => {
    const ids = rankProjectSideCandidates([
      row("a-immunefi", "https://immunefi.com/bug-bounty/alpha/information", 100_000),
      row("b-sherlock", "https://audits.sherlock.xyz/bug-bounties/9", 900_000),
      row("c-cantina", "https://cantina.xyz/bounties/0b6c3c0e-8d7e-4c55-9d38-5f0f8f1f3a11", 500_000),
      row("d-bare", "https://example.org", 800_000),
    ]);
    expect(ids).toEqual(["c-cantina", "a-immunefi"]);
  });
});

describe("todaysSlice: a daily pass moves down the ranked list instead of retrying its top for ever", () => {
  const ids = ["a", "b", "c", "d", "e", "f", "g"];
  const day = (n: number) => new Date(n * 86_400_000 + 3_600_000);
  it("covers every candidate once per round, best-ranked first, and wraps", () => {
    expect(todaysSlice(ids, 3, day(0))).toEqual(["a", "b", "c"]);
    expect(todaysSlice(ids, 3, day(1))).toEqual(["d", "e", "f"]);
    expect(todaysSlice(ids, 3, day(2))).toEqual(["g"]);
    expect(todaysSlice(ids, 3, day(3))).toEqual(["a", "b", "c"]);
    const seen = new Set([0, 1, 2].flatMap((n) => todaysSlice(ids, 3, day(20000 + n))));
    expect([...seen].sort()).toEqual(ids);
  });
  it("takes the whole list when it fits, the same window twice on one day, and nothing for max 0", () => {
    expect(todaysSlice(ids, 10, day(5))).toEqual(ids);
    expect(todaysSlice(ids, 3, new Date(86_400_000 + 80_000_000))).toEqual(todaysSlice(ids, 3, day(1)));
    expect(todaysSlice(ids, 0, day(1))).toEqual([]);
  });
});
