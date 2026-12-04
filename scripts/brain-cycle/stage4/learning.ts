/**
 * Stage 4D: the learning loop. From the memory (what each investigation concluded), the cycle's weaknesses and the graded experiments,
 * it derives:
 *   outcomes      per engine: how the locations it raised ended (reproduced, false positive, suspected, refuted, inconclusive, abstained);
 *   recurring     weaknesses of the same kind that recur across engines, classes or runs (a weakness seen once is not yet a pattern);
 *   proposals     specific improvement proposals, each with the eleven required fields and the investigations that demonstrate it.
 * Proposals are RECORDS for the owner. The loop cannot run, register, approve or promote anything: a proposal becomes a candidate only
 * through a preregistered experiment, Sentinel's review and the owner's approval. Pure functions; no writer is imported.
 */
import type { Grade4 } from "./experiments4.js";
import { latestOf, type Case, type MemoryRecord, type MemoryStatus } from "./memory.js";

export const LEARNING_VERSION = "learning-loop/1";
export interface Proposal {
  id: string; from_weaknesses: string[];
  observed_weakness: string;
  demonstrated_by: { memory_records: string[]; cells: string[]; count: number };
  affected_component: string;
  suspected_cause: string;
  proposed_improvement: string;
  expected_benefit: string;
  possible_regressions: string;
  tests_required: string[];
  evaluation_dataset: string;
  acceptance_criteria: string;
  sentinel_review: string;
  state: "proposed" | "candidate built, graded" | "blocked: data";
  linked_experiment: string | null;
}
type Weakness = { id: string; kind: string; engine: string; class: string | null; summary: string; numbers: Record<string, number>; evidence: string[] };
type BrainIn = { weaknesses: Weakness[] };

export function outcomesByEngine(memory: readonly MemoryRecord[]): Record<string, Record<MemoryStatus | "raised", number>> {
  const out: Record<string, Record<string, number>> = {};
  for (const r of latestOf(memory).values()) {
    const engines = new Set([...r.evidence.raised.map((x) => x.engine), ...(r.evidence.reproduction.some((x) => x.verdict !== "abstained") ? ["foundry"] : [])]);
    for (const e of engines) { const o = (out[e] ??= { raised: 0 }); o.raised = (o.raised ?? 0) + 1; o[r.status] = (o[r.status] ?? 0) + 1; }
  }
  return Object.fromEntries(Object.entries(out).sort()) as never;
}
/** Weirdness: the share of its questions on locations where nothing else raised a claim and nothing was reproduced (its unconfirmed share) */
export function weirdnessContribution(memory: readonly MemoryRecord[]): { questions: number; alone: number; with_other_claim: number; on_reproduced: number; alone_pct: number; records_alone: string[] } {
  let q = 0, alone = 0, other = 0, rep = 0; const ids: string[] = [];
  for (const r of latestOf(memory).values()) {
    if (!r.evidence.raised.some((x) => x.engine === "weirdness")) continue; q++;
    const others = r.evidence.raised.filter((x) => x.engine !== "weirdness");
    if (r.status === "reproduced") rep++;
    if (others.length) other++; else { alone++; ids.push(r.id); }
  }
  return { questions: q, alone, with_other_claim: other, on_reproduced: rep, alone_pct: q ? Math.round((1000 * alone) / q) / 10 : 0, records_alone: ids.sort() };
}
export function recurringWeaknesses(weaknesses: readonly Weakness[], memory: readonly MemoryRecord[]): Array<{ kind: string; occurrences: number; engines: string[]; classes: string[]; ids: string[]; recurring: boolean; why: string }> {
  const by = new Map<string, Weakness[]>(); for (const w of weaknesses) by.set(w.kind, [...(by.get(w.kind) ?? []), w]);
  const runs = new Set(memory.map((r) => r.provenance.run_date)).size;
  return [...by].map(([kind, ws]) => {
    const engines = [...new Set(ws.map((w) => w.engine))].sort(); const classes = [...new Set(ws.map((w) => w.class).filter((c): c is string => !!c))].sort();
    const recurring = engines.length >= 2 || classes.length >= 2;
    return { kind, occurrences: ws.length, engines, classes, ids: ws.map((w) => w.id).sort(), recurring,
      why: recurring ? `seen for ${engines.length} engine(s) and ${classes.length} class(es) in this run` : `seen once (${ws[0]!.id}); across-run recurrence needs more than ${runs} run(s) in the memory` };
  }).sort((a, b) => b.occurrences - a.occurrences || a.kind.localeCompare(b.kind));
}

const recs = (memory: readonly MemoryRecord[], pred: (r: MemoryRecord) => boolean) => [...latestOf(memory).values()].filter(pred).map((r) => r.id).sort();
export function proposalsFrom(input: { weaknesses: readonly Weakness[]; memory: readonly MemoryRecord[]; grades: readonly Grade4[]; cases: readonly Case[] }): Proposal[] {
  const { weaknesses, memory, grades } = input; const out: Proposal[] = [];
  const w = (id: string) => weaknesses.find((x) => x.id === id); const g = (id: string) => grades.find((x) => x.experiment === id) ?? null;
  const ucAbstained = recs(memory, (r) => r.subject.label_class === "unchecked-call" && r.evidence.reproduction.some((x) => x.cls === "unchecked-call" && x.verdict === "abstained"));
  const reach = w("W-FOUNDRY-REACH/foundry");
  if (reach) {
    const f1 = g("E-F1");
    out.push({ id: "P4-FOUNDRY-UC-ARGS", from_weaknesses: [reach.id], linked_experiment: "E-F1", state: f1 && f1.result !== "not_run" ? "candidate built, graded" : "proposed",
      observed_weakness: `${reach.summary}. Every unchecked-call anchor the cycle produced was abstained on by T-UC-SEND@1.`,
      demonstrated_by: { memory_records: ucAbstained, cells: reach.evidence.slice(0, 50), count: ucAbstained.length },
      affected_component: "Foundry reproduction: the T-UC-SEND@1 template author (frozen) and its credit strategy",
      suspected_cause: "T-UC-SEND@1 calls only no-input, non-payable anchors and creates credit only through payable no-input functions; most real unchecked-send code takes an amount or a recipient, and deposits through a payable function with arguments.",
      proposed_improvement: "T-UC-SEND@2-candidate: encode anchor arguments and payable-with-argument credit functions by the fixed T-AC-ROLE@2 argument policy; frozen author, oracle O-SILENT@1 and derivation unchanged (apps/api/src/engine/reproduction/candidate-uc-send-2.ts).",
      expected_benefit: "more unchecked-call leads measured by execution instead of abstained; a measured anchor can separate a vulnerable version from its fix (development pair syn-unchecked-send: supports on vulnerable, weakens on fixed).",
      possible_regressions: "a harness that supports on a fixed version (a false reproduction); a changed outcome on an anchor where T-UC-SEND@1 already runs; argument values that make a guarded call revert and read as 'mechanism rejected' (a false weakens).",
      tests_required: ["the author's rewrite on synthetic ABIs (anchor inputs, payable anchor, credit with inputs, overloads, uncovered types, not_applicable)", "vulnerable/fixed synthetic pair: supports on vulnerable, not on fixed", "the frozen files byte-identical", "the candidate never writes an evaluation or evidence"],
      evaluation_dataset: "unchecked-call anchors the frozen template abstained on, development half for design and evaluation half for the decision, with every fixed twin; at least 3 eligible eval anchors; at least one vulnerable/fixed pair per half for discrimination (the current eval half has none: new pairs needed).",
      acceptance_criteria: "preregistered E-F1: eval anchors measured >= 3, zero supports on any fixed twin, zero regressions; promotion additionally needs discrimination on held-out pairs (not available) and the owner's approval.",
      sentinel_review: "sample size and duplicates after collapsing identical code; contamination against the declared exposure; judged by execution, not the parser family; false positives on fixed twins; discrimination shown on independent pairs or flagged as development-only; reproducibility of the grade.",
    });
    const ctor = recs(memory, (r) => r.evidence.reproduction.some((x) => x.verdict === "abstained" && x.code === "unsupported_by_model"));
    out.push({ id: "P4-FOUNDRY-CTOR-ARGS", from_weaknesses: [reach.id], linked_experiment: null, state: "proposed",
      observed_weakness: "Frozen templates abstain whenever the target's constructor takes parameters (23 anchors in the Stage 3 cycle: 12 unchecked-call and 11 access-control on the development half alone).",
      demonstrated_by: { memory_records: ctor.slice(0, 60), cells: [], count: ctor.length },
      affected_component: "Foundry reproduction: deployment in every template harness (_deploy)",
      suspected_cause: "the harness deploys the creation bytecode with no constructor arguments; the template author refuses rather than guess them.",
      proposed_improvement: "a deployment-arguments candidate: append ABI-encoded constructor arguments by the same fixed policy (address = deployer, uintN = 1, ...), applied to all frozen templates through the rewrite approach; abstain on any other type.",
      expected_benefit: "deployable targets for anchors now abstained with 'the constructor takes parameters'.",
      possible_regressions: "a deployment with nonsensical parameters that changes behaviour (e.g. an owner set to the attacker, a zero cap): a false support. Mitigation: the address policy is the deployer, never the attacker; measure supports on fixed twins.",
      tests_required: ["constructor encoding per type, abstain on uncovered types", "deployed bytecode identical except the appended arguments", "fixed-twin runs"],
      evaluation_dataset: "anchors abstained with the constructor reason, both halves, with fixed twins; real pairs needed for any claim beyond reach.",
      acceptance_criteria: "a new preregistration: eval anchors deployed and measured >= 3, zero supports on fixed twins, zero regressions.",
      sentinel_review: "as P4-FOUNDRY-UC-ARGS, plus a check that no argument value names the attacker.",
    });
    out.push({ id: "P4-FOUNDRY-ARBITRARY-CALL", from_weaknesses: [reach.id], linked_experiment: null, state: "blocked: data",
      observed_weakness: "On the development half, 16 of 41 unchecked-call anchors blocked by parameters take `bytes` call data (Command(address,bytes), execute(address,uint256,bytes), proxy(address,bytes)): an arbitrary external call, which the O-SILENT@1 oracle (a rejecting recipient silently loses its credit) does not describe.",
      demonstrated_by: { memory_records: ucAbstained, cells: [], count: 16 },
      affected_component: "Foundry reproduction: a missing template class (arbitrary low-level call with ignored result)",
      suspected_cause: "the Library's 'unchecked-call' class mixes two mechanisms: an unchecked send to a recipient, and an unchecked arbitrary call whose failure leaves state as if it succeeded.",
      proposed_improvement: "a new template T-UC-CALL with its own oracle: the anchor makes a low-level call to a target that reverts; state written after the call shows the call as done. Needs a defined class, preconditions, expected vulnerable and fixed behaviour, negative tests and provenance before any run.",
      expected_benefit: "execution evidence for the largest blocked group of unchecked-call anchors.",
      possible_regressions: "an oracle that fires on intended best-effort calls (honeypots and wallets often ignore results on purpose).",
      tests_required: ["synthetic twins written for the class before the template", "negative controls: a call whose result is checked; a call with no later state write"],
      evaluation_dataset: "at least 3 vulnerable/fixed pairs of the arbitrary-call mechanism; none exist in the Library now (blocked: data).",
      acceptance_criteria: "discriminates vulnerable from fixed on held-out pairs, zero supports on fixed versions.",
      sentinel_review: "oracle definition reviewed before any run; contamination of authored twins declared.",
    });
  }
  const apexFixed = w("W-FIXED-FIRES/apex"); const c1 = "E-C1";
  if (apexFixed) out.push({ id: "P4-APEX-GIFT-DATA", from_weaknesses: [apexFixed.id, "W-NO-SEPARATION/apex"], linked_experiment: c1, state: "blocked: data",
    observed_weakness: `${apexFixed.summary}; ${w("W-NO-SEPARATION/apex")?.summary ?? ""}. Stage 3's E-C1 (apex-gift-filter/c1) was graded insufficient and Sentinel rejected it as contaminated.`,
    demonstrated_by: { memory_records: recs(memory, (r) => r.subject.version === "fixed" && r.status === "false_positive" && r.evidence.raised.some((x) => x.engine === "apex")), cells: apexFixed.evidence, count: apexFixed.evidence.length },
    affected_component: "APEX exploration: the actor-value invariant",
    suspected_cause: "the actor-value invariant also breaks when another actor deliberately gives the attacker value; a fix of the attacker's own path does not remove such gifts.",
    proposed_improvement: "re-test the gift filter (unchanged) on fresh, independent fixed versions; then, if it holds, separate 'gift' paths in APEX's exploration so they are reported as a different kind, not a violation.",
    expected_benefit: "fewer APEX false positives on fixed versions; APEX separating bugs from fixes.",
    possible_regressions: "a real theft path that involves a victim's own call naming the attacker (approve-then-transferFrom) would be hidden.",
    tests_required: ["the 4 known fixed-version firings, kept as development cases", "a synthetic approve/transferFrom theft that must stay raised"],
    evaluation_dataset: "at least 3 fixed versions, never seen by the filter's author, where baseline APEX raises a violation: none available now (blocked: data).",
    acceptance_criteria: "E-C1's preregistered rule on the new set.",
    sentinel_review: "contamination (the author has read all 10 synthetic fixed versions), sample size, Foundry-supported anchors kept.",
  });
  const miss = weaknesses.filter((x) => x.kind === "W-MISS" && x.engine === "slither"); const unm = weaknesses.filter((x) => x.kind === "W-UNMAPPED");
  if (miss.length || unm.length) out.push({ id: "P4-SLITHER-CLASS-MAP-DATA", from_weaknesses: [...miss, ...unm].map((x) => x.id), linked_experiment: "E-C2", state: "blocked: data",
    observed_weakness: `${miss.map((x) => x.summary).join("; ")}; ${unm.length} Slither detectors fire mostly on one class but map to none.`,
    demonstrated_by: { memory_records: [], cells: [...miss, ...unm].flatMap((x) => x.evidence).slice(0, 60), count: [...miss, ...unm].reduce((n, x) => n + x.evidence.length, 0) },
    affected_component: "Slither: the detector-to-class map (SLITHER_DETECTOR_CLASS)",
    suspected_cause: "the map was written for the original benchmark classes; detectors such as low-level-calls and timestamp are not mapped although they fire mostly on unchecked-call, reentrancy and time-manipulation code.",
    proposed_improvement: "keep slither-class-map/c1 frozen; measure it on more eval vulnerable versions of the mapped classes (E-C2 needed 5, had 1).",
    expected_benefit: "Slither leads attributed to the right class, feeding Foundry the right template.",
    possible_regressions: "a mapped detector that fires on fixed versions or on other classes (low-level-calls fires on 35% of other classes' versions).",
    tests_required: ["the derivation rule on dev only", "added false positives on fixed versions counted"],
    evaluation_dataset: "at least 5 eval vulnerable versions in the mapped classes (blocked: data).",
    acceptance_criteria: "E-C2's preregistered rule.",
    sentinel_review: "sample size, duplicates, false positives on fixed versions.",
  });
  const wc = weirdnessContribution(memory);
  if (wc.questions) out.push({ id: "P4-WEIRDNESS-ROUTING", from_weaknesses: weaknesses.filter((x) => x.engine === "weirdness").map((x) => x.id), linked_experiment: null, state: "proposed",
    observed_weakness: `Weirdness asked ${wc.questions} questions; ${wc.alone} (${wc.alone_pct}%) at locations where no other engine raised a claim and nothing was reproduced (earlier measurement: about 80% noise).`,
    demonstrated_by: { memory_records: wc.records_alone.slice(0, 60), cells: [], count: wc.alone },
    affected_component: "Weirdness (questions) and the Brain's engine selection",
    suspected_cause: "Weirdness rules flag unusual code shapes, most of which are harmless; the Brain treats them as questions but has no measured use for them.",
    proposed_improvement: "no change to Weirdness itself (the evidence does not justify one): the Brain uses a Weirdness question only to raise the priority of a location another engine already raised, and records whether that priority helped (a measurement, not a rule change).",
    expected_benefit: "less noise in plans; a measured answer to whether Weirdness adds anything.",
    possible_regressions: "a real bug only Weirdness noticed is deprioritised (none observed: questions on reproduced locations = " + wc.on_reproduced + ").",
    tests_required: ["the contribution measurement is deterministic", "plans never cite a lone Weirdness question as a hypothesis"],
    evaluation_dataset: "the memory over several cycles; reproduced locations with and without a Weirdness question.",
    acceptance_criteria: "report only; any rule change needs its own preregistration.",
    sentinel_review: "the parser family (Weirdness, Structural, APEX) never confirms itself.",
  });
  const m1 = g("E-M1");
  out.push({ id: "P4-MEMORY-RETRIEVAL", from_weaknesses: [], linked_experiment: "E-M1", state: m1 && m1.result !== "not_run" ? "candidate built, graded" : "proposed",
    observed_weakness: "Before Stage 4 the Brain kept no connected memory: each cycle's units were rewritten, with no stable identity, history or retrieval by what code does.",
    demonstrated_by: { memory_records: [], cells: [], count: input.cases.length },
    affected_component: "Brain: memory and retrieval",
    suspected_cause: "records were per-run reports, not a ledger.",
    proposed_improvement: "the append-only memory ledger with stable ids and behaviour-feature retrieval (scripts/brain-cycle/stage4/memory.ts).",
    expected_benefit: "a new target's past look-alikes (by calls, value flow, guards, randomness and time sources) inform which hypotheses to test first.",
    possible_regressions: "retrieval that matches on code shape alone favours the most common class (unchecked-call is 35% of the pool).",
    tests_required: ["ledger append-only, versioned, tamper-evident", "status rules", "retrieval excludes the query and near-duplicates"],
    evaluation_dataset: "the Library's vulnerable versions, leave-one-out, eval half for the decision, near-duplicates excluded.",
    acceptance_criteria: "preregistered E-M1: precision@3 at least random + 0.15 and no worse than words - 0.05 on eval.",
    sentinel_review: "per-class results (a pass carried by one class is flagged), the random and words nulls, contamination.",
  });
  return out;
}

export function learningLoop(input: { memory: readonly MemoryRecord[]; brain: BrainIn; grades: readonly Grade4[]; cases: readonly Case[] }) {
  return { version: LEARNING_VERSION, outcomes_by_engine: outcomesByEngine(input.memory), weirdness: (({ records_alone: _r, ...x }) => x)(weirdnessContribution(input.memory)),
    recurring: recurringWeaknesses(input.brain.weaknesses, input.memory), proposals: proposalsFrom({ weaknesses: input.brain.weaknesses, memory: input.memory, grades: input.grades, cases: input.cases }),
    cannot: "The learning loop writes proposals only. It cannot register an experiment, change an engine, approve or promote anything." };
}
