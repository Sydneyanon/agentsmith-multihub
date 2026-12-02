/**
 * Statistics of docs/architecture/sentinel-plan.md §6.2, exactly: Clopper–Pearson exact 95% intervals (two-sided for display,
 * one-sided for gates), the zero-event one-sided upper bound `1 − 0.05^(1/n)`, and the sufficiency rule SUFF-1.
 * Pure functions; no rounding except where a caller formats a value.
 */

function logGamma(x: number): number {
  // Lanczos approximation (g = 7, n = 9); accurate to ~1e-15 for x > 0
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  x -= 1;
  let a = c[0]!;
  const t = x + 7.5;
  for (let i = 1; i < 9; i++) a += c[i]! / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

function logPmf(k: number, n: number, p: number): number {
  if (p <= 0) return k === 0 ? 0 : -Infinity;
  if (p >= 1) return k === n ? 0 : -Infinity;
  return logGamma(n + 1) - logGamma(k + 1) - logGamma(n - k + 1) + k * Math.log(p) + (n - k) * Math.log1p(-p);
}

/** P(X ≤ k) for X ~ Binomial(n, p). */
export function binomCdf(k: number, n: number, p: number): number {
  if (k < 0) return 0;
  if (k >= n) return 1;
  let s = 0;
  for (let i = 0; i <= k; i++) s += Math.exp(logPmf(i, n, p));
  return Math.min(1, s);
}

/** Bisection on a function decreasing in p. */
function solveDecreasing(f: (p: number) => number, target: number): number {
  let lo = 0, hi = 1;
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) > target) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

function check(k: number, n: number): void {
  if (!Number.isInteger(k) || !Number.isInteger(n) || n <= 0 || k < 0 || k > n) throw new RangeError(`invalid proportion ${k}/${n}`);
}

/** Two-sided exact (Clopper–Pearson) interval at level 1 − alpha. */
export function clopperPearson(k: number, n: number, alpha = 0.05): { lower: number; upper: number } {
  check(k, n);
  // lower: P(X ≥ k | p) = alpha/2, i.e. 1 − P(X ≤ k−1 | p) = alpha/2; P(X ≤ k−1 | p) decreases in p
  const lower = k === 0 ? 0 : solveDecreasing((p) => binomCdf(k - 1, n, p), 1 - alpha / 2);
  const upper = k === n ? 1 : solveDecreasing((p) => binomCdf(k, n, p), alpha / 2);
  return { lower, upper };
}

/** One-sided exact upper bound at level 1 − alpha. With zero events this is exactly 1 − alpha^(1/n) (§6.2). */
export function upperBoundOneSided(k: number, n: number, alpha = 0.05): number {
  check(k, n);
  if (k === 0) return 1 - Math.pow(alpha, 1 / n);
  if (k === n) return 1;
  return solveDecreasing((p) => binomCdf(k, n, p), alpha);
}

/** One-sided exact lower bound at level 1 − alpha. */
export function lowerBoundOneSided(k: number, n: number, alpha = 0.05): number {
  check(k, n);
  if (k === 0) return 0;
  if (k === n) return Math.pow(alpha, 1 / n);
  return solveDecreasing((p) => binomCdf(k - 1, n, p), 1 - alpha);
}

export type Exposure = "blind" | "blind-labels" | "tuned" | "seen" | "scored" | "same-family-authored" | "not_recorded";

export interface SufficiencyInput {
  numerator: number;
  denominator: number;
  /** Independent codebase clusters; null when the record does not state them. */
  clusters: number | null;
  exposure: Exposure;
  /** For a zero-tolerance gate (fpr_ctrl) §6.2 replaces SUFF-1 with the K10 exercise minimum. */
  zeroToleranceGate?: boolean;
  /** Whether the K10 exercise minimum was recorded as met (only for zero-tolerance gates). */
  k10ExerciseMet?: boolean | null;
}

export interface Sufficiency { sufficient: boolean; missing: string[] }

/** SUFF-1 (sentinel-plan §6.2). Every condition is checked and every failing one is named. */
export function suff1(m: SufficiencyInput): Sufficiency {
  const missing: string[] = [];
  if (m.zeroToleranceGate) {
    if (m.k10ExerciseMet !== true) missing.push(m.k10ExerciseMet === false ? "K10 exercise minimum not met" : "K10 exercise minimum not recorded");
    return { sufficient: missing.length === 0, missing };
  }
  if (m.denominator < 30) missing.push(`n = ${m.denominator} < 30`);
  if (m.clusters === null) missing.push("codebase clusters not recorded");
  else if (m.clusters < 5) missing.push(`${m.clusters} codebase clusters < 5`);
  if (m.exposure !== "blind" && m.exposure !== "blind-labels") missing.push(`exposure is ${m.exposure.replace("_", " ")}, not blind or blind-labels`);
  if (m.denominator > 0) {
    const { lower, upper } = clopperPearson(m.numerator, m.denominator);
    if (upper - lower > 0.30) missing.push(`95% interval width ${(upper - lower).toFixed(3)} > 0.30`);
  }
  return { sufficient: missing.length === 0, missing };
}
