import { h } from "./dom.js";
import { plural } from "./format.js";
import { explain } from "./plain.js";
import { asks, experimentsView, scoreboardView } from "./headline.js";
import { buildPipeline, type PipelineInputs } from "./pipeline.js";
import { heroModel, type BrainHero, type RegionKey } from "./brain-hero.js";
import { findingsFunnel, type Forge } from "./view-brain.js";

/**
 * The top of the Brain and Loop tabs, the same on both (Grok, dashboard thread, structure pass):
 *   1. one plain status line;  2. "What needs you?", only when something does;  3. the shared brain picture (brain-hero.ts);
 *   4. three cards, each a question with one number, one sentence and "Show more";  5. everything else folded under "Details".
 * Every number is a stored count from a reply passed in; a reply that could not be loaded says so instead of showing a number.
 */
/** GET /v1/engine/scoreboard: the committed Phase 1 scoreboard (dev only). Only the fields the page shows. */
export interface Scoreboard { headline: { caught: number; of: number; label: string; basis: string }; generated_at: string; commit: string; q004_index_sha256: string; heldout: boolean }
export const isScoreboard = (x: unknown): x is Scoreboard => { const h = (x as Scoreboard | null)?.headline; return !!h && typeof h.caught === "number" && typeof h.of === "number"; };
export interface OverviewInputs extends PipelineInputs { forge: Forge | null; scoreboard?: Scoreboard | null }
export interface Need { text: string; why: string; href: string | null }
export interface OverviewCard { id: "found" | "better" | "working"; question: string; value: string | null; sentence: string }

/** Experiments still moving through the loop: not graded to a final state yet. */
const IN_PROGRESS = new Set(["proposed", "hypothesis", "building", "testing", "awaiting_sentinel", "awaiting_human_approval", "blocked"]);

/** What needs the owner: decisions in the loop record, leads waiting for a verdict, engines asking to be promoted. Display only. */
export function needsYou(i: OverviewInputs): Need[] {
  const out: Need[] = asks(i.loop).map((a) => ({ text: a.question, why: a.why, href: "#/loop" }));
  const b = i.brain;
  if (b) {
    const adj = b.stages.find((x) => x.key === "adjudication");
    const waiting = adj?.counts["awaiting_a_person"] ?? b.summary.verified.reproduced + b.summary.suspects.survived_challenge;
    if (waiting > 0) out.push({ text: `${plural(waiting, "lead")} ${waiting === 1 ? "waits" : "wait"} for your verdict.`, why: "Open it, read the evidence and record your verdict.", href: "#/brain/adjudication" });
  }
  for (const c of i.forge?.candidates.filter((x) => x.stage === "promotion-requested") ?? []) out.push({ text: `An engine change asks to be promoted.`, why: `Still missing: ${c.promotion.missing.join("; ")}.`, href: "#/brain" });
  return out;
}

/** "Collecting. 143 records in the last 24 hours. Nothing needs you." */
export function statusLine(i: OverviewInputs): string {
  const running = buildPipeline(i).stages.filter((x) => x.running);
  const verb = i.mission?.scout.sweeping ? "Collecting." : running.length ? "Working." : "Quiet.";
  const count = i.brain ? (() => { const m = heroModel(i.brain, i.forge, null, { mission: i.mission, loop: i.loop }); return `${plural(m.fired, "record")} in the last ${m.windowHours} hours.`; })() : "The Brain record could not be loaded.";
  const n = needsYou(i).length;
  return `${verb} ${count} ${n ? `${plural(n, "thing")} ${n === 1 ? "needs" : "need"} you.` : "Nothing needs you."}`;
}

export function overviewCards(i: OverviewInputs): OverviewCard[] {
  const b = i.brain; const lp = i.loop;
  const confirmed = b?.summary.verified.confirmed_by_a_person ?? 0;
  const raised = b?.stages.find((x) => x.key === "lead")?.records ?? null;
  const active = lp ? lp.efficiency.security.active : null;
  const sb = i.scoreboard ?? null;
  const moving = lp ? lp.improvements.filter((x) => IN_PROGRESS.has(x.state)).length : null;
  const next = lp?.priorities[0]?.title;
  return [
    { id: "found", question: "What has it found?", value: b ? String(raised ?? 0) : null,
      sentence: !b ? "The Brain record could not be loaded." : confirmed ? `Possible bugs raised by the engines. Of them, ${confirmed} confirmed as real by you.`
        : "Possible bugs raised by the engines. None is confirmed as real yet." },
    { id: "better", question: "Is it getting better?", value: sb ? `${sb.headline.caught} of ${sb.headline.of}` : null,
      sentence: !sb ? "The scoreboard could not be loaded." : `Real past bugs caught. ${active ? `${active} engine ${active === 1 ? "change has" : "changes have"} passed since.` : "Starting line. No engine change has passed yet."}` },
    { id: "working", question: "What is it working on?", value: moving === null ? null : String(moving),
      sentence: moving === null ? "The loop record could not be loaded." : `Experiments still in progress.${next ? ` Next up: ${next}.` : " Nothing is queued."}` },
  ];
}

function cardMore(id: OverviewCard["id"], i: OverviewInputs): HTMLElement {
  if (id === "found") return i.brain ? findingsFunnel(i.brain) : h("p", { class: "muted" }, "Could not load the Brain record.");
  if (id === "better") {
    const sb = i.scoreboard ?? null; const active = i.loop ? i.loop.efficiency.security.active : null;
    return h("div", {},
      h("p", {}, `Proven improvements: ${active === null ? "can't tell (the loop record could not be loaded)" : active}.`),
      sb ? h("p", { class: "small muted" }, `${sb.headline.caught} of ${sb.headline.of}: ${sb.headline.basis}. Graded on development data only; the held-out set stays sealed. Scored ${sb.generated_at.slice(0, 10)}.`) : h("p", { class: "small muted" }, "The scoreboard could not be loaded."),
      scoreboardView(i, ["proven"]),
      sb ? h("details", { class: "small muted" }, h("summary", {}, "Details"), h("p", {}, `commit ${sb.commit.slice(0, 7)} · baseline index ${sb.q004_index_sha256.slice(0, 12)}…`)) : null);
  }
  return experimentsView(i.loop);
}

/** Items 1 to 4 of the page. `selected` is the region the picture highlights (a Brain stage page), or null. */
export function overviewTop(i: OverviewInputs, hero: BrainHero, selected: RegionKey | null = null): HTMLElement {
  const needs = needsYou(i);
  if (i.brain) hero.update(i.brain, i.forge, selected, { mission: i.mission, loop: i.loop });
  return h("div", { class: "ov" },
    h("p", { class: "ov-status", role: "status" }, statusLine(i)),
    // every item the status line counts is listed here, one line each with its link (the count and the list come from needsYou() alone)
    needs.length ? h("section", { class: "panel ov-needs", "aria-label": "What needs you" }, h("h2", {}, `What needs you? (${needs.length})`),
      h("ol", {}, ...needs.map((n) => h("li", {}, n.href ? h("a", { href: n.href }, ...explain(n.text)) : h("strong", {}, ...explain(n.text)), h("span", { class: "small muted ov-why" }, " ", ...explain(n.why))))),
      h("p", { class: "small muted ov-why" }, "This page only shows the question. Nothing here records a decision.")) : null,
    i.brain ? hero.el : h("p", { class: "callout" }, "The brain picture needs the Brain record, which could not be loaded."),
    h("div", { class: "ov-cards" }, ...overviewCards(i).map((c) => h("article", { class: "panel ov-card", "data-card": c.id },
      h("h2", {}, c.question), c.value === null ? h("strong", { class: "ov-v is-none" }, "Can't tell") : h("strong", { class: "ov-v" }, c.value),
      h("p", { class: "ov-s" }, ...explain(c.sentence)),
      h("details", { class: "ov-more" }, h("summary", {}, "Show more", h("span", { class: "sr-only" }, ` · ${c.question}`)), cardMore(c.id, i))))));
}

/** Item 5: everything else, folded. */
export const detailsFold = (...children: Array<Node | null>): HTMLElement => h("details", { class: "ov-details" }, h("summary", {}, "Details"), ...children);
