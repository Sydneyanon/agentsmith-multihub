/**
 * The Brain's state-dependent hypotheses (rule H2), read from the schema 2 state conditions of a target together with its schema 1
 * model. Rule H1 (hypothesize.ts) is not changed by this file.
 *
 * H2 asks: a function anyone can call writes a state variable that a NON-CALLER condition of another function reads (a pause flag,
 * a deadline, an initialisation flag, a per-account or other state condition). Can calling the first change whether the second can
 * run, for the caller or for someone else? Both directions are asked: unlocking (a stop that anyone can lift, a one-time step that
 * anyone can make repeatable) and locking (a pause, a block or a deadline that anyone can impose).
 *
 * The scope rules below were fixed before any measurement. A change to them is a new rule version.
 */
import type { SharedProtocolModel } from "../analysis/solidity/shared-model.js";
import { STATE_CONDITIONS_BUILDER_2, type ConditionKind, type StateCondition, type StateConditionsDoc, type StateWrite } from "../analysis/solidity/state-conditions.js";
import type { BrainHypothesis } from "./hypothesize.js";

export const STATE_RULES_VERSION = "brain-hypotheses-state/1";
/**
 * Version 2 (lessons L1, L2; fixed on synthetic fixtures, never tuned on a measured repository). Reads builder state-conditions/2
 * only. Differences from version 1, and nothing else:
 *   - a writer whose caller check is UNKNOWN (its body runs under a gate through a call the model does not resolve) is not an
 *     open writer: no question, counted as missing information;
 *   - ledger and aggregate roles are looked up in the contract that declares the variable, not the inheriting one.
 */
export const STATE_RULES_VERSION_2 = "brain-hypotheses-state/2";
export const STATE_HYPOTHESIS_RULES = [{
  id: "H2-open-writer-changes-condition",
  question: "Can anyone change a state condition another function depends on, and so allow or stop it?",
  reads: ["schema 2 state_conditions.conditions", "schema 2 state_conditions.writes", "schema 1 state.variables[].roles"],
  asks_about: ["pause", "initialisation", "deadline", "per-account", "state"] as ConditionKind[],
  does_not_ask_about: {
    "reentrancy-lock": "a lock that every call sets and clears is how a lock works",
    payment: "a condition on the value sent is a condition on the call, not on state",
    input: "a condition on the arguments is not a condition on state",
    time: "only the chain moves time; no function writes it",
    accounting: "conditions on balances and totals are accounting questions, which H2 does not ask",
    unresolved: "the condition calls out, so what it depends on is not known: missing information, counted apart",
  } as Record<string, string>,
  measured_precision: "NOT MEASURED",
}] as const;

export interface StateHypothesis extends BrainHypothesis {
  condition: { kind: ConditionKind; text: string; at: StateCondition["at"]; ids: string[]; writer_conditions: Array<{ kind: ConditionKind; text: string }> };
}
export interface GeneratedStateHypotheses {
  version: string; hypotheses: StateHypothesis[];
  considered: { conditions: number; in_scope: number; missing_information: number; pairs: number };
  not_generated: string[];
}

const short = (fn: string) => fn.slice(fn.indexOf(".") + 1);
const contractOf = (fn: string) => fn.split(".")[0] ?? "";
const IMPACT: Record<string, string> = {
  pause: "If it locks: anyone may stop the function for everyone (denial of service). If it unlocks: anyone may lift a stop meant for emergencies.",
  initialisation: "If it unlocks: a one-time step may run again, and whatever it sets (often who is in charge) may be set by someone else.",
  deadline: "Anyone may move a time window: open it early, close it early, or keep it open.",
  "per-account": "Anyone may change whether another account can use the function.",
  state: "Whether the function can run would be decided by whoever calls first, not by the contract's intended process.",
};

/** Pure: the same two documents always give the same hypotheses, in the same order. */
export function generateStateHypotheses(model: SharedProtocolModel, x: StateConditionsDoc, modelSha256: string, options: { version?: 1 | 2 } = {}): GeneratedStateHypotheses {
  const v2 = options.version === 2; const VERSION = v2 ? STATE_RULES_VERSION_2 : STATE_RULES_VERSION;
  const rule = STATE_HYPOTHESIS_RULES[0]; const out: StateHypothesis[] = []; const not: string[] = [];
  const s = x.sections.state_conditions;
  const considered = { conditions: s.conditions.length, in_scope: 0, missing_information: 0, pairs: 0 };
  if (v2 && x.builder !== STATE_CONDITIONS_BUILDER_2) return { version: VERSION, hypotheses: [], considered, not_generated: [`${VERSION} reads builder ${STATE_CONDITIONS_BUILDER_2} only; these conditions were built by ${x.builder}: nothing is asked`] };
  if (x.extends.sha256 !== modelSha256) return { version: VERSION, hypotheses: [], considered, not_generated: ["the state conditions extend another schema 1 model than the one read: nothing is asked"] };
  const roleOf = new Map<string, string[]>();
  if (model.sections.state.status === "computed") for (const v of model.sections.state.variables) roleOf.set(`${v.component}.${v.variable}`, v.roles);
  const accounting = (component: string, v: string) => (roleOf.get(`${component}.${v}`) ?? []).some((r) => /^(ledger|aggregate)\b/.test(r));
  const condsOf = (fn: string) => s.conditions.filter((c) => c.function === fn);
  // (guarded function, writer, variable) -> the conditions of the guarded function that read the variable
  const pairs = new Map<string, { g: string; w: StateWrite; v: string; conds: StateCondition[] }>();
  for (const c of s.conditions) {
    if (!c.entry_point) continue;
    if (c.kind.value === "unresolved") { considered.missing_information++; not.push(`${c.function}: condition \`${c.text.value.slice(0, 80)}\` calls out; what it depends on is not known (missing information)`); continue; }
    if (!(rule.asks_about as readonly string[]).includes(c.kind.value)) continue;
    considered.in_scope++;
    for (const v of c.reads.value) {
      if (v.startsWith("<")) { not.push(`${c.function}: ${v} is a stand-in for storage a modifier keeps; its writers are not modelled`); continue; }
      if (accounting(v2 ? c.reads_declared_in?.value[v] ?? c.component : c.component, v)) continue;
      for (const w of s.writes.filter((x) => x.component === c.component && x.variable === v)) {
        if (v2 && w.entry_point && w.function !== c.function && w.caller_guarded.value === null) {
          const note = `${c.function} <- ${w.function}: the write to ${v} runs under a gate through a call the model does not resolve (${w.caller_guarded.rule}); whether anyone can make it is not known (missing information)`;
          if (!not.includes(note)) { not.push(note); considered.missing_information++; }
          continue;
        }
        if (w.function === c.function || !w.entry_point || w.caller_guarded.value) continue;
        if (c.keyed_by_caller.value && w.keyed_by_caller.value) { not.push(`${c.function} <- ${w.function}: both touch only the caller's own entry of ${v} (the caller changing its own standing is the normal use)`); continue; }
        const k = `${c.function}\u0000${w.function}\u0000${v}`;
        const p = pairs.get(k) ?? pairs.set(k, { g: c.function, w, v, conds: [] }).get(k)!;
        if (!p.conds.includes(c)) p.conds.push(c);
      }
    }
  }
  for (const p of [...pairs.values()].sort((a, b) => `${a.g}\u0000${a.w.function}\u0000${a.v}`.localeCompare(`${b.g}\u0000${b.w.function}\u0000${b.v}`))) {
    considered.pairs++;
    const c = p.conds[0]!; const kind = c.kind.value; const G = short(p.g), W = short(p.w.function);
    const wConds = condsOf(p.w.function).map((x) => ({ kind: x.kind.value, text: x.text.value }));
    out.push({
      id: `H2-open-writer-changes-condition:${p.g}<-${p.w.function}:${p.v}`, rule: rule.id, status: "untested",
      claim: `Any account may be able to change whether ${p.g} can run, by calling ${p.w.function}, which writes ${p.v}, read by its ${kind} condition \`${c.text.value.slice(0, 120)}\`.`,
      target: { contract: contractOf(p.g), function: p.g, unlocked_by: p.w.function, variable: `${c.component}.${p.v}` },
      mechanism: [
        `${W} can be called by an account no caller check stops, and writes ${p.v} (\`${p.w.text.value.slice(0, 100)}\`).`,
        `${G} runs only if \`${c.text.value.slice(0, 120)}\` holds, and that condition reads ${p.v}.`,
        `So an arbitrary account's call to ${W} may decide whether ${G} can run, for itself or for others.`],
      preconditions: [
        `The value ${W} writes changes the outcome of the condition. The model records that ${W} writes ${p.v}, not which value it leaves.`,
        wConds.length ? `${W}'s own conditions do not stop an arbitrary caller: ${wConds.map((x) => `\`${x.text.slice(0, 60)}\` (${x.kind})`).join("; ")}.` : `${W} has no condition of its own that the model found.`,
        `No earlier check in ${G} fails first for the account testing it.`],
      expected_impact: `${IMPACT[kind] ?? IMPACT["state"]} NOT ASSESSED in value: the model does not say what ${G} is worth.`,
      supporting_evidence: [
        { fact: `${p.g} checks \`${c.text.value.slice(0, 120)}\` (kind ${kind}, rule ${c.kind.rule}${c.kind.assumed ? `; assumed: ${c.kind.assumed}` : ""})`, at: c.at },
        { fact: `${p.w.function} writes ${p.v}; no caller check found (${p.w.caller_guarded.rule})`, at: p.w.at }],
      alternative_explanations: [
        `By design: ${W} is meant to be callable by anyone (a permissionless start, finalise, poke or keeper step).`,
        `${W} only ever writes a value that leaves the condition as it was.`,
        wConds.length ? `${W}'s own conditions (${wConds.map((x) => x.kind).join(", ")}) already restrict when it can be called, to a moment when changing ${p.v} is intended.` : `${W} is restricted in a way this model does not see (a caller check through a call it does not resolve).`],
      disproved_by: [
        `After an unprivileged account calls ${W}, whether ${G} succeeds is unchanged, for that account and for another.`,
        `${W} reverts for an unprivileged account on the deployed state.`],
      proposed_experiment: { kind: "state_sequence_execution", steps: [
        `Deploy ${contractOf(p.g)} with a separate deployer.`,
        `Control: call ${G} as an unprivileged account, and separately as a second unprivileged account; record whether each succeeds.`,
        `On the same starting state, the first account calls ${W}; then ${G} is called again by each account.`,
        "Supported if success of either account's call to the guarded function differs before and after. Not supported if the first call reverts or nothing changes."],
        runnable_here: false, why_not: "Runs only in a local disposable environment (a measurement, not an approved oracle); nothing executes in production." },
      expected_cost: "NOT ESTIMATED: no execution of this kind has been timed on this target.", expected_value: "Settles whether the sequence changes the function's availability on this code. NOT ESTIMATED in any unit.",
      confidence: { value: "NOT CALIBRATED", justification: "Rule H2 has never been scored against known answers. Its preconditions are not checked by the model, and a supported result shows a change of availability, not that the change is unintended." },
      prediction: { statement: `After an unprivileged account calls ${W}, whether ${G} succeeds changes for that account or for another unprivileged account.`, probability: null, basis: `${VERSION} ${rule.id}; no calibrated predictor exists` },
      engine_leads_on_these_functions: "NOT CHECKED",
      condition: { kind, text: c.text.value, at: c.at, ids: p.conds.map((x) => x.id), writer_conditions: wConds },
    });
  }
  return { version: VERSION, hypotheses: out, considered, not_generated: not };
}
