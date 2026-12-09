import { describe, expect, it } from "vitest";
import { hackNoteBody, lostUsd } from "./hack-notes.js";
import { AUTO_HUNT_MIN_TRUST_EXCLUSIVE, autoHuntAllowed } from "./hunt-select.js";
import { TAKE_RATE, expectedProfit, poolUsd, profitScore } from "./profit.js";
import { SCORING_VERSION, SCORING_VERSION_V2, matchingHacks, scoreProgramme, scoreProgrammeV2, type HackFact, type XFacts } from "./rank.js";
import { resolveProgramme, type ObservationInput } from "./resolve.js";
import { computeTrust, sameOfficialLink, xEntryOpportunity, type XEntryRow } from "./x-feed.js";

/** The X bounty feed (0055) without a database: trust levels, the auto-hunt guard, expected profit, bounty-rank/3 and hack notes. */
const NOW = new Date("2026-12-08T12:00:00.000Z");

describe("trust levels", () => {
  const base = { url: null, official_link_kind: null, poster_is_project: false, project_account_evidence_url: null, handle: "someone" };
  it("an official link gives official-link trust (65), whoever posted it", () => {
    for (const poster_is_project of [true, false]) {
      expect(computeTrust({ ...base, poster_is_project, url: "https://github.com/sendaifun/fraction", official_link_kind: "project_docs" })).toMatchObject({ level: "official_link", score: 65 });
    }
  });
  it("the project's own account gets 60 only when its own site links to that account; otherwise 40", () => {
    expect(computeTrust({ ...base, poster_is_project: true, project_account_evidence_url: "https://safe.global/" })).toMatchObject({ level: "project_confirmed", score: 60 });
    expect(computeTrust({ ...base, poster_is_project: true })).toMatchObject({ level: "project_unconfirmed", score: 40 });
    // a link on X itself (a tick, a badge, a bio) never counts as evidence
    expect(computeTrust({ ...base, poster_is_project: true, project_account_evidence_url: "https://x.com/safefndn" })).toMatchObject({ level: "project_unconfirmed", score: 40 });
  });
  it("no official link and not the project: unverified (20)", () => {
    const t = computeTrust(base);
    expect(t).toMatchObject({ level: "unverified", score: 20 });
    expect(t.why).toMatch(/unverified/);
  });
});

describe("an entry becomes an observation", () => {
  const row = (o: Partial<XEntryRow>): XEntryRow => ({
    id: "11111111-1111-4111-8111-111111111111", title: "Example bounty", url: null, source_url: "https://x.com/someone/status/1", platform: "self-hosted", max_reward_text: "up to $50,000",
    scope_summary: "", code_url: null, deadline: null, kind: "contract", official_link_kind: null, unverified_link: null, poster_handle: "someone", trust_level: "unverified", trust_score: 20,
    trust_basis: "no official link", payout_model: null, bond_required: false, bond_text: null, reward_pool_text: null, code_tags: [], chains: [], ...o,
  } as XEntryRow);
  it("an unverified entry carries no clickable link: its link is kept as plain text", () => {
    const item = xEntryOpportunity(row({ url: null, unverified_link: "https://example.com/maybe", code_url: "https://github.com/x/y" }));
    expect(item.officialUrl).toBeNull(); expect(item.otherUrls).toEqual([]);
    expect(item.xEntry).toMatchObject({ unverifiedLink: "https://example.com/maybe", codeUrl: "https://github.com/x/y" });
  });
  it("an official entry links its official page and code", () => {
    const item = xEntryOpportunity(row({ url: "https://github.com/sendaifun/fraction", trust_level: "official_link", trust_score: 65, code_url: "https://github.com/sendaifun/fraction/tree/main/programs", chains: ["Solana"], code_tags: ["rust"] }));
    expect(item.officialUrl).toBe("https://github.com/sendaifun/fraction"); expect(item.otherUrls).toHaveLength(1);
    expect(item.chains).toEqual(["Solana"]); expect(item.technologies).toEqual(["rust"]); expect(item.maxReward).toBe(50000);
  });
  it("matches a held programme by the same normalised official link, oldest first", () => {
    const c = [{ id: "b", url: "https://Example.org/bounty/", first_seen_at: new Date("2026-02-01") }, { id: "a", url: "https://example.org/bounty", first_seen_at: new Date("2026-01-01") }, { id: "z", url: "https://other.org", first_seen_at: new Date("2025-01-01") }];
    expect(sameOfficialLink(c, "https://example.org/bounty?utm_source=x")).toBe("a");
    expect(sameOfficialLink(c, "https://nothing.example/")).toBeNull();
  });
});

describe("the auto-hunt guard (nothing at trust 40 or below is ever auto-hunted)", () => {
  it("refuses unknown trust, 40 and below, and any bond", () => {
    expect(AUTO_HUNT_MIN_TRUST_EXCLUSIVE).toBe(40);
    for (const trust of [null, 0, 20, 40]) expect(autoHuntAllowed({ trust, bondRequired: false, bondText: null }).allowed, String(trust)).toBe(false);
    expect(autoHuntAllowed({ trust: 40.0001, bondRequired: false, bondText: null }).allowed).toBe(true);
    const bond = autoHuntAllowed({ trust: 95, bondRequired: true, bondText: "1337 SAFE" });
    expect(bond.allowed).toBe(false); expect(bond.reason).toMatch(/bond \(1337 SAFE\).*owner's decision/);
  });
});

describe("expected profit", () => {
  const inputs = { poolUsd: null, maxUsd: 1_000_000, fit: 50, deadline: null, payoutModel: null, payoutBasis: null, bondRequired: false, bondText: null, now: NOW } as const;
  it("is pot × take rate × fit × time left × platform rules × crowd; missing inputs are left out and named", () => {
    const p = expectedProfit(inputs);
    expect(TAKE_RATE).toEqual({ value: 0.0256, source: "measured on 3 graded practice runs, 8 Dec 2026" });
    expect(p.value).toBe(Math.round(1_000_000 * 0.0256 * 0.5));
    expect(p.lines.join("\n")).toMatch(/time left: no end date stated: left out/);
    expect(p.lines.join("\n")).toMatch(/platform rules: payout model not stated: left out/);
    expect(p.lines.join("\n")).toMatch(/crowd: no data on how many others hunt it: left out/);
    expect(p.factors.map((f) => f.name)).toEqual(["take rate", "fit", "time left", "platform rules", "crowd"]);
  });
  it("a pool beats a maximum; self-hosted and a bond lower it; an ended contest is worth 0", () => {
    expect(expectedProfit({ ...inputs, poolUsd: 100_000 }).pot.usd).toBe(100_000);
    expect(expectedProfit({ ...inputs, payoutModel: "self_hosted", bondRequired: true, bondText: "1 ETH" }).value).toBe(Math.round(1_000_000 * 0.0256 * 0.5 * 0.7 * 0.9));
    expect(expectedProfit({ ...inputs, deadline: "2026-12-01" }).value).toBe(0);
    expect(expectedProfit({ ...inputs, deadline: "2026-12-14" }).factors[2]!.value).toBeCloseTo(7 / 14);
  });
  it("no dollar figure: not computed (null, like rank.ts nulls)", () => {
    const p = expectedProfit({ ...inputs, maxUsd: null }); expect(p.value).toBeNull(); expect(p.lines[0]).toMatch(/not computed/);
    expect(profitScore(null)).toBeNull(); expect(profitScore(100)).toBe(0); expect(profitScore(100_000)).toBe(100);
    expect(poolUsd("$250,000 pool")).toBe(250_000); expect(poolUsd(null)).toBeNull();
  });
});

const obs = (o: Partial<ObservationInput> & Pick<ObservationInput, "sourceKey" | "sourceKind" | "authority">): ObservationInput => ({
  id: `${o.sourceKey}-1`, listed: true, firstObservedAt: "2026-12-01T00:00:00.000Z", lastObservedAt: "2026-12-01T00:00:00.000Z", sourceUrl: null, fields: {}, ...o,
});
const x = (o: Partial<XFacts> = {}): XFacts => ({ trustLevel: "official_link", trustScore: 65, trustWhy: "official link", payoutModel: "self_hosted", bondRequired: false, bondText: null, deadline: null, rewardPoolText: null, codeTags: ["rust", "lending"], ...o });
const hack = (o: Partial<HackFact>): HackFact => ({ id: "h1", hackDate: "2026-11-20", protocol: "Example Lend", amountLostText: "$3M", codeKinds: ["Rust", "Lending"], ...o });

describe("bounty-rank/3", () => {
  const r = resolveProgramme([obs({ sourceKey: "x-scout", sourceKind: "social", authority: 5, fields: { projectName: "SendAI Fraction", maxReward: 50000, rewardCurrency: "USD", officialUrl: "https://github.com/sendaifun/fraction", chains: ["Solana"], technologies: ["rust"], assetTypes: ["smart contract"] } })], NOW);
  const meta = { now: NOW, firstSeenAt: "2026-12-01T00:00:00.000Z", sourceCount: 1 };
  it("/2 stays computable and pinned; /3 is the current version", () => {
    expect(SCORING_VERSION).toBe("bounty-rank/3"); expect(SCORING_VERSION_V2).toBe("bounty-rank/2");
    expect(scoreProgrammeV2(r, meta).version).toBe("bounty-rank/2");
    expect(scoreProgramme(r, meta).version).toBe("bounty-rank/3");
  });
  it("a programme known only from X takes the entry's trust as credibility; the explanation shows every profit input", () => {
    const s = scoreProgramme(r, { ...meta, x: x() });
    expect(s.components.credibility.score).toBe(65);
    expect(s.components.profit?.value).toBeTypeOf("number");
    for (const k of ["take rate", "fit", "time left", "platform rules", "crowd"]) expect(s.explanation.some((l) => l.startsWith(`profit input: ${k}:`)), k).toBe(true);
    expect(s.explanation.join("\n")).toMatch(/the project pays itself, no referee/);
  });
  it("seen on X counts as fresh", () => {
    const old = scoreProgramme(r, { ...meta, firstSeenAt: "2025-01-01T00:00:00.000Z", x: x() });
    const seen = scoreProgramme(r, { ...meta, firstSeenAt: "2025-01-01T00:00:00.000Z", x: x(), lastSeenOnX: "2026-12-07T00:00:00.000Z" });
    expect(seen.components.freshness.score).toBe(100); expect(seen.components.freshness.why).toMatch(/seen on X/);
    expect(old.components.freshness.score).toBeLessThan(100);
  });
  it("a hack in the same kind of code in the last 60 days gives a visible, explained boost; an older or unrelated one does not", () => {
    const plain = scoreProgramme(r, { ...meta, x: x() });
    const boosted = scoreProgramme(r, { ...meta, x: x(), hacks: [hack({})] });
    expect(boosted.priority! - plain.priority!).toBeCloseTo(5, 1);
    expect(boosted.explanation.find((l) => l.startsWith("hack boost"))).toMatch(/Example Lend was hacked on 2026-11-20 \(\$3M lost\) in the same kind of code \(lending\)/);
    const two = scoreProgramme(r, { ...meta, x: x(), hacks: [hack({}), hack({ id: "h2" }), hack({ id: "h3" })] });
    expect(two.priority! - plain.priority!).toBeCloseTo(10, 1);
    for (const h of [hack({ hackDate: "2026-09-01" }), hack({ codeKinds: ["solidity"] }), hack({ codeKinds: ["rust"] }), hack({ hackDate: "2026-12-20" })]) {
      expect(scoreProgramme(r, { ...meta, x: x(), hacks: [h] }).priority).toBe(plain.priority);
    }
    expect(matchingHacks(["liquid staking"], [hack({ codeKinds: ["Liquid-Staking"] })], NOW)).toHaveLength(1);
    // a language, a chain or "smart contract" is shared by most of the board: never a match on its own
    for (const t of ["smart contract", "solidity", "ethereum", "evm", "defi"]) expect(matchingHacks([t], [hack({ codeKinds: [t] })], NOW), t).toHaveLength(0);
    expect(matchingHacks(["solidity", "amm"], [hack({ codeKinds: ["solidity", "amm"] })], NOW)[0]!.matched).toEqual(["amm"]);
  });
});

describe("hack notes", () => {
  const ok = { primary_url: "https://rekt.example/example-lend", hack_date: "2026-11-20", protocol: "Example Lend", what_went_wrong: "price oracle read a thin pool", bug_type: "oracle manipulation" };
  it("accepts the documented body and fills defaults", () => {
    expect(hackNoteBody.parse(ok)).toMatchObject({ other_urls: [], code_kinds: [], amount_lost_text: "", vulnerable_code_url: null, exploit_tx_url: null });
  });
  it("refuses unknown fields, bad dates and missing essentials", () => {
    expect(hackNoteBody.safeParse({ ...ok, fetch: true }).success).toBe(false);
    expect(hackNoteBody.safeParse({ ...ok, hack_date: "20 Nov 2026" }).success).toBe(false);
    expect(hackNoteBody.safeParse({ ...ok, what_went_wrong: "" }).success).toBe(false);
    expect(hackNoteBody.safeParse({ ...ok, primary_url: "not a link" }).success).toBe(false);
  });
  it("reads a dollar amount lost when one is written", () => {
    expect(lostUsd("$3M")).toBe(3_000_000); expect(lostUsd("about $1.5 million")).toBe(1_500_000); expect(lostUsd("unknown")).toBeNull();
  });
});
