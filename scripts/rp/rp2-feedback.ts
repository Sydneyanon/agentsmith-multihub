/**
 * RP-2 change 4 (eval/brief/RP-2/prereg.md, "One machine-feedback retry"). DRAFT, awaiting Grok review.
 *
 * The retry feedback is ONE of the closed templates F1–F5 (copied verbatim from the prereg) with `<check name>` replaced by a name
 * taken from the Sentinel's fixed list (sentinel-rp2 SENTINEL_CHECK_NAMES). The renderer reads only `outcome` and each check's
 * `check` and `result` fields; it never reads `reason`, `detail`, runs, paths or labels, and the name it prints is the list's own
 * constant (looked up by equality), never the input string. Anything unexpected (no single failing check, a name not on the list or
 * with no template, an outcome/template mismatch) gives no feedback: the caller records "no retry (feedback unavailable)".
 *
 * Retry gate (prereg): only an attempt-1 outcome of DIFFERENTIAL REPRODUCTION (→ F2 via "fails at assertion") or VULNERABLE-ONLY
 * (→ F1 via "fixed builds"). F3–F5 belong to NOT PROVEN outcomes, which the prereg does not retry; `renderTemplate` renders them, but
 * `retryFeedback` never returns them (open question for Grok).
 */
import { SENTINEL_CHECK_NAMES, type CheckName } from "./sentinel-rp2.js";

export const TEMPLATES = {
  F1: "fixed twin does not build (check: <check name>)",
  F2: "fixed twin reverts or mismatches expectRevert; no assertion of impact failed (check: <check name>)",
  F3: "the proof test also passes on the fixed twin (check: <check name>)",
  F4: "a listed test other than the proof test fails on the fixed twin (check: <check name>)",
  F5: "the vulnerable twin did not pass the proof test (check: <check name>)",
} as const;
export type TemplateId = keyof typeof TEMPLATES;
/** which failing check selects which template (sentinel-rp1 `decide`) */
export const CHECK_TEMPLATE: Partial<Record<CheckName, TemplateId>> = { "fixed builds": "F1", "fails at assertion": "F2", "proof fails on fixed": "F3", "others pass on fixed": "F4", "vulnerable passes": "F5" };
export const RETRY_OUTCOMES: Readonly<Record<string, TemplateId>> = { "VULNERABLE-ONLY": "F1", "DIFFERENTIAL REPRODUCTION": "F2" };

/** the template for a check name on the list, with that list constant inserted; null otherwise */
export function renderTemplate(check: string): { template: TemplateId; check: CheckName; text: string } | null {
  const name = SENTINEL_CHECK_NAMES.find((n) => n === check); if (!name) return null;
  const id = CHECK_TEMPLATE[name]; if (!id) return null;
  return { template: id, check: name, text: TEMPLATES[id].replace("<check name>", name) };
}

/** the feedback for attempt 2 from attempt 1's sentinel.json, or null (no retry) */
export function retryFeedback(sentinel: { outcome: unknown; checks: ReadonlyArray<{ check: unknown; result: unknown }> }): { template: TemplateId; check: CheckName; text: string } | null {
  const want = typeof sentinel.outcome === "string" ? RETRY_OUTCOMES[sentinel.outcome] : undefined; if (!want) return null;
  const failing = sentinel.checks.filter((c) => c.result === "fail"); if (failing.length !== 1) return null;
  const r = typeof failing[0]!.check === "string" ? renderTemplate(failing[0]!.check) : null;
  return r && r.template === want ? r : null;
}
