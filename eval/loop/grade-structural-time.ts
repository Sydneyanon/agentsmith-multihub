/**
 * Frozen grader for loop experiment LX-0001 (structural-time/c1 on SolidiFI Timestamp-Dependency). Pure: reads the SolidiFI checkout
 * given on the command line, writes nothing but its JSON result to stdout. Its sha256 is in eval/loop/experiments/LX-0001/prereg.json.
 *
 *   npx tsx eval/loop/grade-structural-time.ts <SolidiFI-benchmark checkout>
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { parseSolidity, type Expr, type Stmt } from "../../apps/api/src/analysis/solidity/parser.js";
import { analyzeSources } from "../../apps/api/src/analysis/solidity/specialists.js";
import { structuralTimeC1 } from "../../apps/api/src/engine/candidates/structural-time-c1.js";

export interface Range { loc: number; length: number }
/** BugLog_<i>.csv: `loc,length,bug type,approach`; loc is a 1-based line in the buggy file. */
export function parseBugLog(text: string): Range[] {
  return text.split(/\r?\n/).slice(1).map((l) => l.split(",")).filter((c) => c.length >= 2 && /^\d+$/.test(c[0]!.trim()) && /^\d+$/.test(c[1]!.trim()))
    .map((c) => ({ loc: Number(c[0]), length: Math.max(1, Number(c[1])) }));
}
/** The original contract: the buggy file with every injected line range removed. */
export function removeInjected(buggy: string, ranges: readonly Range[]): string {
  const drop = new Set<number>(); for (const r of ranges) for (let k = 0; k < r.length; k++) drop.add(r.loc + k);
  return buggy.split("\n").filter((_l, i) => !drop.has(i + 1)).join("\n");
}
export const inRange = (line: number, ranges: readonly Range[]): boolean => ranges.some((r) => line >= r.loc && line < r.loc + r.length);

/** Null N1 (keyword): every line of a reachable, state-changing function that mentions block.timestamp or now. */
export function keywordNull(path: string, text: string): number[] {
  const lines = new Set<number>();
  const p = parseSolidity(path, text);
  const visit = (e: Expr | null | undefined): void => {
    if (!e) return;
    if ((e.k === "member" && e.name === "timestamp" && e.obj.k === "id" && e.obj.name === "block") || (e.k === "id" && e.name === "now")) lines.add(e.line);
    switch (e.k) {
      case "member": visit(e.obj); break; case "index": visit(e.obj); visit(e.idx); break;
      case "call": visit(e.fn); e.args.forEach(visit); Object.values(e.opts).forEach(visit); break;
      case "unary": case "update": case "delete": visit(e.e); break; case "binary": case "assign": visit(e.l); visit(e.r); break;
      case "ternary": visit(e.c); visit(e.a); visit(e.b); break; case "tuple": e.items.forEach(visit); break; case "new": e.args.forEach(visit); break;
    }
  };
  const walk = (ss: Stmt[]): void => { for (const s of ss) { switch (s.k) {
    case "expr": visit(s.e); break; case "decl": visit(s.init); break; case "if": visit(s.cond); walk(s.then); walk(s.els); break;
    case "loop": visit(s.cond); walk(s.body); break; case "block": walk(s.body); break; case "return": visit(s.e); break;
    case "try": visit(s.call); walk(s.body); s.catches.forEach(walk); break; default: break; } } };
  for (const c of p.contracts) for (const f of c.functions) {
    if (!f.body || f.kind === "modifier" || f.kind === "constructor" || ["view", "pure", "constant"].includes(f.mutability)) continue;
    if (!(f.kind === "fallback" || f.kind === "receive" || ["public", "external", ""].includes(f.visibility))) continue;
    walk(f.body);
  }
  return [...lines].sort((a, b) => a - b);
}

export interface PairResult { id: number; evaluable: boolean; why?: string; injected: number; c1_vuln_lines: number[]; c1_vuln_in_range: number; c1_fixed_lines: number[];
  null_vuln_in_range: number; null_fixed_lines: number[]; baseline_time_findings: number; instances_hit: number; buggy_sha256: string; fixed_sha256: string }

export function gradePair(id: number, buggy: string, log: string): PairResult {
  const sha = (s: string) => createHash("sha256").update(s).digest("hex");
  const ranges = parseBugLog(log); const fixed = removeInjected(buggy, ranges);
  const base: PairResult = { id, evaluable: false, injected: ranges.length, c1_vuln_lines: [], c1_vuln_in_range: 0, c1_fixed_lines: [], null_vuln_in_range: 0, null_fixed_lines: [], baseline_time_findings: 0, instances_hit: 0, buggy_sha256: sha(buggy), fixed_sha256: sha(fixed) };
  if (!ranges.length) return { ...base, why: "bug log has no injected range" };
  const pb = parseSolidity(`buggy_${id}.sol`, buggy); const pf = parseSolidity(`fixed_${id}.sol`, fixed);
  if (!pb.contracts.length || !pf.contracts.length) return { ...base, why: "a version did not parse (no contract found)" };
  // Unique lines: two findings on one line (e.g. `now % 15 == 0` is both kinds) count once, inside and outside the ranges alike.
  const uniq = (xs: number[]) => [...new Set(xs)].sort((a, b) => a - b);
  const vb = uniq(structuralTimeC1([{ path: `buggy_${id}.sol`, text: buggy }]).findings.map((f) => f.line));
  const vf = uniq(structuralTimeC1([{ path: `fixed_${id}.sol`, text: fixed }]).findings.map((f) => f.line));
  const nb = keywordNull(`buggy_${id}.sol`, buggy); const nf = keywordNull(`fixed_${id}.sol`, fixed);
  // Baseline: the active structural analyzer has no time-manipulation class; counted from its real output, not assumed.
  const baseline = analyzeSources([{ path: `buggy_${id}.sol`, text: buggy }]).findings.filter((f) => (f.class as string) === "time-manipulation").length;
  return { ...base, evaluable: true, c1_vuln_lines: vb, c1_vuln_in_range: vb.filter((l) => inRange(l, ranges)).length, c1_fixed_lines: vf,
    null_vuln_in_range: nb.filter((l) => inRange(l, ranges)).length, null_fixed_lines: nf, baseline_time_findings: baseline,
    instances_hit: ranges.filter((r) => vb.some((l) => l >= r.loc && l < r.loc + r.length)).length };
}

export type Verdict = "pass" | "fail" | "insufficient";
/** The preregistered decision rule (eval/loop/experiments/LX-0001/prereg.md §Pass rule). */
export function decide(rows: readonly PairResult[]) {
  const ev = rows.filter((r) => r.evaluable); const n = ev.length;
  const detected = ev.filter((r) => r.c1_vuln_in_range > 0).length; const fixedAlarms = ev.filter((r) => r.c1_fixed_lines.length > 0).length;
  const allVuln = ev.reduce((s, r) => s + r.c1_vuln_lines.length, 0); const inRangeAll = ev.reduce((s, r) => s + r.c1_vuln_in_range, 0);
  const precision = allVuln ? inRangeAll / allVuln : 0;
  const nullDetected = ev.filter((r) => r.null_vuln_in_range > 0).length; const nullFixed = ev.filter((r) => r.null_fixed_lines.length > 0).length;
  const baselineDetected = ev.filter((r) => r.baseline_time_findings > 0).length;
  const instances = ev.reduce((s, r) => s + r.injected, 0); const instancesHit = ev.reduce((s, r) => s + r.instances_hit, 0);
  const m = { evaluable_pairs: n, detected_pairs: detected, fixed_false_alarm_pairs: fixedAlarms, location_precision: Math.round(precision * 1000) / 1000,
    injected_instances: instances, instances_hit: instancesHit, null_detected_pairs: nullDetected, null_fixed_false_alarm_pairs: nullFixed,
    baseline_detected_pairs: baselineDetected, candidate_net: detected - fixedAlarms, null_net: nullDetected - nullFixed };
  const checks = { enough_pairs: n >= 30, detection_half: detected * 2 >= n, fixed_alarms_at_most_10pct: fixedAlarms * 10 <= n, precision_at_least_0_8: precision >= 0.8,
    beats_baseline: detected > baselineDetected, beats_keyword_null: detected - fixedAlarms > nullDetected - nullFixed };
  const verdict: Verdict = !checks.enough_pairs ? "insufficient" : Object.values(checks).every(Boolean) ? "pass" : "fail";
  return { verdict, metrics: m, checks };
}

if (process.argv[1]?.endsWith("grade-structural-time.ts")) {
  const root = process.argv[2]; if (!root) { console.error("usage: grade-structural-time.ts <SolidiFI checkout>"); process.exit(2); }
  const dir = join(root, "buggy_contracts", "Timestamp-Dependency"); const rows: PairResult[] = [];
  for (let i = 1; i <= 50; i++) {
    const b = join(dir, `buggy_${i}.sol`); const l = join(dir, `BugLog_${i}.csv`);
    if (!existsSync(b) || !existsSync(l)) { rows.push({ id: i, evaluable: false, why: "file missing", injected: 0, c1_vuln_lines: [], c1_vuln_in_range: 0, c1_fixed_lines: [], null_vuln_in_range: 0, null_fixed_lines: [], baseline_time_findings: 0, instances_hit: 0, buggy_sha256: "", fixed_sha256: "" }); continue; }
    rows.push(gradePair(i, readFileSync(b, "utf8"), readFileSync(l, "utf8")));
  }
  process.stdout.write(JSON.stringify({ experiment: "LX-0001", ...decide(rows), pairs: rows }, null, 1) + "\n");
}
