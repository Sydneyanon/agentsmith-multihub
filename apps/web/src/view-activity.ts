import { h } from "./dom.js";
import { chip, empty, errorState, loading, panel } from "./components.js";
import { liveInto } from "./live.js";
import { exactTime, relativeTime } from "./format.js";
import { link, linkWith } from "./router.js";
import type { Ctx } from "./ctx.js";
import type { ActivityItem, ActivityPage } from "./types.js";
import { AUTOMATION, stepLabel, word } from "./vocab.js";

function itemLink(a: ActivityItem): string | null {
  if (a.hypothesis_id) return link("hypotheses", a.hypothesis_id);
  if (a.run_id) return link("projects", a.run_id);
  return null;
}

function itemRow(a: ActivityItem): HTMLElement {
  const w = word(AUTOMATION, a.automation); const href = itemLink(a);
  return h("li", {}, chip(w.label, w.tone), h("span", { class: "feed-text" }, href ? h("a", { class: "link", href }, a.action.replace(/_/g, " ")) : a.action.replace(/_/g, " "),
    h("span", { class: "muted" }, ` · ${a.entity_type}${a.step_key ? ` · ${stepLabel(a.step_key)}` : ""} · ${a.actor_id}`), a.reason ? h("span", { class: "muted small" }, ` — ${a.reason}`) : null),
    h("time", { class: "muted small", title: exactTime(a.at) }, relativeTime(a.at)));
}

/**
 * The newest page refreshes live (15 s). "Load older" appends earlier pages below it; while older pages are shown the automatic
 * refresh holds (the line says so), so the list the user is reading never jumps back to page one.
 */
export function renderActivity(ctx: Ctx, query: Record<string, string>): HTMLElement {
  const root = h("div", { class: "view" });
  const automation = query["automation"];
  const filters = h("div", { class: "chips" }, ...[undefined, "automated", "model", "human"].map((a) => h("a", { class: `chip-link${a === automation ? " is-active" : ""}`, href: linkWith("#/activity", { automation: a }), "aria-current": a === automation ? "true" : null }, a ? word(AUTOMATION, a).label : "All")));
  let olderLoaded = false;
  const body = h("div", {});
  root.append(h("div", { class: "view-head" }, h("h1", {}, "Activity"), h("p", { class: "muted" }, "Research events and workflow audit events, newest first. The label says who acted: a rule or worker, a model, or a person.")), filters, panel("Timeline", [body]));
  liveInto(body, () => ctx.api.get<ActivityPage>("/v1/research/activity", { automation, limit: 50 }), (first) => {
    olderLoaded = false;
    const list = h("ul", { class: "feed feed-full" }); const foot = h("div", { class: "pager" }); const note = h("p", { class: "muted small" }, first.automation_basis);
    let next: ActivityPage["next"] = first.next; let total = 0;
    const show = (page: ActivityPage) => {
      for (const a of page.items) list.append(itemRow(a));
      total += page.items.length; next = page.next;
      foot.replaceChildren(...(total === 0 ? [empty("No activity", automation ? "No events of that kind." : "No events have been recorded yet.")] : []),
        ...(page.has_more ? [h("button", { class: "btn", type: "button", onclick: older }, "Load older")] : total ? [h("span", { class: "muted small" }, "End of timeline")] : []));
    };
    const older = () => {
      foot.replaceChildren(loading());
      ctx.api.get<ActivityPage>("/v1/research/activity", { automation, limit: 50, before: next?.before, before_id: next?.before_id }).then((page) => { olderLoaded = true; show(page); },
        (error: unknown) => foot.replaceChildren(errorState(error, older)));
    };
    show(first);
    return h("div", {}, list, foot, note);
  }, { hold: () => (olderLoaded ? "while older pages are shown (reload the page to return to live)" : null) });
  return root;
}
