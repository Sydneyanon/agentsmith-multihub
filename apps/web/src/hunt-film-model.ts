import type { Counts, HuntLiveData, HuntStage, LiveRun } from "./live-hunt.js";
import { armRows, usd, utcDate, utcTime, type MissStage, type ResultRun, type ResultsData, type RuleItem } from "./view-results.js";
import type { SubmissionList, SubmissionStatus } from "./view-submissions.js";

/**
 * The hunt film's model (pure, tested): which door is which worker stage, the doors' states from the live record, the failing step from
 * graded nights, and the replay timelines from the results rows. Every name and number the film shows comes out of these functions,
 * and each one comes from a record (GET /v1/hunts/live, GET /v1/hunts/results or GET /v1/hunts/submissions); where the record holds
 * nothing, nothing is shown.
 *
 * TWO DOOR SETS, picked by the run's mode (practice | live), in the live view and in the replay alike:
 *   PRACTICE (past contests with published answers): Choose, Search, Prove, Check, Lock in, Mark, Learn, Adjust.
 *   REAL BOUNTY (mode "live": no published answers, so nothing to lock in or mark; the run ends with a package the owner sends himself,
 *   and the answer comes back by hand): Choose, Scope, Search, Prove, Check, Package, Reply, Learn.
 *
 * PRACTICE stage-to-door mapping (the worker's progress stages, apps/api/src/bounties/hunt-progress.ts HUNT_STAGES, onto the eight doors):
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

/**
 * REAL BOUNTY stage-to-door mapping. The worker posts the same progress stages in a live run (hunt-engine/AUTOPILOT.md, "Live progress"
 * and live steps L1-L5); a Record over every stage, so a new worker stage fails to compile here until it is given a door (or none):
 *   Choose   ← pick              (L1-L2: the ticked programme with the highest priority, from the live bounty list)
 *   Scope    ← prepare           (LIVE-READINESS steps 2-3: the programme's page read for scope, exclusions and known issues, and the
 *                                 code in scope pinned before any is read; the worker posts no separate scope stage, so Scope lights
 *                                 while the live run prepares. The per-claim "already known, paid at all" test runs inside Check.)
 *   Search   ← hunt, chain       (L3, as steps 4)
 *   Prove    ← prove, harm       (L3: tests against a local copy of the chain at a fixed block; nothing is sent to a live network)
 *   Check    ← gate              (L3: breach check and the two judges)
 *   Package  ← seal              (steps 5 and 5b, L4: sorted and sealed, then each CERTAIN claim written up as a package and posted to
 *                                 the hub's private Submissions list; the worker posts both under "seal")
 *   Reply    ← (no stage)        L5: the owner sends it himself and records the answer by hand. No run is running then, so in the live
 *                                 view this door never lights; the replay shows it from the Submissions list (days waiting, the word).
 *   Learn    ← learn, grade      (step 1b and 7: closed outcomes come back as the live run's grade and become lessons. Nothing in the
 *                                 live steps posts these inside the live run itself, so in practice this door may never light live.)
 *   done, stopped                end the run, as in practice.
 */
export const LIVE_STAGE_DOOR = {
  pick: "choose", prepare: "scope", hunt: "search", chain: "search", prove: "prove", harm: "prove", gate: "check", seal: "package",
  grade: "learn", learn: "learn", done: null, stopped: null,
} as const satisfies Readonly<Record<HuntStage, string | null>>;
const LIVE_DOOR_LIST = [
  ["choose", "Choose"], ["scope", "Scope"], ["search", "Search"], ["prove", "Prove"], ["check", "Check"], ["package", "Package"], ["reply", "Reply"], ["learn", "Learn"],
] as const;
export type LiveDoorKey = (typeof LIVE_DOOR_LIST)[number][0];
// every door the stage map names is a live door (a typo in the map fails to compile)
const _liveKeys: ReadonlyArray<LiveDoorKey | null> = Object.values(LIVE_STAGE_DOOR); void _liveKeys;
export const LIVE_DOORS: ReadonlyArray<{ key: LiveDoorKey; label: string; stages: readonly HuntStage[] }> = LIVE_DOOR_LIST.map(([key, label]) =>
  ({ key, label, stages: (Object.keys(LIVE_STAGE_DOOR) as HuntStage[]).filter((s) => LIVE_STAGE_DOOR[s] === key) }));

export type DoorSet = "practice" | "live";
export interface Door { key: string; label: string; stages: readonly string[] }
/** the door set of a run's mode: a live run is a real bounty */
export const setOfMode = (mode: string | null | undefined): DoorSet => (mode === "live" ? "live" : "practice");
export const doorsOf = (set: DoorSet): readonly Door[] => (set === "live" ? LIVE_DOORS : DOORS);
/** the plain title of each set, for the top bar */
export const SET_TITLE: Record<DoorSet, string> = { practice: "Practice run", live: "Real bounty" };

/** the door a worker stage belongs to in a door set; -1 for done, stopped or anything unknown */
export function doorOfStage(stage: string, set: DoorSet = "practice"): number {
  return doorsOf(set).findIndex((d) => d.stages.includes(stage));
}

export type DoorState = "done" | "run" | "wait";
/**
 * Each door from the live record, in the run's own door set: the door of the latest stage is running; an earlier door is done only when
 * the run posted an event in one of its stages (an earlier door with no event is shown as not reached, never as done); later doors are
 * not reached. No run (or a stage that is no door): every door not reached.
 */
export function liveDoors(run: (Pick<LiveRun, "stage" | "stages"> & { mode?: LiveRun["mode"] }) | null): DoorState[] {
  const doors = doorsOf(setOfMode(run?.mode));
  const cur = run ? doorOfStage(run.stage, setOfMode(run.mode)) : -1;
  return doors.map((d, i) => {
    if (cur < 0 || i > cur) return "wait";
    if (i === cur) return "run";
    return run!.stages.some((s) => d.stages.includes(s.stage)) ? "done" : "wait";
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
 * breakdown yet still has the latest run's own breakdown (and the newest practice run's), which is merged in by run key.
 */
export function missNights(d: Pick<ResultsData, "latest" | "nights"> & Pick<Partial<ResultsData>, "latest_by_mode">): MissNight[] {
  const out: MissNight[] = d.nights.map((n) => ({ sealed_at: n.sealed_at, graded_at: n.graded_at, miss_breakdown: (n as { miss_breakdown?: MissNight["miss_breakdown"] }).miss_breakdown ?? null }));
  // the latest row, and the newest practice row when a real bounty is newer (a real bounty carries no breakdown)
  for (const l of [d.latest, d.latest_by_mode?.practice ?? null]) {
    if (!l || (l !== d.latest && l.run_key === d.latest?.run_key)) continue;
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
  target: string; platform: string; practice: boolean; set: DoorSet; door: number; stale: boolean;
  /** only from the newest Search event of a PRACTICE run; never the rest of the message, never for a real bounty */
  file: string | null; fn: string | null;
  filesDone: number | null; filesTotal: number | null;
  /** counts only from a practice run: a live run's claims are never shown, not even as counts */
  counts: Counts;
}
/**
 * What the live view may show of a running run. A REAL BOUNTY run keeps only its programme name and its step: no file, no function, no
 * file count and no claim count (what is being read on a live system is finding detail).
 */
export function liveFacts(run: LiveRun): LiveFacts {
  const set = setOfMode(run.mode); const practice = set === "practice";
  const door = doorOfStage(run.stage, set);
  const search = DOORS[doorIndex("search")]!.stages as readonly string[];
  const last = practice && door === doorIndex("search") ? [...run.events].reverse().find((e) => search.includes(e.stage)) ?? null : null;
  const total = practice && run.files_total !== null && run.files_total > 0 ? run.files_total : null;
  return { target: run.target, platform: practice ? run.platform : "", practice, set, door, stale: run.stale,
    file: last ? fileFromMessage(last.message) : null, fn: last ? functionFromMessage(last.message) : null,
    filesDone: total === null ? null : Math.min(run.files_done ?? 0, total), filesTotal: total, counts: practice ? { ...run.counts } : {} };
}

export const stepHead = (door: number, set: DoorSet = "practice") => `Step ${door + 1} of 8: ${doorsOf(set)[door]!.label.toLowerCase()}.`;
/** the subtitle while the camera is behind the running door; a real bounty's door set has no failing step (that is graded practice) */
export function liveSubtitle(f: LiveFacts, failing: Failing | null, pack: PackFacts | null = null): string {
  const head = stepHead(f.door, f.set);
  if (f.set === "live") {
    switch (LIVE_DOORS[f.door]?.key) {
      case "choose": return `${head} Programme: ${f.target}, from the live bounty list.`;
      case "scope": return `${head} Checking the rules: is the code in scope, is the bug type paid, is it known already?`;
      case "search": return `${head} Reading the code, file after file.`;
      case "prove": return `${head} Testing each hunch on a copy of the live chain.`;
      case "check": return `${head} Two judges read each proof alone; it goes on only if both agree.`;
      case "package": return `${head} ${pack && pack.total > 0 ? `${plural(pack.total, "report")} packaged for you so far.` : "Writing up the report, ready for you to send."}`;
      case "learn": return `${head} Reading the answers and taking the lesson.`;
      default: return head;
    }
  }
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
    case "check": return `${head} Two judges read each proof alone; it counts only if both agree.${alarm}`;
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
  /** proved bugs the two judges threw out that night (miss breakdown proven_judged_out); null unless graded with a breakdown */
  thrownOut: number | null;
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
    thrownOut: graded && misses ? misses.filter((m) => m.stage === "proven_judged_out").reduce((a, m) => a + m.bugs, 0) : null,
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
    case "check": out.push({ at: 0, text: "Two judges read each proof, each on their own. It counts only if both agree." },
      { at: 3.4, text: `Sorted: ${f.sure} sure, ${f.likely} likely, ${plural(f.hunches, "hunch", "hunches")}.` });
      if (f.thrownOut) out.push({ at: 5.2, text: `${plural(f.thrownOut, "proved bug")} thrown out here that night.`, bad: true }); break;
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

export interface PracticeReplay { set: "practice"; name: string; sealed_at: string; chapters: Chapter[]; total: number; facts: ReplayFacts }
export interface LiveReplay { set: "live"; name: string; sealed_at: string; chapters: Chapter[]; total: number; live: LiveReplayFacts }
export type Replay = PracticeReplay | LiveReplay;
const timeline = (secs: readonly number[], beats: (door: number) => Beat[]): { chapters: Chapter[]; total: number } => {
  let t = 0;
  const chapters = secs.map((dur, door) => { const c = { door, start: t, dur, beats: beats(door) }; t += TRAV + DIVE + dur + OUT; return c; });
  return { chapters, total: t };
};
/** the practice replay timeline: eight chapters, each a walk, a dive, the scene and the way out, with the scene's subtitle beats */
export function buildReplay(run: ResultRun, ruleQueue: RuleItem[], failing: Failing | null): PracticeReplay {
  const facts = replayFacts(run, ruleQueue);
  return { set: "practice", name: run.target, sealed_at: run.sealed_at, ...timeline(SCENE_SECONDS, (door) => chapterBeats(door, facts, failing)), facts };
}

// ------------------------------------------------------------------------------------------------ the real bounty: packages and replies
/**
 * The packages of one real-bounty run, from the owner-only Submissions list (GET /v1/hunts/submissions), matched by run key. Only these
 * fields are read from a row: status, days waiting, the paid amount (of a paid row) and whether the lesson was taken. Never the title,
 * the summary, the programme's text, the bug class, the amount at risk, the platform reference or a reason.
 */
export interface PackRow { status: SubmissionStatus; days: number | null; paid: number | null; lesson: boolean }
export interface PackFacts { total: number; ready: number; waiting: number; closed: number; replied: number; lessons: number; longestWait: number | null; paidTotal: number; rows: PackRow[] }
/** a recorded answer opens the Reply door; ready and sent (no answer yet) keep it shut */
export const REPLIED: readonly SubmissionStatus[] = ["more_info", "paid", "duplicate", "rejected"];
export const OUTCOME_WORD: Record<SubmissionStatus, string> = {
  ready: "Ready to send", sent: "Sent", more_info: "More information asked", paid: "Paid", duplicate: "Duplicate", rejected: "Rejected", not_sending: "Not sent",
};
/** null when the list could not be read (or is not installed): the film then says so, and never guesses */
export function packFacts(list: Pick<SubmissionList, "installed" | "items"> | null, runKey: string): PackFacts | null {
  if (!list || list.installed === false || !Array.isArray(list.items)) return null;
  const rows: PackRow[] = list.items.filter((r) => r.run_key === runKey).map((r) => ({
    status: r.status, days: typeof r.days_waiting === "number" ? r.days_waiting : null, paid: r.status === "paid" && typeof r.paid_usd === "number" ? r.paid_usd : null, lesson: !!r.extracted_at }));
  const n = (f: (r: PackRow) => boolean) => rows.filter(f).length;
  const waits = rows.filter((r) => r.status === "sent" || r.status === "more_info").map((r) => r.days).filter((d): d is number => d !== null);
  return { total: rows.length, ready: n((r) => r.status === "ready"), waiting: n((r) => r.status === "sent" || r.status === "more_info"),
    closed: n((r) => ["paid", "duplicate", "rejected", "not_sending"].includes(r.status)), replied: n((r) => REPLIED.includes(r.status)), lessons: n((r) => r.lesson),
    longestWait: waits.length ? Math.max(...waits) : null, paidTotal: Math.round(rows.reduce((a, r) => a + (r.paid ?? 0), 0) * 100) / 100, rows };
}
const dayWord = (d: number) => (d === 0 ? "less than a day" : plural(d, "day"));
/** the reply in one plain line: the recorded words, the paid amount, and how long the rest have waited */
export function replyLine(p: PackFacts): string {
  if (p.total === 0) return "Nothing was sent, so there is no reply to wait for.";
  const c = (s: SubmissionStatus) => p.rows.filter((r) => r.status === s).length;
  if (p.replied === 0 && c("not_sending") === 0) {
    if (p.waiting > 0) return p.longestWait !== null ? `Sent. Waiting ${dayWord(p.longestWait)} for an answer.` : "Sent. Waiting for an answer; the days are not recorded.";
    const readyDays = p.rows.map((r) => r.days).filter((d): d is number => d !== null);
    return `Not sent yet.${readyDays.length ? ` Ready for ${dayWord(Math.max(...readyDays))}.` : ""}`;
  }
  if (p.total === 1) { const r = p.rows[0]!; return r.status === "paid" ? (r.paid !== null ? `Paid ${usd(r.paid)}.` : "Paid; the amount is not recorded.") : `${OUTCOME_WORD[r.status]}.`; }
  const parts: string[] = [];
  if (c("paid")) parts.push(`${c("paid")} paid (${usd(p.paidTotal)})`);
  for (const [s, w] of [["duplicate", "duplicate"], ["rejected", "rejected"], ["more_info", "asked for more information"], ["not_sending", "not sent"]] as const) if (c(s)) parts.push(`${c(s)} ${w}`);
  if (c("sent")) parts.push(`${c("sent")} waiting${p.longestWait !== null ? ` ${dayWord(p.longestWait)}` : ""}`);
  if (c("ready")) parts.push(`${c("ready")} not sent yet`);
  return `${parts.join(", ")}.`;
}

export interface LiveReplayFacts { programme: string; sealed_at: string; pack: PackFacts | null }
/** the real-bounty scene lengths in seconds (about 90 with the walks, dives and exits, like the practice replay) */
export const LIVE_SCENE_SECONDS = [5.5, 8, 7.5, 7, 8, 7.5, 9, 7.5] as const;
/** the real-bounty subtitle lines: programme name, step, package counts, days waiting, the recorded word and the paid amount only */
export function liveChapterBeats(door: number, f: LiveReplayFacts): Beat[] {
  const p = f.pack;
  switch (LIVE_DOORS[door]!.key) {
    case "choose": return [{ at: 0, text: "Choosing a programme from the live bounty list." }, { at: 3.4, text: `Programme: ${f.programme}.` }];
    case "scope": return [{ at: 0, text: "Checking the rules: is the code in scope, is the bug type paid, is it known already?" }, { at: 4.4, text: "The answers stay in the private report; the film does not show them." }];
    case "search": return [{ at: 0, text: "Reading the code, file after file." }, { at: 3.8, text: "For a real bounty the film does not show which files." }];
    case "prove": return [{ at: 0, text: "Each hunch is tested on a copy of the live chain." }, { at: 3.8, text: "Nothing is ever sent to the real chain." }];
    case "check": return [{ at: 0, text: "Two judges read each proof, each on their own." }, { at: 3.6, text: "It goes on only if both agree. For a real bounty the counts stay private." }];
    case "package": {
      if (!p) return [{ at: 0, text: "The packages could not be read, so the film cannot show them." }];
      if (p.total === 0) return [{ at: 0, text: "No report from this run is on record." }];
      const now = [p.ready ? `${p.ready} ready to send` : null, p.waiting ? `${p.waiting} sent and waiting` : null, p.closed ? `${p.closed} closed` : null].filter(Boolean).join(", ");
      return [{ at: 0, text: "The report is written up, ready to send. Only you see it." }, { at: 3.4, text: `${plural(p.total, "report")} packaged. Now: ${now}.` }];
    }
    case "reply": {
      if (!p) return [{ at: 0, text: "The replies could not be read, so the film cannot show them." }];
      return [{ at: 0, text: p.total ? "You send it yourself. The answer comes back by hand." : "No report was packaged." }, { at: 3.6, text: replyLine(p), bad: p.rows.some((r) => r.status === "rejected") && p.rows.every((r) => r.status === "rejected") }];
    }
    case "learn": {
      const end = { at: 5.8, text: "Then it all starts again." };
      if (!p) return [{ at: 0, text: "Whether a lesson was taken could not be read." }, end];
      if (p.lessons > 0) return [{ at: 0, text: "The answer came back and the lesson was taken." }, { at: 3.2, text: "The report is now cut down to one line." }, end];
      if (p.closed > 0) return [{ at: 0, text: "The answer is in. The lesson is taken at the start of the next hunt." }, end];
      return [{ at: 0, text: p.total ? "No answer yet, so nothing to learn from yet." : "Nothing was sent, so there is nothing to learn from." }, end];
    }
  }
  return [];
}
/** the real-bounty replay: the same film frame and timing, the live door set, from the run's results row and its packages */
export function buildLiveReplay(run: Pick<ResultRun, "target" | "sealed_at">, pack: PackFacts | null): LiveReplay {
  const live: LiveReplayFacts = { programme: run.target, sealed_at: run.sealed_at, pack };
  return { set: "live", name: run.target, sealed_at: run.sealed_at, ...timeline(LIVE_SCENE_SECONDS, (door) => liveChapterBeats(door, live)), live };
}
/** the beat showing at time u into a scene */
export function beatAt(beats: Beat[], u: number): Beat | null {
  let b: Beat | null = null; for (const x of beats) if (x.at <= u) b = x; return b;
}
