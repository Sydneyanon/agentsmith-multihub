import { h } from "./dom.js";
import { link } from "./router.js";
import { TABS } from "./view-bounties.js";

/**
 * More: every page that is not one of the four main places, in plain words. Nothing here is new: each link is a page that already
 * exists, unchanged. Navigation was cut to four items (TSK, 9 Dec 2026); this page keeps everything else one tap away.
 */
export interface MoreLink { href: string; label: string; what: string }
export interface MoreGroup { title: string; links: MoreLink[] }

/** Plain words for the Bounties sub-sections (the tab names stay as they are on that page). */
const BOUNTY_WHAT: Record<string, string> = {
  scout: "Bounties Grok found on X: approve or reject the ones still waiting.",
  reports: "The same hunt reports as the Hunts tab.",
  hacks: "Recent exploits noted from X, and which bounties they moved up.",
  import: "Add bounties by pasting text, and see past imports.",
  proposals: "Research proposals made from the bounty list.",
  health: "Whether each bounty website was read on schedule.",
  coverage: "Which bounties have been researched, and how far.",
  discovery: "Finding each bounty's code repositories.",
  lifecycle: "Where every programme is, from found to finished.",
  duplicates: "Programmes that may be the same one listed twice.",
  records: "Every bounty record, searchable, with corrections.",
};

export const MORE: MoreGroup[] = [
  { title: "Decide and talk", links: [
    { href: "#/review", label: "Review", what: "Research to approve and sign, and the findings ladder from lead to submission." },
    { href: "#/council", label: "Council", what: "Private chat with Claude, Grok and GPT." },
  ] },
  { title: "Engine health", links: [
    { href: "#/loop", label: "Loop", what: "The whole pipeline as one living picture, and whether it is getting better." },
    { href: "#/brain", label: "Brain", what: "Every suspected bug, how it was checked, and what was learned." },
    { href: "#/engines", label: "Sentinel", what: "What each engine has been measured to catch." },
  ] },
  { title: "Scout and autopilot", links: [
    { href: "#/mission", label: "Mission Control", what: "The scout radar, the autopilot switch and the recorded investigation replay." },
  ] },
  { title: "Bounty admin", links: TABS.filter(([k]) => k !== "priority").map(([k, label]) => ({ href: link("bounties", k), label, what: BOUNTY_WHAT[k] ?? "" })) },
  { title: "Older pages", links: [
    { href: "#/control", label: "Engine room", what: "The engine's state, workers and queues." },
    { href: "#/operations", label: "Operations", what: "Runs, steps and coordination, from the engine room." },
    { href: "#/home", label: "Research home", what: "The earlier research overview." },
    { href: "#/projects", label: "Projects", what: "Research projects and their records." },
    { href: "#/repository", label: "Repository", what: "Sealed code snapshots and their files." },
    { href: "#/hypotheses", label: "Hypotheses", what: "Every hypothesis and its review state." },
    { href: "#/evidence", label: "Evidence", what: "Evidence attached to hypotheses." },
    { href: "#/activity", label: "Activity", what: "The audit trail of what happened, in order." },
    { href: "#/investigations", label: "Investigations", what: "Investigation records by evidence tier." },
    { href: "/bounties/", label: "Public bounty page", what: "The read-only public list (no login)." },
  ] },
];

export function renderMore(): HTMLElement {
  return h("div", { class: "view more" }, h("div", { class: "view-head" }, h("h1", {}, "More")),
    ...MORE.map((g) => h("section", { class: "td-sec", "aria-label": g.title }, h("h2", { class: "td-h" }, h("span", {}, g.title)),
      h("ul", { class: "more-list" }, ...g.links.map((l) => h("li", {}, h("a", { class: "more-link", href: l.href },
        h("span", { class: "td-t" }, h("b", {}, l.label), h("small", {}, l.what)), h("span", { class: "td-chev", "aria-hidden": "true" }, "›"))))))));
}
