import { describe, expect, it } from "vitest";
import { classifyEligibility } from "./eligibility.js";
import type { Resolution } from "./resolve.js";
import { buildTargetBrief, nextBriefVersion, planForBrief, type TargetBrief } from "./target-brief.js";

const f = (value: unknown, source = "sherlock", authority = 3) => ({ value, source, authority, observedAt: "2026-12-01T00:00:00Z", conflicts: [] });
const res = (o: Partial<Record<string, ReturnType<typeof f>>> = {}): Resolution => ({
  projectName: "Example Protocol", status: "active", statusBasis: "listed", verification: "official_confirmed", lastVerifiedAt: "2026-12-01T00:00:00Z", needsVerification: false, reasons: [],
  resolved: { platform: f("sherlock"), officialUrl: f("https://audits.sherlock.xyz/bug-bounties/11"), maxReward: f(500000), rewardCurrency: f("USDC"), chains: f(["Ethereum", "Base"]), technologies: f(["Solidity"]), assetTypes: f(["Smart Contract"]), categories: f(["DeFi"]), ...o } as Resolution["resolved"],
});
const build = (r = res(), extra: Partial<Parameters<typeof buildTargetBrief>[0]> = {}) => buildTargetBrief({ resolution: r, eligibility: classifyEligibility(r), briefedAt: "2026-12-04T00:00:00Z", ...extra });

describe("4G target briefs (offline foundations)", () => {
  it("states each field with its provenance, and never guesses a field no source states", () => {
    const b = build();
    expect(b.rewards.max).toMatchObject({ status: "stated", value: 500000, provenance: { kind: "source", source: "sherlock" } });
    for (const k of ["deadline", "exclusions", "known_issues", "deployments"] as const) expect(b[k]).toMatchObject({ status: "not_collected", value: null, provenance: null });
    expect(b.scope.repositories.status).toBe("not_collected"); expect(b.prior_investigations.status).toBe("not_collected");
  });
  it("records operator notes and repository mappings with provenance; rejected mappings are left out", () => {
    const b = build(res(), { operatorNotes: [{ field: "exclusions", value: ["admin key compromise"], by: "owner", at: "2026-12-02T00:00:00Z" }, { field: "exclusions", value: ["old"], by: "owner", at: "2026-12-01T00:00:00Z" }],
      repositories: [{ repository: "example/core", status: "official_documentation", evidence: "page link", source_url: null }, { repository: "auditor/report", status: "rejected", evidence: "auditor", source_url: null }] });
    expect(b.exclusions).toMatchObject({ status: "stated", value: ["admin key compromise"], provenance: { kind: "operator", by: "owner" } });
    expect(b.scope.repositories.value?.map((x) => x.repository)).toEqual(["example/core"]);
  });
  it("is never eligible for live investigation, whatever the programme's tier", () => {
    const b = build(); expect(classifyEligibility(res()).tier).toBe("eligible"); expect(b.eligible_for_live_investigation).toBe(false); expect(b.live_investigation).toMatch(/disabled/);
  });
  it("versions: same content -> no new version; changed content -> chained version; a tampered or 'eligible' history is refused", () => {
    const v1 = nextBriefVersion([], build()).brief!; expect(v1.version).toBe(1);
    expect(nextBriefVersion([v1], build(res(), { briefedAt: "2026-12-05T00:00:00Z" })).brief).toBeNull();
    const v2 = nextBriefVersion([v1], build(res({ maxReward: f(750000) }))).brief!; expect(v2).toMatchObject({ version: 2, previous_sha256: v1.content_sha256 });
    expect(nextBriefVersion([{ ...v1, rewards: { ...v1.rewards, max: { ...v1.rewards.max, value: 1 } as never } }], build()).problems).toEqual(["version 1: content hash does not match"]);
    expect(nextBriefVersion([{ ...v1, eligible_for_live_investigation: true as never }], build()).problems.some((p) => /never be eligible/.test(p))).toBe(true);
  });
  it("a plan from a brief is NOT AUTHORISED and names its gaps and abstentions", () => {
    const b = nextBriefVersion([], build()).brief as TargetBrief; const p = planForBrief(b);
    expect(p.authorisation).toMatch(/^NOT AUTHORISED/); expect(p.would_require.join(" ")).toMatch(/0050/); expect(p.would_require.join(" ")).toMatch(/0034/);
    expect(p.abstentions).toEqual(expect.arrayContaining(["insufficient evidence", "cannot deploy"])); expect(p.gaps).toContain("known_issues: not collected");
    const web = nextBriefVersion([], build(res({ assetTypes: f(["Websites & Apps"]), chains: f([]), technologies: f([]), categories: f([]) }))).brief!;
    expect(planForBrief(web).abstentions).toContain("out of engine scope");
  });
});
