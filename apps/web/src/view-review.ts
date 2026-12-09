import { blurb } from "./plain.js";
import { h } from "./dom.js";
import { ApiError } from "./api.js";
import { liveInto } from "./live.js";
import { relativeTime, shortHash } from "./format.js";
import type { Ctx } from "./ctx.js";
import { shortWho, type InvLead, type Tier } from "./view-investigation.js";
import { needsYou, type Need } from "./overview.js";
import { loadPipelineInputs } from "./pipeline.js";
import { isForge } from "./view-brain.js";

/**
 * Review: what is waiting for the owner. (1) Research proposals to approve and sign (0034; says so plainly when not activated).
 * (2) Findings: every investigation record, highest evidence tier first, on a ladder from lead to submission. The last two rungs
 * are the owner's (confirm, submit) and are never lit by the system: there is no human-review API yet, and nothing is submitted
 * automatically. (3) Older engine decisions: what the loop, Brain and Forge records ask of the owner (overview.ts needsYou), each with
 * its link. They left Today's "Needs you" (TSK, 9 Dec 2026) and are kept here so nothing disappears without a home. Read-only.
 */

export interface ReviewItem extends InvLead { snapshot: { id: string; repository: string; commit: string; run_id: string; sealed_at: string }; bounty: { id: string; project: string } | null }
export interface ReviewFindings { snapshots: number; by_tier: Record<Tier, number>; human_review: { available: boolean; note: string }; items: ReviewItem[] }
interface Proposal { id: string; repository: string; commit_sha: string | null; reasons: unknown[]; proposed_at: string; expires_at: string; state?: string; programme?: { project_name?: string } | null; project_name?: string }

export const LADDER = ["LEAD", "CHALLENGED", "REPRODUCED", "YOU CONFIRM", "YOU SUBMIT"] as const;
/** How far a finding has climbed: 0 lead · 1 challenged · 2 reproduced. Rungs 3 and 4 are human decisions and are never lit here. */
export function rung(i: Pick<InvLead, "tier" | "evals" | "reproduced">): number { return i.reproduced || i.tier === "reproduced" ? 2 : i.evals.length > 0 ? 1 : 0; }
export const TIER_LABEL: Record<Tier, [string, string]> = {
  reproduced: ["REPRODUCED", "green"], supported: ["SUPPORTED (independent)", "green"], inconclusive: ["INCONCLUSIVE", "amber"], hypothesis: ["LEAD ONLY", "grey"], weakened: ["WEAKENED", "red"],
};

export function findingCard(i: ReviewItem): HTMLElement {
  const r = rung(i); const [tl, tt] = TIER_LABEL[i.tier];
  const indep = i.evals.filter((e) => e.independence === "cross-family").length;
  return h("a", { class: `rv-card tier-${i.tier}`, href: `#/mission/run/${i.snapshot.run_id}` },
    h("div", { class: "rv-top" }, h("span", { class: "rv-fn" }, `${i.contract ?? "?"}.${i.function ?? "?"}`), h("span", { class: `rv-tier tone-${tt}` }, tl)),
    h("div", { class: "rv-meta" }, `${i.class ?? "unclassified"} · ${i.bounty?.project ?? i.snapshot.repository} @ ${shortHash(i.snapshot.commit, 8)}`),
    h("ol", { class: "rv-ladder" }, ...LADDER.map((s, k) => h("li", { class: k < r ? "done" : k === r ? (i.tier === "weakened" && k === 1 ? "fail" : "here") : k >= 3 ? "human" : "" }, s))),
    i.claim ? h("p", { class: "rv-claim" }, i.claim) : null,
    h("div", { class: "rv-spans" }, ...i.spans.slice(0, 4).map((s) => h("code", {}, `${s.path.split("/").pop()}:${s.a}${s.b !== s.a ? `-${s.b}` : ""}`))),
    i.evals.length ? h("ul", { class: "rv-evals" }, ...i.evals.map((e) => h("li", { class: `o-${e.out}` }, `${e.out === "supports" ? "✓" : e.out === "weakens" || e.out === "contradicts" ? "✕" : "?"} ${shortWho(e.who)} → ${e.out}`, h("small", {}, ` · ${e.independence.replace("-", " ")}`))))
      : h("p", { class: "muted small" }, "Not challenged yet."),
    h("p", { class: "rv-note" }, i.tier === "weakened" ? "A validator weakened this lead." : indep ? `${indep} independent check${indep === 1 ? "" : "s"} support this.` : i.evals.length ? "Only same-family checks so far: not independent evidence." : "", " Tap to see it in the code ▸"));
}

export function findingsBody(f: ReviewFindings): HTMLElement {
  const order: Tier[] = ["reproduced", "supported", "inconclusive", "hypothesis", "weakened"];
  return h("div", { class: "rv-findings" },
    h("div", { class: "rv-tiers" }, ...order.map((t) => h("div", { class: `tone-${TIER_LABEL[t][1]}` }, h("b", {}, String(f.by_tier[t] ?? 0)), h("span", {}, TIER_LABEL[t][0])))),
    h("p", { class: "callout" }, "“Reproduced” means a real exploit test supported the lead. It is not a confirmed bug: only you can confirm one, by recording your verdict on the lead from the Brain page. Severity and submission are always yours, and nothing is submitted automatically."),
    f.items.length ? h("div", { class: "rv-list" }, ...f.items.map(findingCard)) : h("p", { class: "muted" }, f.snapshots ? "No findings recorded." : "No investigation has run in this database yet, so there are no findings to review."));
}

function proposalsBody(list: Proposal[]): HTMLElement {
  if (!list.length) return h("p", { class: "muted" }, "Nothing is waiting for your approval.");
  return h("div", { class: "rv-list" }, ...list.map((p) => h("div", { class: "rv-card rv-prop" },
    h("div", { class: "rv-top" }, h("span", { class: "rv-fn" }, p.programme?.project_name ?? p.project_name ?? p.repository), h("span", { class: "rv-tier tone-violet" }, "AWAITING YOUR SIGNATURE")),
    h("div", { class: "rv-meta" }, `${p.repository} · ${p.commit_sha ? `commit ${shortHash(p.commit_sha, 12)}` : "you pin the commit"} · proposed ${relativeTime(p.proposed_at)} · expires ${relativeTime(p.expires_at)}`),
    h("ul", { class: "small" }, ...p.reasons.slice(0, 4).map((r) => h("li", {}, typeof r === "string" ? r : (r as { reason?: string; text?: string })?.reason ?? (r as { text?: string })?.text ?? JSON.stringify(r)))),
    h("p", { class: "muted small" }, "Approving names an exact commit; the worker accepts it only with your offline Ed25519 signature."))));
}

/** The older engine's decisions, each with the link it already had; says so when there are none. */
export function olderDecisions(list: Need[]): HTMLElement {
  if (!list.length) return h("p", { class: "muted" }, "The older engine asks nothing of you right now.");
  return h("ul", { class: "rv-decisions" }, ...list.map((n) => h("li", {}, h("a", { class: "td-card", href: n.href ?? "#/engine" },
    h("span", { class: "td-t" }, h("b", {}, n.text), h("small", {}, n.why)), h("span", { class: "td-chev", "aria-hidden": "true" }, "›")))));
}

export function renderReview(ctx: Ctx): HTMLElement {
  const props = h("div", {}); const finds = h("div", {});
  const notActive = () => h("p", { class: "callout callout-warn" }, "Approvals are not activated in production yet: migration 0034 (and 0035, signatures) needs your approval to apply. Until then nothing can be proposed or approved, and no research runs.");
  // both sections refresh live (15 s); "approvals not installed" is a state to show, not a failure
  liveInto(props, () => ctx.api.get<{ installed?: boolean; items?: Proposal[] }>("/v1/research/proposals?state=open").then((d) => (d.installed === false ? null : d.items ?? []),
    (e: unknown) => { const b = e instanceof ApiError ? (e.body as { error?: string } | undefined) : undefined; if (b?.error === "approvals_not_installed") return null; throw e; }),
  (items) => (items === null ? notActive() : proposalsBody(items)));
  liveInto(finds, () => ctx.api.get<ReviewFindings>("/v1/review/findings"), (f) => findingsBody(f));
  const decisions = h("div", {});
  liveInto(decisions, async () => {
    const [pipe, forge] = await Promise.all([loadPipelineInputs(ctx), ctx.api.get<unknown>("/v1/brain/forge").then((f) => (isForge(f) ? f : null), () => null)]);
    if (!pipe.loop && !pipe.brain) throw new Error("Neither the loop record nor the Brain record could be read.");
    // the server time shown is the Brain record's (else the loop record's), the records the decisions come from
    return { list: needsYou({ ...pipe, forge }), at: pipe.brain?.generated_at ?? pipe.loop?.generated_at ?? null };
  }, (d) => olderDecisions(d.list), { generatedAt: (d) => d.at });
  return h("div", { class: "view" }, h("div", { class: "view-head" }, h("h1", {}, "Review"), blurb("review")),
    h("p", { class: "callout" }, "This page belongs to the older built-in pipeline (the hub's own scanners). Hunts no longer start from here and nothing on it needs you (TSK, 9 Dec 2026). A proposal that is left alone expires by itself; nothing is scanned or submitted without your signature."),
    h("details", { class: "rv-old" }, h("summary", {}, "Older pipeline: research proposals"), props),
    h("details", { class: "rv-old" }, h("summary", {}, "Older pipeline: scanner findings"), finds),
    h("details", { class: "rv-old" }, h("summary", {}, "Older engine decisions"), decisions));
}
