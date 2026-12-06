import type { Derived, ForgeResult } from "./derive.js";
import { derive2 } from "./derive-2.js";
import { RE_TEMPLATE_ID_1, RE_TEMPLATE_ID_3, TEMPLATES_2, type TemplateDef, type TemplateDef2 } from "./registry-3.js";

/**
 * CANDIDATE outcome derivation 3 (B10, constructor arguments). T-RE-CALLBACK@2 derives EXACTLY as T-RE-CALLBACK@1: the same observations,
 * gates, oracle (O-REENTER@1) and outcome table, by calling registry 2's `derive2` (derive-2.ts, not edited) with the @1 template. Every
 * other template goes to `derive2` unchanged (and from there the frozen ones to the frozen `derive`).
 */
export function derive3(t: TemplateDef | TemplateDef2, run1: readonly ForgeResult[], run2: readonly ForgeResult[], names: readonly string[], ctx: { toolsVerified: boolean }): Derived {
  return derive2(t.id === RE_TEMPLATE_ID_3 ? TEMPLATES_2[RE_TEMPLATE_ID_1]! : t, run1, run2, names, ctx);
}
