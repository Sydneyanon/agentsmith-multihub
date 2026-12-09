import type { Counts, HuntLiveData, HuntStage, LiveRun } from "./live-hunt.js";
import { armRows, utcDate, utcTime, type MissStage, type ResultRun, type ResultsData, type RuleItem } from "./view-results.js";

/**
 * The hunt film's model (pure, tested): which door is which worker stage, the doors' states from the live record, the failing step from
 * graded nights, and the replay timeline from the latest results row. Every name and number the film shows comes out of these functions,
 * and each one comes from a record (GET /v1/hunts/live or GET /v1/hunts/results); where the record holds nothing, nothing is shown.
 *
 * Stage-to-door mapping (the worker's progress stages, apps/api/src/bounties/hunt-progress.ts HUNT_STAGES, onto the eight doors):
 *   Choose   ← pick, prepare     (picking the target and getting its code ready)
 *   Search   ← hunt, chain       (reading the code file after file; chaining leads is still searching)
 *   Prove    ← prove, harm       (writing the test that shows the loss; measuring the loss)
 *   Check    ← gate              (each proof read again before it counts)
 *   Lock in  ← seal              (answers sealed and time-stamped)
 *   Mark     ← grade             (matched against the published answers)
 *   Learn    ← learn             (each missed bug traced to the step that lost it)
 *   Adjust   ← (no stage)        the worker posts no progress stage for it, so in the live film its door is never lit; the replay shows
 *                                the rule queue and the side-by-side rules (arms) from the results row.
 *   done, stopped                end the run: GET /v1/hunts/live then shows no running run, and the film rests.
 */
export const DOORS = [
  { key: "choose", label: "Choose", stages: ["pick", "prepare"] },
  { key: "search", label: "Search", stages: ["hunt", "chain"] },
  { key: "prove", label: "Prove", stages: ["prove", "harm"] },
  { key: "check", label: "Check", stages: ["gate"] },
  { key: "lock", label: "Lock in", stages: ["seal"] },
  { key: "mark", label: "Mark", stages: ["grade"] },
  { key: "learn", label: "Learn", stages: ["learn"] },
  { key: "adjust", label: "Adjust", stages: [] },
] as const satisfies ReadonlyArray<{ key: string; label: string; stages: readonly HuntStage[] }>;
export type DoorKey = (typeof DOORS)[number]["key"];
export const doorIndex = (key: DoorKey): number => DOORS.findIndex((d) => d.key === key);

/** the door a worker stage belongs to; -1 for done, stopped or anything unknown */
export function doorOfStage(stage: string): number {
  return DOORS.findIndex((d) => (d.stages as readonly string[]).includes(stage));
}

export type DoorState = "done" | "run" | "wait";
/**
 * Each door from the live record: the door of the latest stage is running; an earlier door is done only when the run posted an event in
 * one of its stages (an earlier door with no event is shown as not reached, never as done); later doors are not reached. No run (or a
 * stage that is no door): every door not reached.
 */
export function liveDoors(run: Pick<LiveRun, "stage" | "stages"> | null): DoorState[] {
  const cur = run ? doorOfStage(run.stage) : -1;
  return DOORS.map((d, i) => {
    if (cur < 0 || i > cur) return "wait";
    if (i === cur) return "run";
    return run!.stages.some((s) => (d.stages as readonly string[]).includes(s.stage)) ? "done" : "wait";
  });
}

// ------------------------------------------------------------------------------------------------ the failing step
/** which door lost the bugs of each miss stage; "caught" is not a loss */
export const LOSS_DOOR: Readonly<Partial<Record<MissStage, DoorKey>>> = {
  stone_unturned: "search", examined_not_suspected: "search",
  suspected_dropped: "prove", claimed_not_proven: "prove",
  proven_judged_out: "check", false_in_list: "check",
};
/** plain words for each miss stage (the worker's own labels are not shown: they may use the hunt's jargon) */
export const MISS_PLAIN: Readonly<Record<MissStage, string>> = {
  stone_unturned: "Never looked at", examined_not_suspected: "Looked at, not suspected", suspected_dropped: "Suspected, then dropped",
  claimed_not_proven: "Claimed, never proved", proven_judged_out: "Proved, then thrown out", caught: "Found", false_in_list: "Wrong answers we kept",
};
export const FAIL_NIGHTS = 7;
export const FAIL_MIN_BUGS = 3;
export interface Failing { door: number; key: DoorKey; label: string; bugs: number; nights: number; hitNights: number }
type MissNight = { sealed_at: string; graded_at: string | null; miss_breakdown?: Array<{ stage: MissStage; bugs: number }> | null };
/**
 * The failing step. Over the last FAIL_NIGHTS graded nights that carry a miss breakdown (newest by sealed time), each loss stage's bugs are
 * added to its door (LOSS_DOOR). The door with the most lost bugs is failing when it lost at least FAIL_MIN_BUGS and no other door lost as
 * many (a tie flags no door). No such night: no door is failing. `hitNights` is how many of those nights the door lost at least one bug.
 */
export function failingStep(nights: MissNight[]): Failing | null {
  const used = nights.filter((n) => n.graded_at && n.miss_breakdown?.length).sort((a, b) => b.sealed_at.localeCompare(a.sealed_at)).slice(0, FAIL_NIGHTS);
  if (!used.length) return null;
  const bugs = new Map<DoorKey, number>(); const hits = new Map<DoorKey, number>();
  for (const n of used) {
    const lostHere = new Set<DoorKey>();
    for (const m of n.miss_breakdown!) { const door = LOSS_DOOR[m.stage]; if (!door || !(m.bugs > 0)) continue; bugs.set(door, (bugs.get(door) ?? 0) + m.bugs); lostHere.add(door); }
    for (const door of lostHere) hits.set(door, (hits.get(door) ?? 0) + 1);
  }
  const ranked = [...bugs.entries()].sort((a, b) => b[1] - a[1]);
  const top = ranked[0];
  if (!top || top[1] < FAIL_MIN_BUGS || (ranked[1] && ranked[1][1] === top[1])) return null;
  const door = doorIndex(top[0]);
  return { door, key: top[0], label: DOORS[door]!.label, bugs: top[1], nights: used.length, hitNights: hits.get(top[0]) ?? 0 };
}
/**
 * The nights the failing step is read from: the results feed's nights, each with its miss breakdown. A server that does not send a night's
 * breakdown yet still has the latest run's own breakdown, which is merged in by run key.
 */
export function missNights(d: Pick<ResultsData, "latest" | "nights">): MissNight[] {
  const out: MissNight[] = d.nights.map((n) => ({ sealed_at: n.sealed_at, graded_at: n.graded_at, miss_breakdown: (n as { miss_breakdown?: MissNight["miss_breakdown"] }).miss_breakdown ?? null }));
  const l = d.latest;
  if (l) {
    const i = d.nights.findIndex((n) => n.run_key === l.run_key);
    const own: MissNight = { sealed_at: l.sealed_at, graded_at: l.graded_at, miss_breakdown: l.miss_breakdown ?? null };
    if (i < 0) out.push(own); else if (!out[i]!.miss_breakdown?.length) out[i] = own;
  }
  return out;
}
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** the one-sentence alarm */
export const alarmText = (f: Failing): string =>
  `${f.label} is the failing step: it lost ${plural(f.bugs, "bug")} over the last ${plural(f.nights, "graded night")}.`;

// ------------------------------------------------------------------------------------------------ the live film
/** a file name in a progress message ("Reading Vault.sol" → "Vault.sol"); null when there is none */
const FILE_RE = /(?:^|[\s(/'"`:])((?:[A-Za-z0-9_.-]+\/)*([A-Za-z_][A-Za-z0-9_-]{0,80}\.(?:sol|vy|rs|move|cairo|go|ts|js|py|huff|yul|fe|nr|circom|func|tact)))(?=$|[\s),.;:'"`])/;
export function fileFromMessage(message: string): string | null { const m = FILE_RE.exec(message); return m ? m[2]! : null; }
/** a function name in a progress message ("checking liquidate()" → "liquidate()"); null when there is none */
const FN_RE = /(?:^|[\s.(:'"`])([A-Za-z_][A-Za-z0-9_]{1,60})\(\)/;
export function functionFromMessage(message: string): string | null { const m = FN_RE.exec(message); return m ? `${m[1]}()` : null; }

export interface LiveFacts {
  target: string; platform: string; practice: boolean; door: number; stale: boolean;
  /** only from the newest Search event; never the rest of the message */
  file: string | null; fn: string | null;
  filesDone: number | null; filesTotal: number | null;
  /** counts only from a practice run: a live run's claims are never shown, not even as counts */
  counts: Counts;
}
export function liveFacts(run: LiveRun): LiveFacts {
  const door = doorOfStage(run.stage);
  const search = DOORS[doorIndex("search")]!.stages as readonly string[];
  const last = door === doorIndex("search") ? [...run.events].reverse().find((e) => search.includes(e.stage)) ?? null : null;
  const total = run.files_total !== null && run.files_total > 0 ? run.files_total : null;
  return { target: run.target, platform: run.platform, practice: run.mode === "practice", door, stale: run.stale,
    file: last ? fileFromMessage(last.message) : null, fn: last ? functionFromMessage(last.message) : null,
    filesDone: total === null ? null : Math.min(run.files_done ?? 0, total), filesTotal: total, counts: run.mode === "practice" ? { ...run.counts } : {} };
}

const stepHead = (door: number) => `Step ${door + 1} of 8: ${DOORS[door]!.label.toLowerCase()}.`;
/** the subtitle while the camera is behind the running door */
export function liveSubtitle(f: LiveFacts, failing: Failing | null): string {
  const head = stepHead(f.door);
  const alarm = failing && failing.door === f.door ? ` ${alarmText(failing)}` : "";
  switch (DOORS[f.door]?.key) {
    case "choose": return `${head} Tonight's target: ${f.target}.${alarm}`;
    case "search": {
      const what = f.file ?? f.fn;
      const files = f.filesTotal !== null ? ` File ${f.filesDone} of ${f.filesTotal}` : "";
      if (files) return `${head}${files}${what ? `: ${what}` : ""}.${alarm}`;
      return `${head} ${what ? `Reading ${what}.` : "Reading the code, file after file."}${alarm}`;
    }
    case "prove": return `${head} ${f.counts.proven !== undefined ? `${plural(f.counts.proven, "answer")} proved so far.` : "Writing tests that show the money lost."}${alarm}`;
    case "check": return `${head} Every proof is read again before it counts.${alarm}`;
    case "lock": return `${head} Sealing our answers before the real ones are opened.${alarm}`;
    case "mark": return `${head} Matching our answers against the published ones.${alarm}`;
    case "learn": return `${head} Tracing each missed bug to the step that lost it.${alarm}`;
    default: return `${head}${alarm}`;
  }
}

/** the subtitle at rest: no hunt running (and the next one, when the worker posted it) */
export function restSubtitle(d: Pick<HuntLiveData, "next_run_at"> | null, when: (iso: string) => string): string {
  return `No hunt running.${d?.next_run_at ? ` Next hunt: ${when(d.next_run_at)}.` : ""}`;
}

// ------------------------------------------------------------------------------------------------ the replay
/** the scene lengths in seconds (with the walk, dive and exit around each, the whole replay is about 90 seconds) */
export const SCENE_SECONDS = [5.5, 13.5, 7.5, 8, 5.5, 7.5, 6.5, 7] as const;
export const TRAV = 2; export const DIVE = 1; export const OUT = 0.8;
export interface Beat { at: number; text: string; bad?: boolean }
export interface Chapter { door: number; start: number; dur: number; beats: Beat[] }
export interface MissBar { stage: MissStage; label: string; bugs: number; door: DoorKey | null }
export interface ReplayFacts {
  target: string; platform: string; kind: string; practice: boolean; sealed_at: string;
  answers: number; sure: number; likely: number; hunches: number; harmStated: number | null;
  graded: boolean; gradeDue: string | null; found: number | null; judged: number | null;
  coverage: { looked: number; total: number; never: number } | null;
  /** loss stages and caught, in stage order; null when the run carries no breakdown */
  misses: MissBar[] | null;
  /** the current rules against the best other rules on the same code, only when both are graded */
  arms: { now: number; best: { label: string; found: number } } | null;
  rules: Array<{ label: string; status: string }>;
}
const KIND_PLAIN: Record<ResultRun["kind"], string> = { past: "a past contest", shadow: "a shadow run", holdout: "a held-out contest", hack_replay: "a replay of a real hack", live: "a live bounty" };
const RULE_PLAIN: Record<RuleItem["status"], string> = { testing: "being tested", waiting: "waiting", needs_owner: "needs your word" };
const MISS_ORDER: MissStage[] = ["stone_unturned", "examined_not_suspected", "suspected_dropped", "claimed_not_proven", "proven_judged_out", "false_in_list", "caught"];

/** What the replay may show from one results row. Claims are never read: not their titles, not their text, for any mode. */
export function replayFacts(run: ResultRun, ruleQueue: RuleItem[]): ReplayFacts {
  const graded = !!run.graded_at && run.judged_total !== null && run.caught_total !== null;
  const rows = armRows(run);
  const cur = rows.find((r) => r.current)?.score ?? null;
  const others = rows.filter((r) => !r.current && r.score).sort((a, b) => b.score!.caught - a.score!.caught);
  const best = others[0];
  const misses = run.miss_breakdown?.length ? [...run.miss_breakdown].filter((m) => MISS_ORDER.includes(m.stage)).sort((a, b) => MISS_ORDER.indexOf(a.stage) - MISS_ORDER.indexOf(b.stage))
    .map((m) => ({ stage: m.stage, label: MISS_PLAIN[m.stage], bugs: m.bugs, door: LOSS_DOOR[m.stage] ?? null })) : null;
  const queue = run.rule_queue ?? ruleQueue;
  return {
    target: run.target, platform: run.platform, kind: KIND_PLAIN[run.kind] ?? "a hunt", practice: run.mode === "practice", sealed_at: run.sealed_at,
    answers: run.claims_total, sure: run.lists.CERTAIN.count, likely: run.lists.PROBABLE.count, hunches: run.lists.LEADS.count, harmStated: run.harm_stated,
    graded, gradeDue: run.grade_due, found: graded ? run.caught_total : null, judged: graded ? run.judged_total : null,
    coverage: run.coverage ? { looked: run.coverage.turned, total: run.coverage.stones, never: run.coverage.unturned_value } : null,
    misses: graded ? misses : null,
    arms: cur && best ? { now: cur.caught, best: { label: best.label, found: best.score!.caught } } : null,
    rules: queue.slice(0, 3).map((q) => ({ label: q.label, status: RULE_PLAIN[q.status] ?? q.status })),
  };
}

/** the subtitle lines of each scene, from the facts only */
export function chapterBeats(door: number, f: ReplayFacts, failing: Failing | null): Beat[] {
  const fail = failing && failing.door === door ? failing : null;
  const notGraded = `Not graded yet, so this night has no score.${f.gradeDue ? ` Grade due ${utcDate(f.gradeDue)}.` : ""}`;
  const out: Beat[] = [];
  switch (DOORS[door]!.key) {
    case "choose": out.push({ at: 0, text: "Choosing a target." }, { at: 3.4, text: `Target: ${f.target} on ${f.platform}, ${f.kind}${f.practice ? ", for practice" : ""}.` }); break;
    case "search": out.push({ at: 0, text: "Searching the whole target for the next file to read." },
      { at: 3.6, text: f.coverage ? `Functions looked at: ${f.coverage.looked} of ${f.coverage.total}.` : "Inside a file. Each line on the floor is one function." });
      if (f.coverage && f.coverage.never > 0) out.push({ at: 9, text: `${plural(f.coverage.never, "function")} never looked at.` }); break;
    case "prove": out.push({ at: 0, text: "A hunch counts for nothing until a test shows the money lost." },
      { at: 5.4, text: `${plural(f.answers, "answer")} written${f.harmStated !== null ? `; ${f.harmStated} state the loss in numbers` : ""}.` }); break;
    case "check": out.push({ at: 0, text: "Every answer is read again before it counts." },
      { at: 3.4, text: `Sorted: ${f.sure} sure, ${f.likely} likely, ${plural(f.hunches, "hunch", "hunches")}.` }); break;
    case "lock": out.push({ at: 0, text: "Our answers are sealed before anyone opens the real ones." }, { at: 3.3, text: `Sealed ${utcTime(f.sealed_at)}. Nobody can change them now.` }); break;
    case "mark": out.push(...(f.graded ? [{ at: 0, text: "The real judged bugs are opened and matched against ours." }, { at: 4.6, text: `Found ${f.found} of ${f.judged} judged bugs.` }]
      : [{ at: 0, text: notGraded }])); break;
    case "learn": out.push(...(!f.graded ? [{ at: 0, text: notGraded }] : !f.misses ? [{ at: 0, text: "Where the missed bugs were lost was not recorded." }]
      : [{ at: 0, text: "Every missed bug is traced back to the step that lost it." }, ...(failing ? [{ at: 3.8, text: `Weakest step: ${failing.label.toLowerCase()}.`, bad: true }] : [])])); break;
    case "adjust": {
      if (f.arms) out.push({ at: 0, text: "Other rules ran side by side on the same code." }, { at: 3.6, text: `${f.arms.best.label}: ${f.arms.best.found} found. Our rules now: ${f.arms.now}.` });
      else if (f.rules.length) out.push({ at: 0, text: `Next rule change: ${f.rules[0]!.label} (${f.rules[0]!.status}).` });
      else out.push({ at: 0, text: "No rule changes recorded." });
      out.push({ at: 5.4, text: "Then it all starts again." }); break;
    }
  }
  if (fail) out.push({ at: Math.max(4.6, (out.at(-1)?.at ?? 0) + 1.2), text: alarmText(fail), bad: true });
  return out;
}

export interface Replay { chapters: Chapter[]; total: number; facts: ReplayFacts }
/** the replay timeline: eight chapters, each a walk, a dive, the scene and the way out, with the scene's subtitle beats */
export function buildReplay(run: ResultRun, ruleQueue: RuleItem[], failing: Failing | null): Replay {
  const facts = replayFacts(run, ruleQueue);
  let t = 0;
  const chapters = DOORS.map((_, door) => { const dur = SCENE_SECONDS[door]!; const c = { door, start: t, dur, beats: chapterBeats(door, facts, failing) }; t += TRAV + DIVE + dur + OUT; return c; });
  return { chapters, total: t, facts };
}
/** the beat showing at time u into a scene */
export function beatAt(beats: Beat[], u: number): Beat | null {
  let b: Beat | null = null; for (const x of beats) if (x.at <= u) b = x; return b;
}
