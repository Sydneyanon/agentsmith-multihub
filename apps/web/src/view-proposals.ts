import { clear, h } from "./dom.js";
import { ApiError } from "./api.js";
import { chip, empty, errorState, kv, panel, statCard } from "./components.js";
import { liveInto, liveLoader } from "./live.js";
import type { Ctx } from "./ctx.js";
import { exactTime, relativeTime } from "./format.js";
import { linkWith } from "./router.js";

/**
 * Research proposals (step 4, workstream A): AgentSmith PROPOSES a target (repository, commit when known, scope, reasons, the bounty's
 * credibility); the owner APPROVES the exact commit or REJECTS; only an approval can start ONE run, which is then followed here.
 * Every action is an authenticated API call recorded with the name typed below; proposing never starts anything.
 */
export type Proposal = {
  id: string; bounty_program_id: string; project_name: string; canonical_key: string | null; repository: string; commit_sha: string | null;
  repository_source: Record<string, unknown>; scope: Record<string, unknown>; reasons: string[]; credibility: Record<string, unknown>;
  proposed_by: string; proposed_at: string; expires_at: string; proposal_sha256: string;
  decision_id: string | null; decision: string | null; decided_by: string | null; decided_at: string | null; approved_ref: string | null; commit_binding: string | null;
  stages: Record<string, boolean> | null; note: string | null; approval_expires_at: string | null; decision_sha256: string | null;
  run_id: string | null; run_status: string | null; state: "open" | "approved" | "rejected" | "expired";
};
const STATE_TONE: Record<string, string> = { open: "amber", approved: "green", rejected: "grey", expired: "grey" };
const tierTone = (t: unknown) => (t === "eligible" ? "green" : t === "needs_verification" ? "amber" : "grey");
const COMMIT = /^[0-9a-f]{40}$/;

export function proposalsTab(ctx: Ctx): HTMLElement {
  const box = h("div", {}); const out = h("div", {});
  const who = h("input", { id: "prop-who", type: "text", placeholder: "your name (recorded with every decision)", autocomplete: "off", value: "owner" });
  const load: () => void = liveLoader(box, () => ctx.api.get<{ installed: boolean; items: Proposal[] }>("/v1/research/proposals"), (d) => {
    if (!d.installed) return empty("Approval records are not installed here", "Draft migration 0034 (research approvals) is not applied in this environment, so no proposal can be recorded and the legacy behaviour applies.");
    const n = (s: string) => d.items.filter((p) => p.state === s).length;
    return h("div", { class: "stack" },
      h("div", { class: "stats" }, statCard("open", n("open"), "waiting for your decision", "amber"), statCard("approved", n("approved"), "exact commit approved", "green"),
        statCard("rejected", n("rejected"), "never researched", "grey"), statCard("expired", n("expired"), "cannot be approved", "grey"), statCard("runs", d.items.filter((p) => p.run_id).length, "started from an approval", "cyan")),
      d.items.length ? h("div", { class: "stack" }, ...d.items.map((p) => proposalCard(ctx, p, who, load, out))) : empty("No proposals yet", "Generate proposals from the bounty records below. Nothing runs until you approve one."));
  });
  const gen = h("button", { class: "btn btn-primary", type: "button", onclick: () => {
    gen.setAttribute("disabled", ""); clear(out);
    ctx.api.post<{ proposed: number; already_proposed: number; skipped: number }>("/v1/research/proposals/generate", {}).then((r) => {
      out.append(h("p", { role: "status" }, `Proposed ${r.proposed} new target(s); ${r.already_proposed} already proposed; ${r.skipped} not proposable (eligibility). No run was started.`)); load();
    }, (e: unknown) => out.append(errorState(e))).finally(() => gen.removeAttribute("disabled"));
  } }, "Propose targets from the bounty records");
  load();
  return panel("Research proposals", [
    h("p", { class: "muted small" }, "AgentSmith proposes; you decide. An approval names the exact repository and 40-character commit, and allows exactly ONE passive repository_research run of it. A rejected or expired proposal can never start a run; a different commit needs a new proposal."),
    h("div", { class: "toolbar" }, h("label", { for: "prop-who" }, "Decided by"), who, gen), out, box]);
}

function proposalCard(ctx: Ctx, p: Proposal, who: HTMLInputElement, reload: () => void, out: HTMLElement): HTMLElement {
  const msg = h("div", {});
  const fail = (e: unknown) => { clear(msg); const b = e instanceof ApiError ? e.body as { error?: string; message?: string } | undefined : undefined; msg.append(b?.error ? h("p", { class: "callout callout-warn", role: "alert" }, `${b.error}: ${b.message ?? ""}`) : errorState(e)); };
  const commit = h("input", { type: "text", class: "mono", placeholder: "exact 40-character commit", value: p.commit_sha ?? "", ...(p.commit_sha ? { readonly: "" } : {}), "aria-label": `commit for ${p.repository}` });
  const stages = h("select", { "aria-label": "stages to approve" }, h("option", { value: "structural" }, "structural analysis"), h("option", { value: "slither" }, "structural + pinned Slither"));
  const note = h("input", { type: "text", placeholder: "note (optional)", "aria-label": "decision note" });
  const decide = (decision: "approved" | "rejected") => () => {
    const body: Record<string, unknown> = { decision, decided_by: who.value.trim() || "owner" };
    if (decision === "approved") {
      if (!COMMIT.test(commit.value.trim())) { clear(msg); msg.append(h("p", { class: "callout callout-warn", role: "alert" }, "Give the exact 40-character commit to approve.")); return; }
      body.commit = commit.value.trim(); if (stages.value === "slither") body.stages = { slither_scan: true };
    }
    if (note.value.trim()) body.note = note.value.trim();
    ctx.api.post(`/v1/research/proposals/${p.id}/decision`, body).then(reload, fail);
  };
  const start = () => ctx.api.post<{ run_id: string; reused: boolean }>(`/v1/research/approvals/${p.decision_id}/start`, { started_by: who.value.trim() || "owner" })
    .then((r) => { clear(out); out.append(h("p", { role: "status" }, r.reused ? "This approval already started its run." : "Run queued under your approval (passive reading only).", " ", h("a", { class: "link", href: linkWith("#/operations", { run: r.run_id }) }, "Follow the run →"))); reload(); }, fail);
  const c = p.credibility;
  const actions = p.state === "open"
    ? h("div", { class: "toolbar" }, commit, stages, note,
      h("button", { class: "btn btn-primary", type: "button", onclick: decide("approved") }, "Approve this commit"), h("button", { class: "btn btn-quiet", type: "button", onclick: decide("rejected") }, "Reject"))
    : p.state === "approved" && !p.run_id ? h("div", { class: "toolbar" }, h("button", { class: "btn btn-primary", type: "button", onclick: start }, "Start the approved run"))
    : p.run_id ? h("p", {}, chip(`run ${p.run_status ?? ""}`, p.run_status === "succeeded" ? "green" : p.run_status === "failed" ? "red" : "cyan"), " ", h("a", { class: "link", href: linkWith("#/operations", { run: p.run_id }) }, "Follow the run →")) : null;
  return h("article", { class: "panel proposal", "data-state": p.state },
    h("h3", {}, `${p.project_name} → ${p.repository}`, " ", chip(p.state, STATE_TONE[p.state] as never), " ", chip(`eligibility: ${String(c["eligibility_tier"] ?? "?")}`, tierTone(c["eligibility_tier"]) as never), " ", chip(String(c["verification"] ?? "?").replace(/_/g, " "), "grey")),
    kv([
      ["Commit", p.approved_ref ? h("span", { class: "mono" }, p.approved_ref) : p.commit_sha ? h("span", { class: "mono" }, `${p.commit_sha} (observed)`) : "not known yet: the approver pins one"],
      ["Scope", String(p.scope["statement"] ?? (p.scope["in_scope_paths"] ? `${(p.scope["in_scope_paths"] as string[]).length} official paths` : "—"))],
      ["Why", h("ul", { class: "small" }, ...p.reasons.map((r) => h("li", {}, r)))],
      ["Reward stated", c["max_reward"] === null || c["max_reward"] === undefined ? "not stated" : String(c["max_reward"])],
      ["Proposed", h("span", { title: exactTime(p.proposed_at) }, `${relativeTime(p.proposed_at)} by ${p.proposed_by}; expires ${relativeTime(p.expires_at)}`)],
      ...(p.decision ? [["Decision", h("span", { title: exactTime(p.decided_at) }, `${p.decision} by ${p.decided_by} ${relativeTime(p.decided_at)}${p.note ? ` — “${p.note}”` : ""}${p.commit_binding ? ` · ${p.commit_binding.replace(/_/g, " ")}` : ""}`)] as [string, ReturnType<typeof h>]] : []),
      ["Record hashes", h("span", { class: "mono small" }, `proposal ${p.proposal_sha256.slice(0, 12)}${p.decision_sha256 ? ` · decision ${p.decision_sha256.slice(0, 12)}` : ""}`)],
    ]),
    actions, msg);
}
