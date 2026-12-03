/**
 * Per-engine DEVELOPMENT baseline on stored real-code records (eval/dev/engine-baseline-nssc-1/RULES.md, fixed before scoring).
 * Pure: it reads nothing and runs no engine. Leads on no key item are NOT adjudicated, so no precision is computed anywhere here.
 */
export const DEV_BASELINE_RULES = "engine-dev-baseline/1";

export interface KeyItem { id: string; file: string; contract: string; function: string; class: string; accepted_classes: string[] }
export interface Anchor { file: string; contract: string; function: string; class: string }
export interface InvestigationIn { investigation_id: string; anchor: Anchor; hypotheses: Array<{ hypothesis_id: string; generator: string }> }
export interface HypothesisIn { id: string; evaluations: Array<{ evaluator_id: string; outcome: string; created_at: string }> }
export interface TemplateResult { hypothesis_id: string; outcome: string; abstained?: boolean; code?: string | null }

export const PRODUCERS: Array<{ id: "structural" | "slither"; prefix: string }> = [
  { id: "structural", prefix: "solidity-structural-specialists@" },
  { id: "slither", prefix: "slither@" },
];
const FOUNDRY = "foundry-forge";
const NO_VALIDATOR = "no-independent-validator";

export interface KeyResult { id: string; location: boolean; strict: boolean; lead_classes: string[]; near: string[] }
export interface ProducerScore {
  version: string | null; leads: number; investigations: number; by_class: Array<{ class: string; leads: number }>;
  key: KeyResult[]; matched_location: string[]; matched_strict: string[]; missed: string[]; only_this_producer: string[];
  leads_on_no_key_item: number; precision: "NOT MEASURED";
}
export interface ExecutorScore {
  attempts: number; supports: number; weakens: number; abstained: number; abstained_by_cause: Array<{ cause: string; count: number }>;
  by_class: Array<{ class: string; attempts: number; supports: number; weakens: number; abstained: number }>;
  key_items_supported: string[]; key_items_weakened: string[]; key_items_attempted: string[];
}
export interface DevBaseline {
  rules: string; label: string; key_items: number;
  producers: Record<string, ProducerScore>;
  union: { matched_location: string[]; matched_strict: string[]; by_both: string[]; by_neither: string[]; stronger_single: { producer: string | null; matched_strict: number }; note: string };
  executors: { challenge: ExecutorScore; foundry: ExecutorScore };
  not_measured: string[];
}

const sameFn = (a: Anchor, k: KeyItem) => a.file === k.file && a.contract === k.contract && a.function === k.function;
const sorted = (s: Iterable<string>) => [...new Set(s)].sort();
function tally(xs: string[]): Array<[string, number]> {
  const m = new Map<string, number>(); for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

export function scoreDevBaseline(key: KeyItem[], investigations: InvestigationIn[], hypotheses: HypothesisIn[], templateResults: TemplateResult[]): DevBaseline {
  const ids = new Set<string>(); for (const k of key) { if (ids.has(k.id)) throw new Error(`dev baseline: duplicate key item ${k.id}`); ids.add(k.id); }
  const invOf = new Map<string, InvestigationIn>();
  for (const inv of investigations) for (const h of inv.hypotheses) { if (invOf.has(h.hypothesis_id)) throw new Error(`dev baseline: hypothesis ${h.hypothesis_id} is in two investigations`); invOf.set(h.hypothesis_id, inv); }
  const keysAt = (a: Anchor) => key.filter((k) => sameFn(a, k));

  const producers: Record<string, ProducerScore> = {};
  for (const p of PRODUCERS) {
    const mine = investigations.map((inv) => ({ inv, hs: inv.hypotheses.filter((h) => h.generator.startsWith(p.prefix)) })).filter((x) => x.hs.length > 0);
    const versions = sorted(mine.flatMap((x) => x.hs.map((h) => h.generator.slice(p.prefix.length))));
    const results: KeyResult[] = key.map((k) => {
      const at = mine.filter((x) => sameFn(x.inv.anchor, k));
      const near = mine.filter((x) => x.inv.anchor.file === k.file && x.inv.anchor.contract === k.contract && x.inv.anchor.function !== k.function && x.inv.anchor.class === k.class);
      return { id: k.id, location: at.length > 0, strict: at.some((x) => k.accepted_classes.includes(x.inv.anchor.class)), lead_classes: sorted(at.map((x) => x.inv.anchor.class)), near: sorted(near.map((x) => x.inv.anchor.function)) };
    });
    producers[p.id] = {
      version: versions.length === 1 ? versions[0]! : versions.length === 0 ? null : versions.join(", "),
      leads: mine.reduce((n, x) => n + x.hs.length, 0), investigations: mine.length,
      by_class: tally(mine.flatMap((x) => x.hs.map(() => x.inv.anchor.class))).map(([c, n]) => ({ class: c, leads: n })),
      key: results, matched_location: results.filter((r) => r.location).map((r) => r.id), matched_strict: results.filter((r) => r.strict).map((r) => r.id),
      missed: results.filter((r) => !r.location).map((r) => r.id), only_this_producer: [],
      leads_on_no_key_item: mine.filter((x) => keysAt(x.inv.anchor).length === 0).reduce((n, x) => n + x.hs.length, 0), precision: "NOT MEASURED",
    };
  }
  for (const p of PRODUCERS) producers[p.id]!.only_this_producer = producers[p.id]!.matched_strict.filter((id) => PRODUCERS.every((q) => q.id === p.id || !producers[q.id]!.matched_strict.includes(id)));
  const all = (f: (s: ProducerScore) => string[]) => sorted(PRODUCERS.flatMap((p) => f(producers[p.id]!)));
  const strictUnion = all((s) => s.matched_strict);
  const best = [...PRODUCERS].sort((a, b) => producers[b.id]!.matched_strict.length - producers[a.id]!.matched_strict.length)[0]!;
  const tie = PRODUCERS.filter((p) => producers[p.id]!.matched_strict.length === producers[best.id]!.matched_strict.length).length > 1;

  const executor = (rows: Array<{ hypothesis_id: string; outcome: string; cause: string | null }>): ExecutorScore => {
    const withInv = rows.map((r) => { const inv = invOf.get(r.hypothesis_id); if (!inv) throw new Error(`dev baseline: result for unknown hypothesis ${r.hypothesis_id}`); return { ...r, inv }; });
    const abst = (r: { outcome: string }) => r.outcome !== "supports" && r.outcome !== "weakens" && r.outcome !== "contradicts";
    const weak = (r: { outcome: string }) => r.outcome === "weakens" || r.outcome === "contradicts";
    const keyIds = (f: (r: (typeof withInv)[number]) => boolean) => sorted(withInv.filter(f).flatMap((r) => keysAt(r.inv.anchor).map((k) => k.id)));
    return {
      attempts: rows.length, supports: rows.filter((r) => r.outcome === "supports").length, weakens: rows.filter(weak).length, abstained: rows.filter(abst).length,
      abstained_by_cause: tally(rows.filter(abst).map((r) => r.cause ?? "not recorded")).map(([cause, count]) => ({ cause, count })),
      by_class: sorted(withInv.map((r) => r.inv.anchor.class)).map((c) => { const of = withInv.filter((r) => r.inv.anchor.class === c); return { class: c, attempts: of.length, supports: of.filter((r) => r.outcome === "supports").length, weakens: of.filter(weak).length, abstained: of.filter(abst).length }; }),
      key_items_supported: keyIds((r) => r.outcome === "supports"), key_items_weakened: keyIds(weak), key_items_attempted: keyIds(() => true),
    };
  };
  // the latest evaluation per (hypothesis, evaluator); Foundry's rows come from the template step's own results (they carry the abstention code)
  const challengeRows: Array<{ hypothesis_id: string; outcome: string; cause: string | null }> = [];
  for (const h of hypotheses) {
    const latest = new Map<string, { outcome: string; created_at: string }>();
    for (const e of h.evaluations) { if (e.evaluator_id === FOUNDRY) continue; const cur = latest.get(e.evaluator_id); if (!cur || e.created_at > cur.created_at) latest.set(e.evaluator_id, e); }
    for (const [evaluator, e] of latest) challengeRows.push({ hypothesis_id: h.id, outcome: e.outcome, cause: evaluator === NO_VALIDATOR ? "no validator for this class" : e.outcome === "inconclusive" ? "validator abstained" : null });
  }
  const foundryRows = templateResults.map((r) => ({ hypothesis_id: r.hypothesis_id, outcome: r.outcome, cause: r.abstained ? (r.code ?? "not recorded") : null }));

  return {
    rules: DEV_BASELINE_RULES, label: "DEVELOPMENT EVIDENCE: stored records of one run on a public teaching repository; structural analyzer tuned on it; no adjudication; not a capability measurement",
    key_items: key.length, producers,
    union: { matched_location: all((s) => s.matched_location), matched_strict: strictUnion,
      by_both: key.map((k) => k.id).filter((id) => PRODUCERS.every((p) => producers[p.id]!.matched_strict.includes(id))),
      by_neither: key.map((k) => k.id).filter((id) => !strictUnion.includes(id)),
      stronger_single: { producer: tie ? null : best.id, matched_strict: producers[best.id]!.matched_strict.length },
      note: "descriptive only: eight items from one tuned repository support no claim that a combination is better" },
    executors: { challenge: executor(challengeRows), foundry: executor(foundryRows) },
    not_measured: ["precision and false-discovery proportion (leads on no key item are not adjudicated)", "strict recall as the Sentinel plan defines it (held-out sets only)", "APEX, Weirdness and Claude specialists (no comparable records in this run)", "any reliability score (eight items, one repository)"],
  };
}
