import { amountsIn } from "./money.js";

/**
 * Expected profit of hunting a programme, folded into bounty-rank/3 (rank.ts). Pure and deterministic.
 *
 *   expected profit = reward pool (or maximum reward) × take rate × fit × time left × platform rules × crowd
 *
 * Every input is shown in the explanation. An input that is not known is LEFT OUT (it neither raises nor lowers the figure) and the
 * explanation says so, the way rank.ts leaves a null component out of the weighted average. Without a dollar reward there is no figure.
 *
 * The take rate is configuration with a recorded source, not a model output. Changing it changes the ranking, so it is part of the
 * scoring version: a new rate is a new SCORING_VERSION.
 */
export const TAKE_RATE = { value: 0.0256, source: "measured on 3 graded practice runs, 8 Dec 2026" } as const;
/** a contest or programme with this many days or more left counts as fully open; fewer days scale down linearly */
export const FULL_TIME_DAYS = 14;
export const PLATFORM_FACTOR = { platform_managed: 1, self_hosted: 0.7 } as const;
export const BOND_FACTOR = 0.9;
/** platforms whose programmes are refereed and paid by the platform (canonical.ts keys) */
export const MANAGED_PLATFORMS = new Set(["immunefi", "cantina", "sherlock", "hackenproof", "code4rena", "codehawks", "mantis"]);

export type ProfitInputs = {
  /** reward pool of a contest in USD, when stated */
  poolUsd: number | null;
  /** stated maximum reward in USD-comparable currency */
  maxUsd: number | null;
  /** suitability 0-100 (rank.ts), null when not scored */
  fit: number | null;
  /** ISO date the contest or programme ends, when stated */
  deadline: string | null;
  payoutModel: "platform_managed" | "self_hosted" | null;
  /** where the payout model came from, for the explanation */
  payoutBasis: string | null;
  bondRequired: boolean;
  bondText: string | null;
  now: Date;
};
export type Factor = { name: string; value: number | null; why: string };
export type Profit = { value: number | null; pot: { usd: number | null; basis: string }; factors: Factor[]; lines: string[] };

const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const fmt = (n: number) => String(Math.round(n * 10_000) / 10_000);

/** the dollar amount in a pool text such as "$250,000 pool" or "250k USDC" (largest amount; null when it is not in dollars) */
export function poolUsd(text: string | null | undefined): number | null {
  if (!text || !/\$|\busd[ct]?\b/i.test(text)) return null;
  const a = amountsIn(text); return a.length ? Math.max(...a) : null;
}

export function expectedProfit(i: ProfitInputs): Profit {
  const pot = i.poolUsd !== null ? { usd: i.poolUsd, basis: `reward pool ${usd(i.poolUsd)}` }
    : i.maxUsd !== null ? { usd: i.maxUsd, basis: `maximum reward ${usd(i.maxUsd)}` } : { usd: null, basis: "no reward pool or maximum reward in dollars" };
  const factors: Factor[] = [];
  factors.push({ name: "take rate", value: TAKE_RATE.value, why: `${TAKE_RATE.value} (${TAKE_RATE.source})` });
  factors.push(i.fit === null ? { name: "fit", value: null, why: "not known (no scope stated): left out" } : { name: "fit", value: i.fit / 100, why: `${fmt(i.fit / 100)} (suitability ${i.fit} of 100)` });
  if (!i.deadline) factors.push({ name: "time left", value: null, why: "no end date stated: left out" });
  else {
    const days = Math.floor((Date.parse(`${i.deadline.slice(0, 10)}T23:59:59Z`) - i.now.getTime()) / 86_400_000);
    const v = days < 0 ? 0 : Math.min(1, (days + 1) / FULL_TIME_DAYS);
    factors.push({ name: "time left", value: v, why: days < 0 ? `0 (ended ${i.deadline.slice(0, 10)})` : `${fmt(v)} (${days + 1} days left until ${i.deadline.slice(0, 10)}; ${FULL_TIME_DAYS} or more count fully)` });
  }
  let platform: number | null = i.payoutModel ? PLATFORM_FACTOR[i.payoutModel] : null;
  const pw: string[] = [];
  if (i.payoutModel === "platform_managed") pw.push(`a bounty platform referees and pays${i.payoutBasis ? `, ${i.payoutBasis}` : ""}`);
  else if (i.payoutModel === "self_hosted") pw.push(`the project pays itself, no referee${i.payoutBasis ? `, ${i.payoutBasis}` : ""}`);
  if (i.bondRequired) { platform = (platform ?? 1) * BOND_FACTOR; pw.push(`× ${BOND_FACTOR}: a bond is required to submit${i.bondText ? ` (${i.bondText})` : ""}`); }
  factors.push(platform === null ? { name: "platform rules", value: null, why: "payout model not stated: left out" } : { name: "platform rules", value: platform, why: `${fmt(platform)} (${pw.join("; ")})` });
  factors.push({ name: "crowd", value: null, why: "no data on how many others hunt it: left out" });

  const value = pot.usd === null ? null : Math.round(factors.reduce((acc, f) => acc * (f.value ?? 1), pot.usd));
  const lines = [
    value === null ? `expected profit: not computed (${pot.basis})` : `expected profit ${usd(value)} = ${pot.basis} × ${factors.map((f) => f.value === null ? `${f.name} (left out)` : `${f.name} ${fmt(f.value)}`).join(" × ")}`,
    ...factors.map((f) => `  ${f.name}: ${f.why}`),
  ];
  return { value, pot, factors, lines };
}

/** log scale of the expected profit for the weighted average: $100 = 0, $100,000 or more = 100; null when there is no figure */
export function profitScore(value: number | null): number | null {
  if (value === null) return null;
  return Math.round(Math.max(0, Math.min(100, ((Math.log10(Math.max(value, 1)) - 2) / 3) * 100)) * 10) / 10;
}
