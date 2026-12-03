import { h } from "./dom.js";
import { relativeTime } from "./format.js";
import type { Ctx } from "./ctx.js";

/**
 * The autopilot strip on Mission Control: the owner's switch, today's runs against the daily cap, the next targets in research-score
 * order (with what the score is made of) and the latest policy verdicts, naming the rule that refused one. The switch posts to
 * /v1/autopilot/control; the database logs every change. Nothing here submits anything: reports stay the owner's.
 */
export interface AutopilotQueueItem { programme_id: string; project: string; repository: string; score: number; components: Record<string, number>; explanation: string[]; analysed_before: boolean; active_run: boolean }
export interface AutopilotVerdict { id: string; repository: string; project_name: string; commit_sha: string | null; verdict: "pass" | "fail"; failed: string[]; research_score: number; evaluated_at: string; run_id: string | null; run_status: string | null }
export interface Autopilot {
  installed: boolean; policy_version: string;
  control?: { enabled: boolean; daily_cap: number; started_last_24h: number; changed_by?: string; changed_at?: string; note?: string | null };
  queue?: AutopilotQueueItem[]; verdicts?: AutopilotVerdict[];
}

export const RULE_TEXT: Record<string, string> = {
  autopilot_enabled: "autopilot off", daily_cap: "daily cap reached", official_programme: "not an official, active programme",
  eligible_smart_contract_scope: "scope not eligible", repository_from_official_source: "repository not verified from an official source",
  not_reserved: "reserved for evaluation", exact_commit_pinned: "commit could not be pinned", not_already_analysed: "this commit was already analysed", deployable_contract_source: "no deployable contract source (audit reports, tests or scripts only)",
  passive_stages_only: "would need active stages",
};
export const ruleText = (r: string) => RULE_TEXT[r] ?? r.replace(/_/g, " ");

export function isAutopilot(a: unknown): a is Autopilot {
  return !!a && typeof a === "object" && typeof (a as Autopilot).installed === "boolean";
}

export function autopilotStrip(a: Autopilot, onToggle: (enabled: boolean) => void, now = Date.now()): HTMLElement {
  if (!a.installed || !a.control) return h("section", { class: "ap ap-off" }, h("span", { class: "ap-tag" }, "AUTOPILOT"), h("span", { class: "muted small" }, " not installed on this server yet"));
  const c = a.control; const queue = a.queue ?? []; const verdicts = a.verdicts ?? [];
  const full = c.started_last_24h >= c.daily_cap;
  const state = !c.enabled ? "OFF" : full ? "CAP REACHED" : "ON";
  const next = queue.find((q) => !q.active_run);
  const btn = h("button", { class: `btn ap-switch ${c.enabled ? "on" : ""}`, type: "button", "aria-pressed": String(c.enabled),
    onclick: () => { (btn as HTMLButtonElement).disabled = true; onToggle(!c.enabled); } }, c.enabled ? "Turn off" : "Turn on");
  const meter = h("span", { class: "ap-meter", title: `${c.started_last_24h} of ${c.daily_cap} runs in the last 24 hours` },
    ...Array.from({ length: Math.min(c.daily_cap, 50) }, (_, i) => h("i", { class: i < c.started_last_24h ? "used" : "" })));
  const details = h("details", { class: "ap-more" }, h("summary", {}, "Queue and recent checks"),
    h("ol", { class: "ap-queue" }, ...queue.slice(0, 8).map((q) => h("li", { title: q.explanation.join("\n") },
      h("b", {}, q.score.toFixed(1)), ` ${q.project} · `, h("code", {}, q.repository),
      q.active_run ? h("span", { class: "ap-chip" }, "running") : q.analysed_before ? h("span", { class: "ap-chip dim" }, "seen before") : h("span", { class: "ap-chip new" }, "new")))),
    queue.length === 0 ? h("p", { class: "muted small" }, "Nothing eligible: a bounty needs an official programme and a repository verified from its official page.") : null,
    h("ul", { class: "ap-verdicts" }, ...verdicts.slice(0, 10).map((v) => h("li", { class: v.verdict },
      h("span", { class: "ap-v" }, v.verdict === "pass" ? "✓" : "✕"), ` ${v.project_name} · `, h("code", {}, v.repository), " ",
      v.verdict === "pass" ? (v.run_id ? h("a", { href: `#/mission/run/${v.run_id}` }, v.run_status ?? "run") : "approved") : h("span", { class: "muted" }, v.failed.map(ruleText).join(", ")),
      h("span", { class: "muted small" }, ` · ${relativeTime(v.evaluated_at, new Date(now))}`)))));
  return h("section", { class: `ap ap-${state === "ON" ? "on" : state === "OFF" ? "off" : "cap"}` },
    h("div", { class: "ap-row" },
      h("span", { class: "ap-tag" }, "AUTOPILOT"), h("span", { class: "ap-state" }, state), meter,
      h("span", { class: "small muted" }, ` ${c.started_last_24h}/${c.daily_cap} today`),
      c.enabled && next ? h("span", { class: "small ap-next" }, ` · next: ${next.project} (${next.score.toFixed(1)})`) : null,
      btn),
    h("p", { class: "muted small ap-why" }, "Checks each target automatically (official programme, verified repository, exact commit, passive analysis only) and investigates the most likely first. Reports are never submitted for you."),
    details);
}

export async function loadAutopilot(ctx: Ctx): Promise<Autopilot | null> {
  try { const a = await ctx.api.get<unknown>("/v1/autopilot"); return isAutopilot(a) ? a : null; } catch { return null; }
}

export async function toggleAutopilot(ctx: Ctx, enabled: boolean): Promise<void> {
  await ctx.api.post("/v1/autopilot/control", { enabled, note: enabled ? "turned on from Mission Control" : "turned off from Mission Control" });
}
