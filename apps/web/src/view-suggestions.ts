import { clear, h } from "./dom.js";
import { chip, empty, errorState, panel } from "./components.js";
import { liveLoader } from "./live.js";
import type { Ctx } from "./ctx.js";
import { link } from "./router.js";
import { relativeTime } from "./format.js";

/**
 * The Scout panel (migration 0053; Grok #3, #5, #6): what Grok's X scout found. Owner only: Approve hands a suggestion to the normal
 * intake (as if collected; nothing is fetched); Reject keeps it, with an optional one-line reason the scout reads on its next run.
 * A decision is final. Nothing is hunted without approval; autopilot and research mode are not touched. Every text and link here is
 * the scout's, untrusted: shown as text, and links are only ever opened by the owner's own browser.
 * Since 0055 (X bounty feed) Grok's entries skip the approve step: they arrive 'listed' (already on the ranked list) and the owner
 * can only Dismiss them (on the list itself). Older 'suggested' rows keep Approve and Reject. An entry with no official link shows
 * that link as plain text, never as a link. Hunting is a separate tick on the list ("Hunt this").
 */
export type Suggestion = { id: string; title: string; url: string | null; source_url: string; platform: string; max_reward_text: string; scope_summary: string; code_url: string | null;
  deadline: string | null; kind: string; needed_capability: string; created_at: string; status: "suggested" | "approved" | "rejected" | "listed" | "dismissed"; decided_at: string | null; decision_note: string | null;
  program_id: string | null; next: "none" | "in the intake" | "research started"; coverage: { covered: boolean; engines: string[]; reason: string };
  // 0055 (absent on older rows)
  trust_level?: string | null; trust_score?: number | null; unverified_link?: string | null; bond_required?: boolean; bond_text?: string | null; payout_model?: string | null };
export type Gap = { capability: string; reason: string; count: number; reward_usd_max: number | null; reward_usd_total: number; reward_unknown: number; proposal_due: boolean; due_reason: string | null };
export type ScoutRun = { id: string; started_at: string; finished_at: string | null; status: "succeeded" | "failed"; error: string | null; posts_seen: number; candidates: number; kept: number;
  dropped: Array<{ url: string; reason: string }>; next_run_at: string | null; recorded_at: string };
export type ScoutData = { runs: ScoutRun[]; items: Suggestion[]; gaps: Gap[]; rules: { per_day: number; gap_count: number; gap_reward_usd: number } };

const ext = (href: string, text: string) => /^https?:\/\//i.test(href) ? h("a", { class: "link", href, target: "_blank", rel: "noopener noreferrer nofollow" }, text) : h("span", {}, text);
const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
const clock = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });

/** "Last run Sat 7:02 AM, looked at 84 posts, kept 3, dropped 81. Next run Sun 7:00 AM." */
export function scoutStatus(runs: ScoutRun[]): string {
  const r = runs[0];
  if (!r) return "The scout hasn't run yet.";
  if (r.status === "failed") return `Last run failed (${clock(r.started_at)}): ${r.error ?? "no reason given"}.`;
  const dropped = Math.max(0, r.posts_seen - r.kept);
  return `Last run ${clock(r.finished_at ?? r.started_at)}, looked at ${r.posts_seen} posts, kept ${r.kept}, dropped ${dropped}.${r.next_run_at ? ` Next run ${clock(r.next_run_at)}.` : ""}`;
}

export function suggestionCard(s: Suggestion, decide: ((decision: "approve" | "reject", note: string) => void) | null): HTMLElement {
  const reason = h("input", { type: "text", class: "input sg-reason", maxlength: 300, placeholder: "Why not? (optional, one line; the scout reads it)", "aria-label": `Reason for rejecting ${s.title}` }) as HTMLInputElement;
  const rejectBox = h("div", { class: "sg-reject", hidden: true }, reason, " ", h("button", { class: "btn", type: "button", onclick: () => decide?.("reject", reason.value.trim()) }, "Reject"));
  return h("article", { class: "panel sg-card", "data-id": s.id, "data-status": s.status },
    h("h3", {}, s.title),
    h("p", { class: "sg-facts" }, h("strong", {}, s.max_reward_text || "Reward not stated"), ` · ${s.platform} · ${s.kind === "contract" ? "smart contracts" : s.kind}`, s.deadline ? ` · ends ${s.deadline}` : ""),
    h("p", { class: "small" }, `Needs: ${s.needed_capability.replace(/-/g, " ")} `, s.coverage.covered ? chip("an engine covers it", "green") : chip("no engine yet", "amber")),
    s.scope_summary ? h("p", { class: "small" }, s.scope_summary) : null,
    s.bond_required ? h("p", { class: "bb-bond small" }, h("strong", {}, `Requires a bond: ${s.bond_text ?? "amount not stated"}`), " (your decision)") : null,
    h("p", { class: "small" }, s.url ? ext(s.url, "Official page") : h("span", { class: "muted" }, s.unverified_link ? `Unverified link (not clickable): ${s.unverified_link}` : "No official page: unverified"), " · ", ext(s.source_url, "Source post"), s.code_url ? " · " : null, s.code_url ? ext(s.code_url, "Code") : null, h("span", { class: "muted" }, ` · found ${relativeTime(s.created_at)}`)),
    s.status === "suggested" && decide ? h("div", { class: "toolbar sg-actions" },
      h("button", { class: "btn btn-primary", type: "button", onclick: () => decide("approve", "") }, "Approve"),
      h("button", { class: "btn btn-quiet", type: "button", onclick: () => { rejectBox.hidden = !rejectBox.hidden; if (!rejectBox.hidden) reason.focus(); } }, "Reject…"), rejectBox)
      : s.status === "listed" ? h("p", { class: "small" }, chip("On the list", "green"), s.trust_score != null ? ` Trust ${s.trust_score}. ` : " ", s.program_id ? h("a", { class: "link", href: link("bounties", s.program_id) }, "Open it") : null)
      : s.status === "dismissed" ? h("p", { class: "small" }, chip("Dismissed", "grey"), s.decision_note ? ` ${s.decision_note}` : "")
      : s.status === "approved" ? h("p", { class: "small" }, chip("Approved", "green"), ` ${s.next === "research started" ? "Research started." : "Handed to the pipeline."} `, s.program_id ? h("a", { class: "link", href: link("bounties", s.program_id) }, "Open it") : null)
      : h("p", { class: "small" }, chip("Rejected", "grey"), s.decision_note ? ` ${s.decision_note}` : ""),
    h("details", { class: "sg-ids small muted" }, h("summary", {}, "Details"), h("p", {}, `id ${s.id}`), h("p", {}, s.coverage.reason)));
}

export function gapsView(gaps: Gap[], rules: ScoutData["rules"]): HTMLElement {
  return h("div", {},
    gaps.length ? h("ul", { class: "sg-gaps" }, ...gaps.map((g) => h("li", { "data-capability": g.capability },
      h("strong", {}, g.capability.replace(/-/g, " ")), `: ${g.count} ${g.count === 1 ? "bounty" : "bounties"}`, g.reward_usd_max !== null ? `, largest ${usd(g.reward_usd_max)}` : "", ". ",
      g.proposal_due ? chip("engine proposal due", "amber") : chip("not enough yet", "grey"))))
      : h("p", { class: "small muted" }, "No gaps: an engine covers every open suggestion."),
    h("p", { class: "small muted" }, `When ${rules.gap_count} bounties need the same missing skill, or one pays ${usd(rules.gap_reward_usd)} or more, the Brain proposes a new engine. A proposal only becomes active after fixed controls and Grok's held-out grade. No engine proposal has been written from these gaps yet. Engines for websites or APIs work offline only; live testing stays with you.`));
}

/** The whole panel (Bounties → Scout). `compact`: the strip on the By priority tab, shown only while something waits for you. */
export function scoutPanel(ctx: Ctx, compact = false): HTMLElement {
  const box = h("div", {}); const msg = h("div", { role: "status" });
  const wrap = panel("Scout", [h("p", { class: "small muted" }, "Grok looks for new bug bounties and contests on X. What it finds goes straight onto the list (By priority), marked with how far it can be trusted. Nothing is fetched, and nothing is hunted until you press Hunt this."), msg, box]);
  if (compact) { wrap.classList.add("sg-compact"); wrap.hidden = true; }
  const load: () => void = liveLoader(box, () => ctx.api.get<ScoutData>("/v1/bounties/scout"), (d) => {
    const waiting = d.items.filter((s) => s.status === "suggested");
    const decide = (s: Suggestion) => (decision: "approve" | "reject", note: string) => {
      ctx.api.post(`/v1/bounties/suggestions/${s.id}/${decision}`, note ? { note } : {}).then(() => { clear(msg); msg.append(h("p", { class: "small" }, decision === "approve" ? `Approved "${s.title}". It is in the pipeline now.` : `Rejected "${s.title}".`)); load(); },
        (e: unknown) => { clear(msg); msg.append(errorState(e)); });
    };
    if (compact) wrap.hidden = waiting.length === 0; // the strip on By priority appears only while something waits for you
    if (compact) return waiting.length ? h("div", {}, h("p", { class: "small" }, scoutStatus(d.runs)), ...waiting.slice(0, 3).map((s) => suggestionCard(s, decide(s))),
      waiting.length > 3 ? h("p", {}, h("a", { class: "link", href: link("bounties", "scout") }, `All ${waiting.length} waiting`)) : null) : h("div", {});
    const decided = d.items.filter((s) => s.status !== "suggested").sort((a, b) => (b.decided_at ?? b.created_at).localeCompare(a.decided_at ?? a.created_at)).slice(0, 20);
    const dropped = d.runs.flatMap((r) => r.dropped.map((x) => ({ ...x, at: r.started_at }))).slice(0, 200);
    return h("div", { class: "sg" },
      h("p", { class: "sg-status" }, scoutStatus(d.runs)),
      h("h2", {}, `Waiting for you${waiting.length ? ` (${waiting.length})` : ""}`),
      waiting.length ? h("div", { class: "sg-list" }, ...waiting.map((s) => suggestionCard(s, decide(s)))) : empty("Nothing is waiting", "The scout adds bug bounty and contest announcements here. Nothing is hunted until you approve one."),
      h("h2", {}, "Skills we don't have yet"), gapsView(d.gaps, d.rules),
      h("details", { class: "sg-decided" }, h("summary", {}, `Added or decided (last ${decided.length})`), decided.length ? h("div", { class: "sg-list" }, ...decided.map((s) => suggestionCard(s, null))) : h("p", { class: "small muted" }, "Nothing decided yet.")),
      h("details", { class: "sg-dropped" }, h("summary", {}, `Dropped by the scout (${dropped.length})`),
        dropped.length ? h("ul", { class: "small" }, ...dropped.map((x) => h("li", {}, x.reason, " · ", ext(x.url, "post")))) : h("p", { class: "small muted" }, "The scout has not dropped anything yet.")));
  });
  load();
  return wrap;
}
