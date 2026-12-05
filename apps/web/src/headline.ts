import { h } from "./dom.js";
import { exactTime, plural, relativeTime } from "./format.js";
import { explain, verdictText } from "./plain.js";
import type { Tone } from "./vocab.js";
import type { LoopData, LoopImprovement } from "./view-loop.js";
import type { Library } from "./view-library.js";
import type { Brain } from "./view-brain.js";
import type { PipelineInputs, PipelineModel } from "./pipeline.js";
import { derived, joinR, live, N, nodes, pl, plainOf, R, recText, T, type Rich, type Source } from "./num.js";
/**
 * The plain-English top of the Loop and Mission Control pages: one honest answer to "Are we getting better at finding real bugs?",
 * a six-number scoreboard, a one-sentence "right now", the decisions that need you, and the experiments as "Tried -> result -> why".
 * Every sentence is derived from a reply passed in; nothing is typed in. Where no reply carries a number, the card says "Not measured yet".
 */
export interface Answer { tone: Tone; headline: string; detail: string; stamp: string | null }

/** Security-capability attempts only: the operational ones (e.g. fewer wasted tool runs) do not make bug finding better. */
export const securityAttempts = (lp: LoopData): LoopImprovement[] => lp.improvements.filter((x) => x.security_capability);

/* no-source-scan: off · answer() and answerBanner() are the Mission page's banner, outside #8.1 part 2 (Brain, Loop, readiness) */
export function answer(lp: LoopData | null, now: number): Answer {
  if (!lp) return { tone: "grey", headline: "Can't tell yet.", detail: "The improvement record could not be loaded, so there is no honest answer to show.", stamp: null };
  const proven = lp.efficiency.security.active; const tries = securityAttempts(lp);
  const failed = tries.filter((x) => x.verdict === "fail").length;
  const passedWaiting = tries.filter((x) => x.verdict === "pass" && x.state === "awaiting_human_approval").length;
  const blocked = tries.filter((x) => x.state === "blocked").length;
  const parts = [`${plural(tries.length, "attempt")} to improve bug finding on record`, failed ? `${failed} failed their test` : null, passedWaiting ? `${passedWaiting} passed a test and waits for your decision` : null, blocked ? `${blocked} blocked` : null].filter(Boolean);
  const stamp = `Record last updated ${relativeTime(lp.generated_at, new Date(now))} (${exactTime(lp.generated_at)}). It only changes when a new version is released.`;
  if (proven > 0) return { tone: "green", headline: `Yes: ${plural(proven, "improvement")} proven.`, detail: `Independently checked and approved. ${parts.join("; ")}.`, stamp };
  return { tone: "amber", headline: "Not yet: 0 improvements proven.", detail: `${parts.length ? parts.join("; ") : "No attempts recorded"}. “Proven” means an independent reviewer re-checked it on examples it was not built on, and you approved it.`, stamp };
}
export function answerBanner(lp: LoopData | null, now: number): HTMLElement {
  const a = answer(lp, now);
  return h("section", { class: `panel answer tone-${a.tone}`, "aria-live": "polite", "data-answer": a.tone },
    h("p", { class: "answer-q" }, "Are we getting better at finding real bugs?"), h("p", { class: "answer-a" }, a.headline), h("p", { class: "answer-d" }, ...explain(a.detail)), a.stamp ? h("p", { class: "small muted" }, a.stamp) : null);
}
/* no-source-scan: on */
// ------------------------------------------------------------------------------------------------ scoreboard
/** `value` and `note` are the plain text of `valueRich` and `noteRich`, whose numbers keep their sources (the view renders those) */
export interface ScoreCard { id: string; label: string; plain: string; value: string | null; note: string; tone: Tone; source: string; valueRich: Rich | null; noteRich: Rich }
const sum = (xs: number[]) => xs.reduce((a, x) => a + x, 0);
/** Library counts for one engine, over the bug types it claims to look for (the same rule the Sentinel page uses). */
export function libraryCounts(lib: Library, engine: "structural" | "slither"): { detected: number; missed: number; fixedAlarms: number; fixedChecked: number } {
  const rows = lib.map.filter((r) => r.engines_claiming.includes(engine));
  return { detected: sum(rows.map((r) => r.engines[engine].detected)), missed: sum(rows.map((r) => r.engines[engine].missed)),
    fixedAlarms: sum(rows.map((r) => r.engines[engine].false_alarm)), fixedChecked: sum(rows.map((r) => r.engines[engine].quiet + r.engines[engine].false_alarm)) };
}
export function scoreboard(i: PipelineInputs): ScoreCard[] {
  const NM = "Not measured yet"; const lib = i.library; const lp = i.loop; const b: Brain | null = i.brain;
  const LIB = live("GET /v1/brain/library", lib); const BR = live("GET /v1/brain", b); const LP = live("GET /v1/loop", lp);
  const st = lib ? libraryCounts(lib, "structural") : null; const sl = lib ? libraryCounts(lib, "slither") : null;
  const over = (e: string, what: string): Source | null => derived(LIB, `sum over library rows ${e} claims: ${what}`);
  const studied = st ? st.detected + st.missed : 0;
  const synth = lib?.summary.synthetic_pairs ?? 0;
  const graded: Rich = lp?.efficiency.security.graded ? joinR(Object.entries(lp.efficiency.security.graded).filter(([, v]) => v.length).map(([k, v]) => R`${N(v.length, derived(LP, `count of efficiency.security.graded.${k}`))} ${k}`), ", ") : [];
  const miss = b?.summary.wrong.missed_vulnerabilities;
  const card = (c: Omit<ScoreCard, "value" | "note">): ScoreCard => ({ ...c, value: c.valueRich ? plainOf(c.valueRich) : null, note: plainOf(c.noteRich) });
  return [
    card({ id: "found", label: "Known bugs found", plain: "Of the real bugs in our practice library, how many the engine caught.", valueRich: st && studied ? R`${N(st.detected, over("structural", "detected"))} of ${N(studied, over("structural", "detected + missed"))}` : null,
      noteRich: st && studied ? R`Structural (the engine that runs in production)${sl && sl.detected + sl.missed ? R`. Slither: ${N(sl.detected, over("slither", "detected"))} of ${N(sl.detected + sl.missed, over("slither", "detected + missed"))}` : null}. Only bug types each engine claims to look for.` : ["No library result is served by the API."], tone: st && studied ? "cyan" : "grey", source: "GET /v1/brain/library" }),
    card({ id: "missed", label: "Still missed", plain: "Known bugs the engine looked for and did not catch.", valueRich: st && studied ? [N(st.missed, over("structural", "missed"))] : null,
      noteRich: st && studied ? R`Structural${sl && sl.detected + sl.missed ? R`. Slither: ${N(sl.missed, over("slither", "missed"))}` : null}.${typeof miss === "number" ? R` Brain's own count: ${N(miss, BR)}.` : null}` : (b ? R`${miss === null || miss === undefined ? NM : [N(miss, BR)]}. ${T(b.summary.wrong.missed_note, BR)}` : ["No library result is served by the API."]), tone: st && studied ? "amber" : "grey", source: "GET /v1/brain/library, /v1/brain" }),
    card({ id: "alarms", label: "False alarms on safe code", plain: "Times an engine flagged a bug in code that had been fixed.", valueRich: st && st.fixedChecked ? R`${N(st.fixedAlarms, over("structural", "false_alarm"))} of ${N(st.fixedChecked, over("structural", "quiet + false_alarm"))}` : null,
      noteRich: st && st.fixedChecked ? R`Structural, on fixed practice versions.${synth ? R` These ${N(synth, LIB)} fixed-code pairs are synthetic practice, not real code, so this is a floor, not a real-world rate.` : null}${lib && lib.summary.real_pairs === 0 ? " There are no real bug-and-fix pairs yet." : null}` : ["No fixed-code results are served by the API."], tone: st && st.fixedChecked ? (st.fixedAlarms ? "red" : "grey") : "grey", source: "GET /v1/brain/library" }),
    card({ id: "repro", label: "Bugs reproduced", plain: "Suspected bugs a real exploit test (Foundry) supported.", valueRich: b ? [N(b.summary.verified.reproduced, BR)] : null,
      noteRich: b ? R`Out of ${pl(N(b.summary.verified.total, BR), "verified lead")}; ${N(b.summary.verified.confirmed_by_a_person, BR)} confirmed as real by a person. A reproduced lead is not a confirmed bug.` : ["Could not load the Brain record."], tone: b && b.summary.verified.reproduced ? "green" : "grey", source: "GET /v1/brain" }),
    card({ id: "proven", label: "Improvements proven", plain: "Engine changes an independent reviewer re-checked on unseen examples and you approved.", valueRich: lp ? [N(lp.efficiency.security.active, LP)] : null,
      noteRich: lp ? R`${graded.length ? R`Graded on unseen data: ${graded}. ` : null}${lp.efficiency.security.awaiting_approval.length ? R`${N(lp.efficiency.security.awaiting_approval.length, derived(LP, "count of efficiency.security.awaiting_approval"))} waiting for you, not counted.` : "None waiting for you."}` : ["Could not load the improvement record."], tone: lp && lp.efficiency.security.active ? "green" : "amber", source: "GET /v1/loop (committed record)" }),
    card({ id: "caught", label: "Missed before, caught now", plain: "Bugs an engine used to miss that it now catches after an approved change.", valueRich: null,
      noteRich: ["No API serves a before-and-after comparison, so this is not shown. It would need the calibration results (saved in the repository, not served)."], tone: "grey", source: "none: not served by the API" }),
  ];
}
export function scoreboardView(i: PipelineInputs, skip: string[] = []): HTMLElement {
  return h("section", { class: "score", "aria-label": "Scoreboard" }, ...scoreboard(i).filter((c) => !skip.includes(c.id)).map((c) => h("div", { class: `score-card tone-${c.tone}`, "data-score": c.id, title: c.source },
    h("span", { class: "score-l" }, c.label), c.valueRich === null ? h("strong", { class: "score-v is-none" }, "Not measured yet") : h("strong", { class: "score-v" }, ...nodes(c.valueRich)), h("span", { class: "small score-p" }, ...explain(c.plain)), h("span", { class: "small muted" }, ...nodes(c.noteRich, explain)))));
}

/* no-source-scan: off · rightNow, rightNowView and needsYouView are the Mission page's, outside #8.1 part 2 (Brain, Loop, readiness) */// ------------------------------------------------------------------------------------------------ right now / needs you
export function rightNow(model: PipelineModel, lp: LoopData | null): string {
  const running = model.stages.filter((x) => x.running);
  const owner = (lp?.priorities ?? []).filter((x) => /owner/i.test(x.blocked_by ?? "")).length;
  if (running.length) return `Running now: ${running.map((x) => `${x.name} (${x.now.replace(/\.$/, "")})`).join("; ")}.`;
  const unknown = model.stages.filter((x) => x.status === "unknown").length;
  return `Nothing is running right now.${owner ? ` The system is waiting for you on ${plural(owner, "decision")}.` : ""}${unknown ? ` ${plural(unknown, "step")} could not be read.` : ""}`;
}
export function rightNowView(model: PipelineModel, lp: LoopData | null): HTMLElement {
  return h("section", { class: "panel now-box", "aria-live": "polite" }, h("h2", {}, "Right now"), h("p", { class: "now-line" }, rightNow(model, lp)));
}
/* no-source-scan: on */
export interface Ask { question: string; why: string; waitingOn: string }
/** Owner decisions as plain questions. Display only: this page cannot record a decision. */
export function asks(lp: LoopData | null): Ask[] {
  if (!lp) return [];
  const out: Ask[] = lp.priorities.filter((x) => /owner/i.test(x.blocked_by ?? "")).map((x) => {
    const t = x.title; const ap = /^Approve (.+)$/i.exec(t); const dec = /^Owner decision on (.+)$/i.exec(t);
    return { question: ap ? `Do you approve ${ap[1]}?` : dec ? `Should “${dec[1]}” go live?` : `Do you approve: ${t}?`, why: x.why, waitingOn: x.blocked_by ?? "owner approval" };
  });
  for (const id of lp.efficiency.security.awaiting_approval) { // an awaiting change already asked about (by id or by candidate name) is not asked twice
    const keys = [id, lp.improvements.find((x) => x.id === id)?.candidate].filter((k): k is string => !!k && k.length > 3);
    if (!out.some((a) => keys.some((k) => a.question.includes(k) || a.why.includes(k)))) out.push({ question: `Should ${lp.improvements.find((x) => x.id === id)?.title ?? id} go live?`, why: "It passed its test and waits for your approval.", waitingOn: "owner approval" });
  }
  return out;
}
/* no-source-scan: off · needsYouView is the Mission page's, outside #8.1 part 2 */
export function needsYouView(lp: LoopData | null): HTMLElement {
  const list = asks(lp);
  return h("section", { class: "panel needs-box" }, h("h2", {}, "Needs you"),
    !lp ? h("p", { class: "muted" }, "Could not load the decision list.")
      : list.length ? h("ol", { class: "needs-list" }, ...list.map((a) => h("li", {}, h("strong", {}, ...explain(a.question)), h("p", { class: "small" }, ...explain(a.why)), h("p", { class: "small muted" }, `Waiting on: ${a.waitingOn}.`)))) : h("p", { class: "muted" }, "Nothing is waiting for you."),
    list.length ? h("p", { class: "small muted" }, "This page only shows the question. Tell Claude your answer; nothing here records a decision.") : null);
}
/* no-source-scan: on */
// ------------------------------------------------------------------------------------------------ experiments
const RESULT: Record<string, [string, Tone]> = { pass: ["Passed its test", "green"], fail: ["Failed its test", "red"] };
export function experimentResult(x: LoopImprovement): [string, Tone] {
  if (x.state === "awaiting_human_approval") return ["Passed its test; waiting for you", "violet"];
  if (x.state === "blocked") return ["Blocked: can't be tested yet", "amber"];
  if (x.verdict && RESULT[x.verdict]) return RESULT[x.verdict]!;
  return [x.verdict ? x.verdict : "Not tested yet", "grey"];
}
export function experimentWhy(x: LoopImprovement): string { return x.notes[0] ?? x.blocked_by ?? x.history.at(-1)?.note ?? x.problem; }
export function experimentsView(lp: LoopData | null): HTMLElement {
  if (!lp) return h("p", { class: "muted" }, "Could not load the experiments.");
  const src = live("GET /v1/loop", lp);
  const list = [...lp.improvements].sort((a, b) => (b.history.at(-1)?.at ?? "").localeCompare(a.history.at(-1)?.at ?? ""));
  if (!list.length) return h("p", { class: "muted" }, "No experiments recorded.");
  return h("ul", { class: "exp-list" }, ...list.map((x) => { const [res, tone] = experimentResult(x);
    return h("li", { class: `exp tone-${tone}`, "data-exp": x.id },
      h("p", { class: "exp-line" }, h("span", { class: "exp-k" }, "Tried "), h("strong", {}, recText(explain(x.title), src)), " ", h("small", { class: "code-tag", "data-ident": "" }, x.id)),
      h("p", { class: "exp-line" }, h("span", { class: "exp-k" }, "Result "), h("span", { class: `badge tone-${tone}` }, res), x.sentinel ? h("span", { class: "small muted" }, " Independent review: ", recText(verdictText(x.sentinel.verdict), src)) : null, x.security_capability ? null : h("span", { class: "small muted" }, " (not a bug-finding change)")),
      h("p", { class: "exp-line small" }, h("span", { class: "exp-k" }, "Why "), recText(explain(experimentWhy(x)), src)));
  }));
}
