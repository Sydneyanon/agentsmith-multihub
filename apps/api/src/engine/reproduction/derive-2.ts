import { derive, observe, type Derived, type ForgeResult } from "./derive.js";
import type { TemplateDef, TemplateDef2 } from "./registry-2.js";

/**
 * CANDIDATE outcome derivation 2 (B10). T-RE-CALLBACK@1 is derived here; every frozen template goes to the FROZEN `derive` (derive.ts,
 * not edited). The gates are the frozen ones, in the same order: two runs that differ are non_deterministic, a broken pair or a missing
 * deployment is harness_failed, and a `supports` needs verified tools (else inconclusive tool_unverified). supports / weakens /
 * inconclusive only: an oracle that does not fire is at most `weakens`.
 */
export function derive2(t: TemplateDef | TemplateDef2, run1: readonly ForgeResult[], run2: readonly ForgeResult[], names: readonly string[], ctx: { toolsVerified: boolean }): Derived {
  if (t.id !== "T-RE-CALLBACK@1") return derive(t as TemplateDef, run1, run2, names, ctx);
  const o = observe(run1, names); const o2 = observe(run2, names);
  const inc = (code: string): Derived => ({ outcome: "inconclusive", code, effectTier: null, observations: o });
  if (JSON.stringify(o) !== JSON.stringify(o2)) return inc("non_deterministic");
  if (o["deployed"] !== true) return inc("harness_failed");
  if (names.some((n) => o[n] === null)) return inc("harness_failed");
  const w = (code: string, tier: string): Derived => ({ outcome: "weakens", code, effectTier: tier, observations: o });
  const s = (tier: string): Derived => (ctx.toolsVerified ? { outcome: "supports", code: "oracle_fired", effectTier: tier, observations: o } : { outcome: "inconclusive", code: "tool_unverified", effectTier: tier, observations: o });
  if (!o["honestPaid"]) return inc("attack_not_executed");
  if (o["noopGain"]) return inc("oracle_fires_in_control");
  if (!o["mech"]) return w("mechanism_rejected_by_contract", "loss");
  if (!o["reentered"]) return o["innerReverted"] ? w("mechanism_rejected_by_contract", "loss") : w("consequence_not_demonstrated", "loss");
  if (o["extra"]) return s(o["profit"] ? "loss" : "state_change");
  return w("consequence_not_demonstrated", "loss");
}
