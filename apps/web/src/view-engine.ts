import { h } from "./dom.js";
import { badge } from "./components.js";
import { exactTime } from "./format.js";
import { livePanel } from "./live.js";
import { blurb, explain } from "./plain.js";
import { derived, live, N, nodes, num, R, recText, type Rich, type Source } from "./num.js";
import { loadPipelineInputs } from "./pipeline.js";
import { brainHero, heroModel, type BrainHero, type HeroRegion, type RegionKey } from "./brain-hero.js";
import { isForge, type Brain, type Forge } from "./view-brain.js";
import { isScoreboard, overviewCards, overviewTop, questionCards, type OverviewInputs } from "./overview.js";
import { gradedLine, loopSrc } from "./view-loop.js";
import { headline, LABEL } from "./view-engines.js";
import { word } from "./vocab.js";
import type { Ctx } from "./ctx.js";
import type { EngineEvaluation } from "./types.js";

/**
 * Engine (TSK, 9 Dec 2026: "Loop and Brain now feel the same"): one page for the whole engine, read top to bottom.
 *   1. The living picture (brain-hero.ts), once and full size, under its one-line status and "What needs you?" (overview.ts).
 *   2. Where things drop out: plain bars built from the same counts the picture draws (heroModel), each with the share that got
 *      through from the step before, where the Brain record holds both counts in the same unit (leads). Nothing is estimated.
 *   3. Is it improving: the scoreboard and loop-record figures the Loop page had (question cards, process completion, experiment
 *      results). No trend line: no record holds a series of engine quality over time.
 *   4. Engine scorecard: which engines have a measured result in Sentinel's registry and which have none.
 *   5. One tap deeper: the Brain (bug records, verdict queue), the Loop (pipeline, experiments, weaknesses) and Sentinel (full cards).
 * Every count goes through num() with its record as the source; a record that cannot be read makes its part say so.
 */

export interface FunnelShare { n: number | null; of: number | null; what: string; src: Source | null }
export interface FunnelRow { key: RegionKey; name: string; unit: string; count: number; src: Source | null; share: FunnelShare | null; note: string | null }
export interface FunnelModel { collect: HeroRegion | null; bug: FunnelRow[]; change: FunnelRow[] }

const UNIT: Record<RegionKey, string> = { collect: "programmes", lead: "leads", challenge: "checks", reproduction: "test results", adjudication: "verdicts", experience: "lessons kept",
  forge: "lessons studied", proposals: "experiments", sentinel: "reviews", engines: "engines or agents" };

/** The funnel from the picture's own regions. A share is given only where both counts are of the same thing in the Brain or loop record. */
export function funnelModel(b: Brain, forge: Forge | null, extra: Pick<OverviewInputs, "mission" | "loop">): FunnelModel {
  const m = heroModel(b, forge, null, { mission: extra.mission, loop: extra.loop });
  const reg = (k: RegionKey) => m.regions.find((r) => r.key === k)!;
  const st = (k: Brain["stages"][number]["key"]) => b.stages.find((x) => x.key === k)!;
  const B = live("GET /v1/brain", b); const lp = extra.loop ?? null; const L = loopSrc(lp);
  const leads = st("lead").records; const checked = st("challenge").counts["leads_challenged"] ?? null; const tested = st("reproduction").counts["leads_tested"] ?? null;
  const awaiting = st("adjudication").counts["awaiting_a_person"]; const judged = st("adjudication").records;
  const imps = lp?.improvements ?? []; const reviewed = imps.filter((x) => x.sentinel).length;
  const row = (k: RegionKey, share: FunnelShare | null, note: string | null = null): FunnelRow => { const r = reg(k); return { key: k, name: r.name, unit: UNIT[k], count: r.records, src: r.src, share, note }; };
  return {
    collect: m.regions.find((r) => r.key === "collect" && !!r.src) ?? null,
    bug: [
      row("lead", null, "Where the bug path starts: possible bugs the engines raised."),
      row("challenge", { n: checked, of: leads, what: "leads got an automatic check", src: B }),
      row("reproduction", { n: tested, of: checked, what: "checked leads were re-run as a real test", src: B }),
      row("adjudication", { n: judged, of: awaiting === undefined ? null : judged + awaiting, what: "leads that reached you have your verdict", src: derived(B, "verdicts + leads waiting for a person") }),
      row("experience", null, "Kept from outcomes of every kind, not only verdicts, so no share is given."),
    ],
    change: [
      row("forge", null, forge ? "Lessons the Forge studies to build better engines." : "The Forge record could not be read."),
      row("proposals", null, lp ? "Engine changes proposed and tested." : "The loop record could not be read."),
      row("sentinel", lp ? { n: reviewed, of: imps.length, what: "experiments had an independent review", src: derived(L, "count of improvements with an independent review") } : null, lp ? null : "The loop record could not be read."),
      row("engines", lp ? { n: lp.efficiency.security.active, of: reviewed, what: "reviewed changes were proven and made active", src: L } : null, "The engines and agents whose leads are stored."),
    ],
  };
}

function shareLine(s: FunnelShare): Rich {
  if (s.n === null || s.of === null) return R`Not recorded, so no share.`;
  if (s.of === 0) return ["Nothing reached the step before."];
  return R`${N(s.n / s.of, derived(s.src, "share: this step's count / the step before"), "pct")} · ${N(s.n, s.src)} of ${N(s.of, s.src)} ${s.what}`;
}
function funnelRows(rows: FunnelRow[]): HTMLElement {
  const top = Math.max(1, ...rows.map((r) => r.count));
  return h("ol", { class: "en-funnel" }, ...rows.map((r) => { const dark = !r.src || r.count === 0;
    return h("li", { class: dark ? "is-dark" : "is-lit", "data-stage": r.key },
      h("span", { class: "en-name" }, r.name),
      h("span", { class: "en-n" }, ...(!r.src ? [num(null, null)] : r.count === 0 ? ["no records"] : [num(r.count, r.src), h("small", {}, ` ${r.unit}`)])),
      h("span", { class: "en-bar", "aria-hidden": "true" }, h("i", { style: `width:${dark ? 0 : Math.max(2, Math.round((r.count / top) * 100))}%` })),
      h("small", { class: "en-share" }, ...(r.share ? nodes(shareLine(r.share)) : [r.note ?? ""]))); }));
}

export function funnelSection(i: OverviewInputs): HTMLElement {
  const head = h("h2", { class: "td-h" }, h("span", {}, "Where things drop out"));
  if (!i.brain) return h("section", { class: "td-sec en-sec", "aria-label": "Where things drop out" }, head, h("p", { class: "td-quiet" }, "The Brain record could not be read, so the funnel cannot be drawn."));
  const f = funnelModel(i.brain, i.forge, i); const found = overviewCards(i).find((c) => c.id === "found")!;
  return h("section", { class: "td-sec en-sec", "aria-label": "Where things drop out" }, head,
    h("div", { class: "panel en-card" },
      h("p", { class: "en-lede" }, ...nodes(found.sentenceRich, explain)),
      f.collect ? h("p", { class: "small muted en-collect" }, ...nodes(R`Collected first: ${N(f.collect.records, f.collect.src)} bounty programmes recorded by the scout. A programme is not a lead, so the bars start at Leads.`))
        : h("p", { class: "small muted en-collect" }, "The scout record could not be read, so the number of programmes collected is not shown."),
      h("h3", { class: "en-h3" }, "From a suspected bug to your verdict"), funnelRows(f.bug),
      h("h3", { class: "en-h3" }, "From lessons to a better engine"), funnelRows(f.change),
      h("p", { class: "small muted" }, "Bars compare counts within each group. The same counts are the ones the picture above draws.")));
}

export function improvingSection(i: OverviewInputs): HTMLElement {
  const lp = i.loop; const src = loopSrc(lp);
  const op = lp?.efficiency.operational ?? null;
  const passed = lp ? lp.improvements.filter((x) => x.verdict === "pass").length : 0; const failed = lp ? lp.improvements.filter((x) => x.verdict === "fail").length : 0;
  return h("section", { class: "td-sec en-sec", "aria-label": "Is it improving" }, h("h2", { class: "td-h" }, h("span", {}, "Is it improving?")),
    questionCards(i, ["better", "working"]),
    h("div", { class: "panel en-card en-facts" },
      h("p", {}, h("b", {}, "Experiment results so far: "), ...(lp ? nodes(R`${N(passed, derived(src, "count of improvements with verdict pass"))} passed their test, ${N(failed, derived(src, "count of improvements with verdict fail"))} failed, ${N(lp.improvements.length - passed - failed, derived(src, "count of improvements with no pass or fail verdict"))} not graded yet.`) : ["the loop record could not be read."])),
      h("p", {}, h("b", {}, "Process completion (not bug finding): "), ...(op === null ? ["the loop record could not be read."] : op.value === null ? ["not enough data yet."]
        : nodes(R`${N(op.value, src, "pct")} (${N(op.closed, src)} of ${N(op.registered, src)} attempts went through every record-keeping step).`))),
      lp ? gradedLine(lp.efficiency.security.graded, src) : null,
      h("p", { class: "small muted" }, "No trend line is drawn: no record holds engine quality over time yet. A failed attempt still counts as a complete process, so completion is not a success rate."),
      lp?.stale ? h("p", { class: "small callout callout-warn", role: "alert" }, ...nodes(R`The loop record is stale: last written ${exactTime(lp.generated_at)} (${N(lp.age_hours, src)} h ago).`)) : null));
}

export function scorecardSection(e: EngineEvaluation | null): HTMLElement {
  const head = h("h2", { class: "td-h" }, h("span", {}, "Engine scorecard"), h("a", { class: "td-more", href: "#/engines" }, "Full measurements ›"));
  if (!e) return h("section", { class: "td-sec en-sec", "aria-label": "Engine scorecard" }, head, h("p", { class: "td-quiet" }, "The engine evaluation could not be read. Full measurements has the cards."));
  const src = live("GET /v1/engine/evaluation", e);
  const rows = e.components.map((c) => ({ c, first: headline(c)[0] ?? null }));
  const measured = rows.filter((r) => r.first); const none = rows.filter((r) => !r.first);
  return h("section", { class: "td-sec en-sec", "aria-label": "Engine scorecard" }, head,
    h("div", { class: "panel en-card" },
      h("p", { class: "en-lede" }, ...nodes(R`${N(measured.length, derived(src, "count of components with a measured result"))} of ${N(rows.length, derived(src, "count of components"))} engines and services have a measured result. There is no overall score.`)),
      measured.length ? h("ul", { class: "en-score" }, ...measured.map(({ c, first: m }) => h("li", {}, h("a", { href: `#/engines/${c.component.id}` },
        h("span", { class: "en-score-name" }, recText(c.component.name, src)),
        h("span", { class: "en-score-v" }, recText(e.metrics.find((d) => d.id === m!.metric)?.label ?? m!.metric, src), ": ", num(m!.value, src, "pct1"), h("small", { class: "muted" }, " (", num(m!.numerator, src), " of ", num(m!.denominator, src), ")")),
        badge(word(LABEL, m!.label)))))) : null,
      none.length ? h("p", { class: "small" }, h("b", {}, "No measured result yet: "), ...none.flatMap(({ c }, k) => [k ? ", " : "", h("a", { class: "link", href: `#/engines/${c.component.id}` }, recText(c.component.name, src))]), ".") : null));
}

/** The detail pages one tap below Engine: everything the old Brain, Loop and Sentinel entries reached stays reachable from here. */
export const ENGINE_LINKS: Array<{ href: string; label: string; what: string }> = [
  { href: "#/brain", label: "Bug records", what: "Every suspected bug, how it was checked, what was proved and what was learned (the Brain)." },
  { href: "#/brain/adjudication", label: "Verdict queue", what: "Leads waiting for your verdict, and the verdicts already given." },
  { href: "#/loop", label: "Loop history", what: "The pipeline step by step, the improvement loop, every experiment, weaknesses and lessons." },
  { href: "#/engines", label: "Full measurements", what: "Full engine cards: what each engine was measured to catch, calibration and history." },
];
export const deeperSection = (): HTMLElement => h("section", { class: "td-sec en-sec", "aria-label": "One tap deeper" }, h("h2", { class: "td-h" }, h("span", {}, "One tap deeper")),
  h("ul", { class: "more-list" }, ...ENGINE_LINKS.map((l) => h("li", {}, h("a", { class: "more-link", href: l.href },
    h("span", { class: "td-t" }, h("b", {}, l.label), h("small", {}, l.what)), h("span", { class: "td-chev", "aria-hidden": "true" }, "›"))))));

export function engineBody(i: OverviewInputs, hero: BrainHero): HTMLElement {
  return h("div", { class: "en" }, overviewTop(i, hero), funnelSection(i), improvingSection(i), scorecardSection(i.evaluation), deeperSection());
}

export async function loadEngine(ctx: Ctx): Promise<OverviewInputs> {
  const [inp, forge, scoreboard] = await Promise.all([loadPipelineInputs(ctx), ctx.api.get<unknown>("/v1/brain/forge").then((x) => (isForge(x) ? x : null), () => null),
    ctx.api.get<unknown>("/v1/engine/scoreboard").then((x) => (isScoreboard(x) ? x : null), () => null)]);
  return { ...inp, forge, scoreboard };
}

export function renderEngine(ctx: Ctx, opts: { hero?: BrainHero } = {}): HTMLElement {
  const hero = opts.hero ?? brainHero(); // one picture per visit: a refresh updates it in place, so a running replay is not cut off
  const live = livePanel(() => loadEngine(ctx), (d) => engineBody(d, hero), { generatedAt: (d) => d.brain?.generated_at ?? d.mission?.generated_at ?? null });
  return h("div", { class: "view" }, h("div", { class: "view-head" }, h("h1", {}, "Engine"), blurb("engine")), live);
}
