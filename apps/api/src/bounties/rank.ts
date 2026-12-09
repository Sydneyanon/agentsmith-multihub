import { usdComparable } from "./money.js";
import { canonicalFromUrl } from "./canonical.js";
import { expectedProfit, MANAGED_PLATFORMS, poolUsd, profitScore } from "./profit.js";
import type { Resolution } from "./resolve.js";

/**
 * Deterministic, explainable opportunity ranking. It does NOT estimate the chance of finding or being paid for a bug, exploitability,
 * or competition (no evidence of crowding is collected, so it is not scored). A large maximum reward is reward attractiveness only.
 * Each component is 0-100, or null when the data needed for it is missing; a null component is left out of the weighted average and
 * the explanation says so. Change SCORING_VERSION whenever any rule or weight changes: scores are stored per version.
 */
// bounty-rank/2: credibility of project_announced (likely 40, confirmed 60). Every other rule and weight is as in bounty-rank/1.
// Kept computable and pinned (scoreProgrammeV2): stored scores are per version, and recomputeProgram still writes a /2 row.
export const SCORING_VERSION_V2 = "bounty-rank/2";
export const WEIGHTS_V2 = { reward: 0.35, credibility: 0.25, suitability: 0.2, completeness: 0.1, freshness: 0.1 } as const;
// bounty-rank/3 (0055, X bounty feed): adds expected profit (profit.ts) as a sixth component, the X entry's trust as the credibility
// of a programme known only from X, "seen on X" as a freshness date, and a capped, explained boost for a recent hack in the same kind
// of code (hack notes). Weights are rebalanced to sum to 1.
export const SCORING_VERSION = "bounty-rank/3";
export const WEIGHTS = { reward: 0.25, credibility: 0.25, suitability: 0.15, completeness: 0.1, freshness: 0.1, profit: 0.15 } as const;
export type Component = { score: number | null; why: string; value?: number | null };
export type Score = { version: string; priority: number | null; components: Record<keyof typeof WEIGHTS_V2, Component> & { profit?: Component }; explanation: string[] };

const SMART_CONTRACT = /smart ?contract|solidity|evm|defi|blockchain|dlt|protocol|move|rust|cairo|vyper/i;
/** Post-incident bounties pay for recovering stolen funds or identifying attackers, not for reporting vulnerabilities. */
export const INCIDENT_RECOVERY = /\b(post-incident|forensics|hack (bounty|recovery)|recovery (bounty|program)|bounty hunt|stolen funds|exploiter)\b/i;
const WEB_ONLY = /^(web|websites?( & apps)?|apps?|mobile|websites and applications|web and mobile)$/i;

function round1(n: number): number { return Math.round(n * 10) / 10; }
function arr(v: unknown): string[] { return Array.isArray(v) ? v.map(String) : []; }

/** bounty-rank/2, unchanged. */
export function scoreProgrammeV2(r: Resolution, meta: { now: Date; firstSeenAt: string; sourceCount: number }): Score {
  const v = (k: string) => r.resolved[k]?.value;
  const explanation: string[] = [];

  // 1. Reward attractiveness: log scale of the stated maximum in USD-comparable currency; $1k = 0, $10M+ = 100.
  const max = typeof v("maxReward") === "number" ? (v("maxReward") as number) : null;
  const usd = usdComparable(max, (v("rewardCurrency") as string | undefined) ?? null);
  const reward: Component = usd === null
    ? { score: null, why: max === null ? "no maximum reward is stated" : `maximum ${max} ${String(v("rewardCurrency"))} is not in a USD-comparable currency, so it is not scored` }
    : { score: round1(Math.max(0, Math.min(100, ((Math.log10(Math.max(usd, 1)) - 3) / 4) * 100))), why: `stated maximum ${usd.toLocaleString("en-US")} USD-equivalent (log scale: $1k = 0, $10M = 100)` };

  // 2. Programme credibility: who confirms it, not how attractive it is.
  const credTable: Record<Resolution["verification"], [number, string]> = {
    official_confirmed: [100, "listed on its official platform and confirmed by AgentSmith within 48 hours"],
    official_stale: [75, "listed on its official platform, but the confirmation is older than 48 hours"],
    conflicting: [55, "officially listed, but sources disagree on a material field"],
    community_reported: [r.resolved.officialUrl ? 55 : 40, r.resolved.officialUrl ? "reported by the community board with a link to an official platform page (not fetched by AgentSmith)" : "reported by the community board without an official link"],
    // The programme's own account: confirmed (an official listing or the operator links the account) sits below official_stale and
    // above a community report with an official link; likely (inferred from the post alone) is level with a community report without one.
    project_announced: r.announcement?.strength === "confirmed" ? [60, r.announcement.reason] : [40, r.announcement?.reason ?? "announced by what is likely the project's own account"],
    social_reported: [20, `known only from a social-media post${r.socialBasis ? `; ${r.socialBasis}` : ""}`],
    unverified: [10, "no source confirms it"],
  };
  const [credScore, credWhy] = credTable[r.verification];
  const credibility: Component = { score: credScore, why: credWhy };

  // 3. Technical research suitability for this workspace (smart-contract research), from stated scope only.
  const assetish = [...arr(v("assetTypes")), ...arr(v("categories")), ...arr(v("technologies"))];
  const chains = arr(v("chains"));
  let suitability: Component;
  const title = `${String(v("projectName") ?? "")} ${String(v("programmeName") ?? "")}`;
  if (INCIDENT_RECOVERY.test(title)) suitability = { score: 5, why: "a post-incident recovery or forensics bounty (pays for recovering funds or identifying an attacker), not a vulnerability bounty" };
  else if (!assetish.length && !chains.length) suitability = { score: null, why: "no scope, asset type or chain is stated" };
  else {
    const sc = assetish.some((a) => SMART_CONTRACT.test(a)) || chains.length > 0;
    const webOnly = assetish.length > 0 && assetish.every((a) => WEB_ONLY.test(a.trim()));
    let s = webOnly ? 20 : sc ? 75 : 45; const notes: string[] = [webOnly ? "web/app scope only" : sc ? "smart-contract or blockchain scope stated" : "scope stated, not smart-contract specific"];
    if (chains.length) { s += 10; notes.push(`chains stated (${chains.slice(0, 4).join(", ")}${chains.length > 4 ? ", …" : ""})`); }
    if (v("kycRequired") === true) { s -= 10; notes.push("KYC required"); }
    const fee = v("submissionFee") as { amount: number } | undefined;
    if (fee && fee.amount > 0) { s -= 10; notes.push(`submission fee or stake of ${fee.amount}`); }
    suitability = { score: Math.max(0, Math.min(100, s)), why: notes.join("; ") };
  }

  // 4. Information completeness.
  const checks: Array<[string, boolean]> = [
    ["maximum reward", max !== null], ["reward tiers", arr(v("tiers")).length > 0], ["official link", !!v("officialUrl")], ["chains or assets", chains.length + assetish.length > 0],
    ["official status", r.verification === "official_confirmed" || r.verification === "official_stale"], ["last-updated date", !!v("sourceUpdatedAt")],
  ];
  const have = checks.filter(([, ok]) => ok).length;
  const completeness: Component = { score: round1((have / checks.length) * 100), why: `${have} of ${checks.length} key facts known${have < checks.length ? `; missing: ${checks.filter(([, ok]) => !ok).map(([n]) => n).join(", ")}` : ""}` };

  // 5. Freshness: when the source last says it changed, else when AgentSmith first saw it.
  const basis = (v("sourceUpdatedAt") as string | undefined) ?? null;
  const ref = basis ?? meta.firstSeenAt;
  const days = Math.max(0, (meta.now.getTime() - Date.parse(ref)) / 86_400_000);
  const freshness: Component = Number.isFinite(days)
    ? { score: round1(days <= 7 ? 100 : days <= 30 ? 80 : days <= 90 ? 55 : days <= 365 ? 30 : 10), why: `${basis ? "source last updated" : "first seen by AgentSmith"} ${Math.floor(days)} days ago` }
    : { score: null, why: "no date known" };

  const components = { reward, credibility, suitability, completeness, freshness };
  let total = 0; let weight = 0;
  for (const [k, c] of Object.entries(components) as Array<[keyof typeof WEIGHTS_V2, Component]>) {
    if (c.score === null) { explanation.push(`${k}: not scored (${c.why})`); continue; }
    total += c.score * WEIGHTS_V2[k]; weight += WEIGHTS_V2[k];
    explanation.push(`${k} ${c.score} × ${WEIGHTS_V2[k]}: ${c.why}`);
  }
  let priority = weight >= 0.5 ? round1(total / weight) : null;
  if (priority !== null && INCIDENT_RECOVERY.test(`${String(v("projectName") ?? "")} ${String(v("programmeName") ?? "")}`) && priority > 40) {
    explanation.push(`priority capped at 40 (from ${priority}): a recovery or forensics bounty is not a vulnerability-research opportunity`); priority = 40;
  }
  if (priority === null) explanation.push("too little is known to compute a priority (components covering less than half of the weight)");
  else if (weight < 1) explanation.push(`priority is the weighted average of the ${Math.round(weight * 100)}% of weight that could be scored`);
  if (meta.sourceCount > 1) explanation.push(`reported by ${meta.sourceCount} sources`);
  return { version: SCORING_VERSION_V2, priority, components, explanation };
}

/** What the newest X entry on a programme says (stored on its x-scout observation as fields.xEntry, x-feed.ts). */
export type XFacts = {
  trustLevel: "official_link" | "project_confirmed" | "project_unconfirmed" | "unverified"; trustScore: number; trustWhy: string;
  payoutModel: "platform_managed" | "self_hosted" | null; bondRequired: boolean; bondText: string | null; deadline: string | null; rewardPoolText: string | null; codeTags: string[];
};
/** A hack note as the ranking reads it (hack-notes.ts). */
export type HackFact = { id: string; hackDate: string; protocol: string; amountLostText: string; codeKinds: string[] };
export type ScoreMeta = { now: Date; firstSeenAt: string; sourceCount: number; x?: XFacts | null; lastSeenOnX?: string | null; hacks?: readonly HackFact[] };

/** a hack dated within this many days of now boosts programmes in the same kind of code */
export const HACK_WINDOW_DAYS = 60;
export const HACK_BOOST_EACH = 5;
export const HACK_BOOST_MAX = 10;
/** "Smart Contract", "smart-contract" and "smart contract" are one tag */
export const tagKey = (t: string): string => t.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, " ").trim();
const dateOnly = (s: string) => s.slice(0, 10);

/**
 * Tags too broad to link a hack to a programme: a language, a chain or "smart contract" is shared by most of the board, so a
 * match on one of these alone boosted everything and ranked nothing. A hack counts only when a narrower tag matches too
 * (lending, bridge, multisig, oracle, ...).
 */
export const GENERIC_CODE_TAGS: ReadonlySet<string> = new Set([
  "solidity", "vyper", "rust", "move", "cairo", "go", "golang", "typescript", "javascript", "python", "c", "anchor", "cosmwasm", "func", "yul", "huff",
  "evm", "svm", "ethereum", "solana", "bsc", "bnb chain", "polygon", "arbitrum", "optimism", "base", "avalanche", "sui", "aptos", "cosmos", "ton", "near", "starknet", "tron", "bitcoin", "l1", "l2", "layer 1", "layer 2",
  "smart contract", "smart contracts", "blockchain", "dlt", "defi", "web3", "crypto", "protocol", "dapp", "on chain", "onchain", "contract", "contracts", "program", "programs", "web", "web2", "websites and applications", "websites apps", "web applications",
  "overall", "other", "infrastructure", "services", "core contracts", "core smart contracts", "blockchain dlt", "chain", "chain native", "l1 l2", "wasm", "token", "sdk",
]);

/** The programme's tags for hack matching: categories, technologies, asset types and the X entry's code tags. */
export function programmeTags(r: Resolution, x?: XFacts | null): string[] {
  const v = (k: string) => arr(r.resolved[k]?.value);
  return [...new Set([...v("categories"), ...v("technologies"), ...v("assetTypes"), ...(x?.codeTags ?? [])].map(tagKey).filter(Boolean))];
}
/** Hacks dated in the last HACK_WINDOW_DAYS days sharing a tag narrower than a language or chain with the programme, newest first. */
export function matchingHacks(tags: readonly string[], hacks: readonly HackFact[], now: Date): Array<HackFact & { matched: string[] }> {
  const have = new Set(tags);
  const since = now.getTime() - HACK_WINDOW_DAYS * 86_400_000;
  return hacks.filter((h) => { const t = Date.parse(`${dateOnly(h.hackDate)}T00:00:00Z`); return t >= since - 86_400_000 && t <= now.getTime(); })
    .map((h) => ({ ...h, matched: [...new Set(h.codeKinds.map(tagKey).filter((k) => have.has(k) && !GENERIC_CODE_TAGS.has(k)))] })).filter((h) => h.matched.length > 0)
    .sort((a, b) => b.hackDate.localeCompare(a.hackDate) || a.id.localeCompare(b.id));
}

/**
 * bounty-rank/3. Starts from the bounty-rank/2 components (unchanged rules), then:
 * - credibility: a programme known only from X (social_reported / unverified) takes the X entry's trust (official link 65, the
 *   project's own confirmed account 60, unconfirmed 40, no official link 20) instead of 20;
 * - freshness: the newest of "source last updated" and "seen on X" is the date, else first seen;
 * - profit (new, weight 0.15): expected profit (profit.ts) on a log scale, every input in the explanation; null when no dollar reward;
 * - hack boost: +5 for each hack dated in the last 60 days in the same kind of code (a shared tag narrower than a language or
 *   chain: GENERIC_CODE_TAGS never count), at most +10, after the weighted average;
 * - the recovery-bounty cap (40) still applies last.
 */
export function scoreProgramme(r: Resolution, meta: ScoreMeta): Score {
  const base = scoreProgrammeV2(r, meta);
  const c = base.components;
  const x = meta.x ?? null;
  const v = (k: string) => r.resolved[k]?.value;

  const credibility: Component = x && (r.verification === "social_reported" || r.verification === "unverified")
    ? { score: x.trustScore, why: x.trustWhy } : c.credibility!;

  const basis = (v("sourceUpdatedAt") as string | undefined) ?? null;
  const seen = meta.lastSeenOnX ?? null;
  const useSeen = !!seen && (!basis || Date.parse(seen) > Date.parse(basis));
  const ref = useSeen ? seen! : basis ?? meta.firstSeenAt;
  const days = Math.max(0, (meta.now.getTime() - Date.parse(ref)) / 86_400_000);
  const freshness: Component = Number.isFinite(days)
    ? { score: round1(days <= 7 ? 100 : days <= 30 ? 80 : days <= 90 ? 55 : days <= 365 ? 30 : 10), why: `${useSeen ? "seen on X" : basis ? "source last updated" : "first seen by AgentSmith"} ${Math.floor(days)} days ago` }
    : { score: null, why: "no date known" };

  const max = typeof v("maxReward") === "number" ? (v("maxReward") as number) : null;
  const maxUsd = usdComparable(max, (v("rewardCurrency") as string | undefined) ?? null);
  const platform = canonicalFromUrl((v("officialUrl") as string | undefined) ?? null)?.platform ?? null;
  const payoutModel = x?.payoutModel ?? (platform && MANAGED_PLATFORMS.has(platform) ? "platform_managed" : null);
  const fee = v("submissionFee") as { amount: number; note?: string | null } | undefined;
  const profit = expectedProfit({
    poolUsd: poolUsd(x?.rewardPoolText), maxUsd, fit: c.suitability!.score, deadline: x?.deadline ?? null, payoutModel,
    payoutBasis: x?.payoutModel ? "as stated in the X entry" : payoutModel ? `listed on ${platform}` : null,
    bondRequired: !!x?.bondRequired || (!!fee && fee.amount > 0), bondText: x?.bondText ?? (fee && fee.amount > 0 ? `submission fee or stake of ${fee.amount}` : null), now: meta.now,
  });
  const profitC: Component = { score: profitScore(profit.value), value: profit.value, why: profit.value === null ? profit.lines[0]!.replace(/^expected profit: /, "") : `${profit.lines[0]!} (log scale: $100 = 0, $100,000 = 100)` };

  const components: Record<keyof typeof WEIGHTS, Component> = { reward: c.reward!, credibility, suitability: c.suitability!, completeness: c.completeness!, freshness, profit: profitC };
  const explanation: string[] = [];
  let total = 0; let weight = 0;
  for (const [k, comp] of Object.entries(components) as Array<[keyof typeof WEIGHTS, Component]>) {
    if (comp.score === null) { explanation.push(`${k}: not scored (${comp.why})`); continue; }
    total += comp.score * WEIGHTS[k]; weight += WEIGHTS[k];
    explanation.push(`${k} ${comp.score} × ${WEIGHTS[k]}: ${comp.why}`);
  }
  explanation.push(...profit.lines.slice(1).map((l) => `profit input:${l.replace(/^ +/, " ")}`));
  let priority = weight >= 0.5 ? round1(total / weight) : null;

  const hacks = matchingHacks(programmeTags(r, x), meta.hacks ?? [], meta.now);
  if (priority !== null && hacks.length) {
    const boost = Math.min(HACK_BOOST_MAX, HACK_BOOST_EACH * hacks.length);
    const after = Math.min(100, round1(priority + boost));
    explanation.push(`hack boost +${round1(after - priority)} (${HACK_BOOST_EACH} per recent hack, at most ${HACK_BOOST_MAX}): ${hacks.map((h) => `${h.protocol} was hacked on ${dateOnly(h.hackDate)}${h.amountLostText ? ` (${h.amountLostText} lost)` : ""} in the same kind of code (${h.matched.join(", ")})`).join("; ")}`);
    priority = after;
  }
  if (priority !== null && INCIDENT_RECOVERY.test(`${String(v("projectName") ?? "")} ${String(v("programmeName") ?? "")}`) && priority > 40) {
    explanation.push(`priority capped at 40 (from ${priority}): a recovery or forensics bounty is not a vulnerability-research opportunity`); priority = 40;
  }
  if (priority === null) explanation.push("too little is known to compute a priority (components covering less than half of the weight)");
  else if (weight < 1) explanation.push(`priority is the weighted average of the ${Math.round(weight * 100)}% of weight that could be scored`);
  if (meta.sourceCount > 1) explanation.push(`reported by ${meta.sourceCount} sources`);
  return { version: SCORING_VERSION, priority, components, explanation };
}
