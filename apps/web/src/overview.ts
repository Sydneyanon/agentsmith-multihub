import { h } from "./dom.js";
import { derived, I, live, N, nodes, num, pl, plainOf, R, recText, T, type Rich, type Source } from "./num.js";import { explain } from "./plain.js";
import { asks, experimentsView, scoreboardView } from "./headline.js";
import { buildPipeline, type PipelineInputs } from "./pipeline.js";
import { heroModel, type BrainHero, type RegionKey } from "./brain-hero.js";
import { findingsFunnel, type Forge } from "./view-brain.js";

/**
 * The top of the Engine page (Grok, dashboard thread, structure pass; TSK 9 Dec 2026: Loop and Brain merged into one Engine page):
 *   1. one plain status line;  2. "What needs you?", only when something does;  3. the brain picture (brain-hero.ts), once, full size;
 *   then question cards, each a question with one number, one sentence and "Show more" (questionCards).
 * Every number shows its source (num.ts): a reply passed in, or a named derivation of it; a reply that could not be loaded says so instead of showing a number.
 */
/** GET /v1/engine/scoreboard: the committed Phase 1 scoreboard (dev only). Only the fields the page shows. */
export interface Scoreboard { headline: { caught: number; of: number; label: string; basis: string }; generated_at: string; commit: string; q004_index_sha256: string; heldout: boolean }
export const isScoreboard = (x: unknown): x is Scoreboard => { const h = (x as Scoreboard | null)?.headline; return !!h && typeof h.caught === "number" && typeof h.of === "number"; };
export interface OverviewInputs extends PipelineInputs { forge: Forge | null; scoreboard?: Scoreboard | null }
/** `text` is plain; `rich` (when given) is the same sentence with its numbers' sources; `src` is the record a quoted text comes from */
export interface Need { text: string; why: string; href: string | null; rich?: Rich; src?: Source | null }
/** `value` and `sentence` are the plain text of `valueRich` and `sentenceRich` (the view renders those) */
export interface OverviewCard { id: "found" | "better" | "working"; question: string; value: string | null; sentence: string; valueRich: Rich | null; sentenceRich: Rich }
/** the count of "What needs you?" is computed here from three records */
const needsSrc = (): Source | null => derived({ query: "GET /v1/loop, GET /v1/brain, GET /v1/brain/forge", generated_at: null }, "count of the items listed under What needs you?");
/** Experiments still moving through the loop: not graded to a final state yet. */
const IN_PROGRESS = new Set(["proposed", "hypothesis", "building", "testing", "awaiting_sentinel", "awaiting_human_approval", "blocked"]);

/** What needs the owner: decisions in the loop record, leads waiting for a verdict, engines asking to be promoted. Display only. */
export function needsYou(i: OverviewInputs): Need[] {
  const LP = live("GET /v1/loop", i.loop);
  const out: Need[] = asks(i.loop).map((a) => ({ text: a.question, why: a.why, href: "#/engine", src: LP }));
  const b = i.brain;
  if (b) {
    const B = live("GET /v1/brain", b);
    const adj = b.stages.find((x) => x.key === "adjudication"); const counted = adj?.counts["awaiting_a_person"];
    const waiting = counted ?? b.summary.verified.reproduced + b.summary.suspects.survived_challenge;
    const rich = R`${pl(N(waiting, counted === undefined ? derived(B, "verified.reproduced + suspects.survived_challenge") : B), "lead")} ${waiting === 1 ? "waits" : "wait"} for your verdict.`;
    if (waiting > 0) out.push({ text: plainOf(rich), rich, why: "Open it, read the evidence and record your verdict.", href: "#/brain/adjudication" });
  }
  for (const c of i.forge?.candidates.filter((x) => x.stage === "promotion-requested") ?? []) out.push({ text: `An engine change asks to be promoted.`, why: `Still missing: ${c.promotion.missing.join("; ")}.`, href: "#/brain", src: live("GET /v1/brain/forge", i.forge) });
  return out;
}

/** "Collecting. 143 records in the last 24 hours. Nothing needs you." Each number keeps its source. */
export function statusRich(i: OverviewInputs): Rich {
  const running = buildPipeline(i).stages.filter((x) => x.running);
  const verb = i.mission?.scout.sweeping ? "Collecting." : running.length ? "Working." : "Quiet.";
  const count: Rich = i.brain ? (() => { const m = heroModel(i.brain, i.forge, null, { mission: i.mission, loop: i.loop }); const B = live("GET /v1/brain", i.brain);
    return R`${pl(N(m.fired, derived(B, "sum of the records written in the window across the picture's regions: stages (fired_24h), scans (GET /v1/mission), proposals (GET /v1/loop)")), "record")} in the last ${N(m.windowHours, B)} hours.`; })() : ["The Brain record could not be loaded."];
  const n = needsYou(i).length;
  return R`${verb} ${count} ${n ? R`${pl(N(n, needsSrc()), "thing")} ${n === 1 ? "needs" : "need"} you.` : "Nothing needs you."}`;
}
export const statusLine = (i: OverviewInputs): string => plainOf(statusRich(i));

export function overviewCards(i: OverviewInputs): OverviewCard[] {
  const b = i.brain; const lp = i.loop; const B = live("GET /v1/brain", b); const LP = live("GET /v1/loop", lp);
  const confirmed = b?.summary.verified.confirmed_by_a_person ?? 0;
  const raised = b?.stages.find((x) => x.key === "lead")?.records ?? null;
  const active = lp ? lp.efficiency.security.active : null;
  const sb = i.scoreboard ?? null; const S = live("GET /v1/engine/scoreboard", sb);
  const moving = lp ? lp.improvements.filter((x) => IN_PROGRESS.has(x.state)).length : null;
  const next = lp?.priorities[0]?.title;
  const card = (c: Omit<OverviewCard, "value" | "sentence">): OverviewCard => ({ ...c, value: c.valueRich ? plainOf(c.valueRich) : null, sentence: plainOf(c.sentenceRich) });
  return [
    card({ id: "found", question: "What has it found?", valueRich: b ? [N(raised, B)] : null,
      sentenceRich: !b ? ["The Brain record could not be loaded."] : confirmed ? R`Possible bugs raised by the engines. Of them, ${N(confirmed, B)} confirmed as real by you.`
        : ["Possible bugs raised by the engines. None is confirmed as real yet."] }),
    card({ id: "better", question: "Is it getting better?", valueRich: sb ? R`${N(sb.headline.caught, S)} of ${N(sb.headline.of, S)}` : null,
      sentenceRich: !sb ? ["The scoreboard could not be loaded."] : R`Real past bugs caught. ${active ? R`${N(active, LP)} engine ${active === 1 ? "change has" : "changes have"} passed since.` : "Starting line. No engine change has passed yet."}` }),
    card({ id: "working", question: "What is it working on?", valueRich: moving === null ? null : [N(moving, derived(LP, "count of improvements still in progress (proposed … blocked)"))],
      sentenceRich: moving === null ? ["The loop record could not be loaded."] : R`Experiments still in progress.${next ? R` Next up: ${T(next, LP)}.` : " Nothing is queued."}` }),
  ];
}

function cardMore(id: OverviewCard["id"], i: OverviewInputs): HTMLElement {
  if (id === "found") return i.brain ? findingsFunnel(i.brain) : h("p", { class: "muted" }, "Could not load the Brain record.");
  if (id === "better") {
    const sb = i.scoreboard ?? null; const active = i.loop ? i.loop.efficiency.security.active : null; const S = live("GET /v1/engine/scoreboard", sb);
    return h("div", {},
      h("p", {}, ...nodes(R`Proven improvements: ${active === null ? "can't tell (the loop record could not be loaded)" : [N(active, live("GET /v1/loop", i.loop))]}.`)),
      sb ? h("p", { class: "small muted" }, ...nodes(R`${N(sb.headline.caught, S)} of ${N(sb.headline.of, S)}: ${T(sb.headline.basis, S)}. Graded on development data only; the held-out set stays sealed. Scored ${sb.generated_at.slice(0, 10)}.`)) : h("p", { class: "small muted" }, "The scoreboard could not be loaded."),
      scoreboardView(i, ["proven"]),
      sb ? h("details", { class: "small muted" }, h("summary", {}, "Details"), h("p", {}, ...nodes(R`commit ${I(sb.commit.slice(0, 7))} · baseline index ${I(sb.q004_index_sha256.slice(0, 12))}…`))) : null);
  }
  return experimentsView(i.loop);
}

/** The top of the Engine page: one status line, "What needs you?" only when something does, then the brain picture (full size). */
export function overviewTop(i: OverviewInputs, hero: BrainHero, selected: RegionKey | null = null): HTMLElement {
  const needs = needsYou(i);
  if (i.brain) hero.update(i.brain, i.forge, selected, { mission: i.mission, loop: i.loop });
  const said = (n: Need) => (n.rich ? nodes(n.rich, explain) : [recText(explain(n.text), n.src ?? null)]);
  return h("div", { class: "ov" },
    h("p", { class: "ov-status", role: "status" }, ...nodes(statusRich(i))),
    // every item the status line counts is listed here, one line each with its link (the count and the list come from needsYou() alone)
    needs.length ? h("section", { class: "panel ov-needs", "aria-label": "What needs you" }, h("h2", {}, "What needs you? (", num(needs.length, needsSrc()), ")"),
      h("ol", {}, ...needs.map((n) => h("li", {}, n.href ? h("a", { href: n.href }, ...said(n)) : h("strong", {}, ...said(n)), h("span", { class: "small muted ov-why" }, " ", recText(explain(n.why), n.src ?? null))))),
      h("p", { class: "small muted ov-why" }, "This page only shows the question. Nothing here records a decision.")) : null,
    i.brain ? hero.el : h("p", { class: "callout" }, "The brain picture needs the Brain record, which could not be loaded."));
}
/** The question cards (one number, one sentence, "Show more"): the Engine page shows "Is it getting better?" and "What is it working on?". */
export function questionCards(i: OverviewInputs, ids: Array<OverviewCard["id"]> = ["found", "better", "working"]): HTMLElement {
  return h("div", { class: "ov-cards" }, ...overviewCards(i).filter((c) => ids.includes(c.id)).map((c) => h("article", { class: "panel ov-card", "data-card": c.id },
    h("h2", {}, c.question), c.valueRich === null ? h("strong", { class: "ov-v is-none" }, "Can't tell") : h("strong", { class: "ov-v" }, ...nodes(c.valueRich)),
    h("p", { class: "ov-s" }, ...nodes(c.sentenceRich, explain)),
    h("details", { class: "ov-more" }, h("summary", {}, "Show more", h("span", { class: "sr-only" }, ` · ${c.question}`)), cardMore(c.id, i)))));
}
/** Item 5: everything else, folded. */
export const detailsFold = (...children: Array<Node | null>): HTMLElement => h("details", { class: "ov-details" }, h("summary", {}, "Details"), ...children);
