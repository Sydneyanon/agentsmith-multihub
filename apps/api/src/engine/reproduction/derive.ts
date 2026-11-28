import type { TemplateDef } from "./registry.js";

/**
 * The PREREGISTERED outcome derivation (C4 stage 4): forge results of the generated `test_<obs>_yes/_no` pairs, from TWO identical
 * runs, to one outcome. supports / weakens / inconclusive only. Applied BEFORE an evaluation row is written (proposal 6.3): a
 * `supports` additionally needs verified tools (lock checksums); anything else is `inconclusive` with the failed condition's code.
 */
export type ForgeResult = { test: string; passed: boolean; reason: string | null };
export type Observations = Record<string, boolean | null>;
export type Derived = { outcome: "supports" | "weakens" | "inconclusive" | "measurement"; code: string; effectTier: string | null; observations: Observations;
  /** measurement-only templates: whether the oracle fired */ fired?: boolean | null };

/** obs = true when only `_yes` passed, false when only `_no` passed, null when the pair is broken (both or neither passed) */
export function observe(results: readonly ForgeResult[], names: readonly string[]): Observations {
  const passed = (n: string) => results.find((r) => r.test.endsWith(`::${n}()`))?.passed;
  return Object.fromEntries(names.map((o) => { const y = passed(`test_${o}_yes`); const n = passed(`test_${o}_no`); return [o, y === true && n === false ? true : y === false && n === true ? false : null]; }));
}

export function derive(t: TemplateDef, run1: readonly ForgeResult[], run2: readonly ForgeResult[], names: readonly string[], ctx: { toolsVerified: boolean }): Derived {
  const o = observe(run1, names); const o2 = observe(run2, names);
  const inc = (code: string, tier: string | null = null): Derived => ({ outcome: t.useAs === "measurement" ? "measurement" : "inconclusive", code, effectTier: tier, observations: o, ...(t.useAs === "measurement" ? { fired: null } : {}) });
  if (JSON.stringify(o) !== JSON.stringify(o2)) return inc("non_deterministic");
  if (o["deployed"] !== true) return inc("harness_failed");
  if (names.some((n) => o[n] === null)) return inc("harness_failed");
  const gate = (d: Derived): Derived => (d.outcome === "supports" && !ctx.toolsVerified ? { ...d, outcome: "inconclusive", code: "tool_unverified" } : d);
  const w = (code: string, tier: string | null = null): Derived => ({ outcome: "weakens", code, effectTier: tier, observations: o });
  const s = (tier: string): Derived => gate({ outcome: "supports", code: "oracle_fired", effectTier: tier, observations: o });
  if (t.id === "T-AC-ROLE@1") {
    if (o["noopPriv"]) return inc("oracle_fires_in_control");
    if (!o["mech"]) return o["cprivAnchor"] ? w("mechanism_rejected_by_contract", "control") : inc("attack_not_executed");
    if (!o["cprivProbe"]) return o["state"] ? s("state_change") : w("consequence_not_demonstrated", "state_change");
    if (o["priv"]) return s("control");
    return w("consequence_not_demonstrated", "control");
  }
  if (t.id === "T-UC-SEND@1") {
    if (!o["credit"]) return inc("attack_not_executed");
    if (o["noopGain"]) return inc("oracle_fires_in_control");
    if (o["rejReverted"]) return w("mechanism_rejected_by_contract", "loss");
    if (o["silent"] && o["lost"]) return s("loss");
    return w("consequence_not_demonstrated", "loss");
  }
  if (t.id === "T-OVF-WRAP@1") {
    if (!o["firstOk"]) return inc("harness_failed");
    if (o["honestDecrease"]) return inc("oracle_fires_in_control");
    if (!o["mech"]) return { outcome: "measurement", code: "attack_not_executed", effectTier: "measurement", observations: o, fired: null };
    return { outcome: "measurement", code: o["attackDecrease"] ? "oracle_fired" : "oracle_not_fired", effectTier: "measurement", observations: o, fired: !!o["attackDecrease"] };
  }
  return inc("no_derivation");
}

/** the measurement of an APEX shadow lead from a T-AC-ROLE run (never evidence): did the attacker profit, and was the path rejected? */
export function apexProfitMeasurement(o: Observations): { oracle: "O-PROFIT-NET@1"; fired: boolean | null; code: string } {
  if (o["deployed"] !== true || o["mech"] === null || o["profit"] === null) return { oracle: "O-PROFIT-NET@1", fired: null, code: "harness_failed" };
  if (!o["mech"]) return { oracle: "O-PROFIT-NET@1", fired: false, code: "attack_rejected" };
  if (o["profit"]) return { oracle: "O-PROFIT-NET@1", fired: true, code: "oracle_fired" };
  return { oracle: "O-PROFIT-NET@1", fired: false, code: o["cprivProbe"] && !o["priv"] ? "mechanism_rejected_by_contract (the attacker's probes revert; the deployer's succeed)" : "consequence_not_demonstrated" };
}
