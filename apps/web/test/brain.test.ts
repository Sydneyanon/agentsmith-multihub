// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll } from "vitest";
import { betterLines, brainBody, findingsFunnel, historyTable, isBrain, needsLines, nowSentences, pulses, stageDetail, traceView, type Brain, type BrainStage, type Forge, type LeadTrace, type StageKey, STAGE_STATUS, decisionsPanel, ledgerRecord, engineCalibrationPanel, independentChecks, brainHypothesesPanel } from "../src/view-brain.js";
import { lessonPlain } from "../src/view-brain.js";
import { brainHero, FRAME_MS, heroModel, LIVE_CAP, REPLAY_CAP, replayFrames } from "../src/brain-hero.js";
import type { Autopilot } from "../src/view-autopilot.js";
import { parseHash } from "../src/router.js";
import { NAV } from "../src/vocab.js";

// Test fixtures only (shape of GET /v1/brain); the first is what an empty database returns, the second the Cap day's shape.
const stage = (key: StageKey, index: number, over: Partial<BrainStage> = {}): BrainStage => ({ key, index, title: key[0]!.toUpperCase() + key.slice(1), subtitle: "", status: "no_records", status_rule: "rule", records: 0, fired_24h: 0, last_at: null,
  counts: {}, quality: { measured: false, sample: 0, text: "Unmeasured: no outcome." }, items: [], ...over });
const brain = (stages: BrainStage[], fired: number[], over: Partial<Brain> = {}): Brain => ({
  version: "agentsmith-brain-view/1", generated_at: "2026-12-03T08:00:00Z", window_hours: 24,
  summary: { knows: { targets_analysed: 0, contracts: 0, functions: 0 }, suspects: { open_leads: 0, unchallenged: 0, unresolved: 0, survived_challenge: 0 }, verified: { total: 0, reproduced: 0, confirmed_by_a_person: 0 },
    wrong: { total: 0, refuted_by_a_check: 0, false_positives: 0, withdrawn: 0, non_production_leads_excluded: 0, missed_vulnerabilities: null, missed_note: "" }, learned: { stored: 0, improvements_measured: 0, note: "stored is not learned" } },
  standings: {}, stages,
  flow: (["lead", "challenge", "reproduction", "adjudication", "experience"] as const).map((from, i, a) => ({ from, to: a[(i + 1) % 5]!, fired_24h: fired[i] ?? 0, ever: fired[i] ?? 0 })),
  sources: [], history: [], ledger: { target_decisions: { recorded: false, approved: 0, refused: 0, last_at: null }, predictions_recorded: 0, note: "note" }, progress: [], links: { sentinel: "#/engines", review: "#/review" }, ...over });
const EMPTY = brain([stage("lead", 1), stage("challenge", 2), stage("reproduction", 3, { status: "not_operational" }), stage("adjudication", 4, { status: "awaiting_outcomes" }), stage("experience", 5, { status: "not_learning" })], []);
const RUN = "11111111-1111-4111-8111-111111111111";
const DAY = brain([
  stage("lead", 1, { status: "active", records: 13, fired_24h: 13, last_at: "2026-12-03T06:00:00Z", counts: { leads: 13, with_evidence: 13 },
    items: [{ kind: "solidity-reentrancy", id: "h1", at: "2026-12-03T06:00:00Z", run_id: RUN, lead_id: "h1", outcome: "refuted", text: "<b>external call</b> before state update", source: "structural", repository: "acme/vault", evidence: 2 }] }),
  stage("challenge", 2, { status: "limited", records: 14, fired_24h: 14, counts: { evaluations: 14, refuted: 1 } }),
  stage("reproduction", 3, { status: "not_operational" }), stage("adjudication", 4, { status: "awaiting_outcomes" }), stage("experience", 5, { status: "not_learning" })], [14, 0, 0, 0, 0],
  { progress: [{ day: "2026-12-03", leads: 13, challenged: 13, wrong: 1, survived_challenge: 0, reproduced: 0, confirmed: 0, lessons: 0 }],
    sources: [{ source: "structural", kind: "deterministic_rule", leads: 13, refuted: 1, false_positive: 0, open: 12, reproduced: 0, confirmed: 0 }] });

// The realistic snapshot the screenshots are made from (scripts/brain-screenshots.cjs); forge.json is kept equal to the API record by forge.test.ts.
const fixture = <T,>(f: string): T => JSON.parse(readFileSync(join(import.meta.dirname, "fixtures", f), "utf8")) as T;
const FIX = fixture<Brain>("brain.json"); const FORGE = fixture<Forge>("forge.json"); const AP = fixture<Autopilot>("autopilot.json");
beforeAll(() => { HTMLCanvasElement.prototype.getContext = (() => null) as never; }); // jsdom has no canvas: the picture's logic is tested, not its pixels

describe("Brain", () => {
  it("is a navigation tab with a route, and a stage is addressable", () => {
    expect(NAV.find((n) => n.id === "brain")).toMatchObject({ hash: "#/brain", label: "Brain" });
    expect(parseHash("#/brain")).toMatchObject({ name: "brain" });
    expect(parseHash("#/brain/challenge")).toMatchObject({ name: "brain", id: "challenge" });
  });

  it("an empty database draws a dark, quiet brain: every region dark, no spark on any path, no flash, and the caption says nothing moved", () => {
    const m = heroModel(EMPTY, null);
    expect(m.fired).toBe(0); expect(m.regions.every((r) => !r.lit)).toBe(true);
    expect(m.tracts).toHaveLength(12); expect(m.tracts.every((t) => t.pulses === 0)).toBe(true);
    const hero = brainHero({ reducedMotion: false, raf: () => 1, caf: () => {} }); hero.update(EMPTY, null, null);
    const st = hero.state(); expect(Object.values(st.tractPulses).every((n) => n === 0)).toBe(true); expect(Object.values(st.flashes).every((n) => n === 0)).toBe(true);
    expect(hero.el.querySelectorAll(".bnh-chip.is-dark")).toHaveLength(10); // no scout or loop record passed: Collect, Proposals and Sentinel review read as dark too
    expect(hero.el.querySelector(".bnh-caption")!.textContent).toContain("Quiet: nothing was written in the last 24 hours, so no bright spark moves");
    expect(hero.el.querySelector(".bnh-caption")!.textContent).toContain("chevrons and the faint flicker are only decoration");
    expect((hero.el.querySelector(".bnh-replay") as HTMLButtonElement).disabled).toBe(true); // no stored week: nothing to replay
    expect(nowSentences(EMPTY, null)[0]).toContain("Quiet: nothing new was written in the last 24 hours. No record has been written yet.");
  });

  it("motion is exactly the recorded activity: sparks only on paths that carried records in the window, capped; regions without records stay dark", () => {
    expect([pulses(0), pulses(1), pulses(14), pulses(-3)]).toEqual([0, 1, 6, 0]);
    const m = heroModel(DAY, null); const t = (k: string) => m.tracts.find((x) => x.key === k)!;
    expect(t("lead-challenge").pulses).toBe(LIVE_CAP); expect(t("lead-challenge").fired).toBe(14); // the caption gives the true count
    expect(t("engines-lead").pulses).toBe(6); // the lead stage wrote 13 in the window
    for (const k of ["challenge-reproduction", "reproduction-adjudication", "adjudication-experience", "experience-lead"]) expect(t(k).pulses, k).toBe(0);
    expect(t("experience-forge").pulses).toBe(0); expect(t("experience-forge").fired).toBeNull(); // the Forge's records carry no time: it never sparks
    const r = (k: string) => m.regions.find((x) => x.key === k)!;
    expect(r("lead").lit).toBe(true); expect(r("challenge").lit).toBe(true);
    for (const k of ["reproduction", "adjudication", "experience", "forge"]) expect(r(k).lit, k).toBe(false);
    expect(r("lead").caption).toBe("Lead · possible bugs the engines raised: 13 leads stored, 13 in the last 24 h.");
    expect(r("adjudication").caption).toContain("nothing recorded yet");
  });

  it("the animation loop runs only with motion allowed; reduced motion is a still picture with no loop at all", () => {
    let calls = 0; const raf = () => { calls++; return calls; };
    const moving = brainHero({ reducedMotion: false, raf, caf: () => {} }); moving.update(DAY, null, null);
    expect(calls).toBe(1); expect(moving.state()).toMatchObject({ running: true, still: false, mode: "live" }); expect(moving.state().tractPulses["lead-challenge"]).toBe(6);
    calls = 0; const timers: Array<() => void> = [];
    const still = brainHero({ reducedMotion: true, raf, caf: () => {}, timeout: (cb) => { timers.push(cb); return 0; } }); still.update(DAY, null, null);
    expect(calls).toBe(0); expect(still.state()).toMatchObject({ running: false, still: true }); expect(still.el.classList.contains("is-still")).toBe(true);
    timers.forEach((cb) => cb()); expect(calls).toBe(0); // drawing the still picture schedules no frame
  });

  it("the replay plays the stored weeks with their real counts, one frame per week, then returns to live", () => {
    const frames = replayFrames(FIX);
    expect(frames).toHaveLength(12); expect(frames.map((f) => f.week)).toEqual(FIX.history.map((w) => w.week));
    FIX.history.forEach((w, i) => { expect(frames[i]!.tracts["engines-lead"]).toBe(w.leads); expect(frames[i]!.tracts["challenge-reproduction"]).toBe(w.verified);
      expect(frames[i]!.tracts["reproduction-adjudication"]).toBe(w.adjudicated); expect(frames[i]!.wrong).toBe(w.wrong); });
    // checks per week come only from the 30-day daily record, and only for weeks it covers whole
    expect(frames[0]!.tracts["lead-challenge"]).toBeUndefined(); expect(frames[11]!.tracts["lead-challenge"]).toBe(10);
    expect(frames[11]!.text).toBe("Week of 30 Nov 2026: 11 leads raised, 10 checked. Of them, so far: 3 proved wrong, 1 verified, 0 judged by a person. 0 lessons written.");
    expect(frames.reduce((a, f) => a + (f.tracts["adjudication-experience"] ?? 0), 0)).toBe(FIX.history[11]!.cumulative_lessons);
    let clock = 1000; let cb: ((t: number) => void) | null = null;
    const hero = brainHero({ reducedMotion: false, now: () => clock, raf: (f) => { cb = f; return 1; }, caf: () => {} }); hero.update(FIX, null, null);
    hero.startReplay();
    expect(hero.state()).toMatchObject({ mode: "replay", frame: 0, frames: 12 }); expect(hero.state().tractPulses["engines-lead"]).toBe(FIX.history[0]!.leads);
    expect(hero.el.querySelector(".bnh-date")!.textContent).toBe("Week of 14 Sep 2026");
    clock += FRAME_MS * 11 + 10; cb!(clock);
    expect(hero.state().frame).toBe(11); expect(hero.state().tractPulses["engines-lead"]).toBe(REPLAY_CAP); // 11 leads, at most 8 drawn
    expect(hero.state().flashes["challenge"]).toBe(3); expect(hero.el.querySelector(".bnh-caption")!.textContent).toContain("11 leads raised");
    // during a replay the chips show the count AS OF that week where history holds one, else "—"; never today's totals
    const chip = (k: string) => hero.el.querySelector(`.bnh-chip[data-region="${k}"] b`)!.textContent;
    expect(chip("lead")).toBe(String(FIX.history.reduce((n, w) => n + w.leads, 0))); expect(chip("experience")).toBe(String(FIX.history[11]!.cumulative_lessons));
    expect(chip("challenge")).toBe("—"); expect(chip("forge")).toBe("—");
    expect(frames[0]!.totals).toEqual({ lead: FIX.history[0]!.leads, experience: FIX.history[0]!.cumulative_lessons });
    clock += FRAME_MS; cb!(clock);
    expect(hero.state()).toMatchObject({ mode: "live", frame: null }); expect(hero.state().tractPulses["engines-lead"]).toBe(LIVE_CAP);
    expect(chip("challenge")).toBe(String(FIX.stages.find((x) => x.key === "challenge")!.records)); // back to today's totals
    // reduced motion: the replay steps through still frames on a timer, never an animation loop
    const timers: Array<() => void> = []; let rafs = 0;
    const still = brainHero({ reducedMotion: true, raf: () => ++rafs, caf: () => {}, timeout: (f) => { timers.push(f); return 0; } }); still.update(FIX, null, null);
    still.startReplay(); expect(still.state().frame).toBe(0);
    timers.splice(0).forEach((f) => f()); // the initial still draw
    let guard = 0; while (still.state().mode === "replay" && guard++ < 20) timers.splice(0).forEach((f) => f());
    expect(still.state().mode).toBe("live"); expect(rafs).toBe(0);
  });

  it("the page is the brain plus five short sections (the Security Knowledge Library has its own); a section's records sit behind one disclosure", () => {
    // Grok b06039ef #8 item 2: the Loop page keeps the summary; the Brain page shows the Live investigation section in its place
    const liveEl = document.createElement("section"); liveEl.className = "panel lv";
    const body = brainBody(FIX, null, { live: liveEl, engines: null, autopilot: AP, forge: FORGE });
    expect(body.firstElementChild).toBe(liveEl); expect(body.querySelector(".ov, .ov-status, .ov-cards")).toBeNull();
    expect([...body.querySelectorAll("details.ov-details .bn-section > h2")].map((x) => x.textContent)).toEqual(["What it's doing now", "Security Knowledge Library", "What it has found", "How it's getting better", "Decisions on record"]);
    // no library record here, so its section shows an error and has no records to disclose; the other four keep theirs
    expect(body.querySelector("#bn-library [role=alert]")).not.toBeNull();
    expect([...body.querySelectorAll(".bn-section > details.bn-records")].map((d) => [(d as HTMLDetailsElement).open, d.querySelector("summary")!.textContent])).toEqual(Array(4).fill([false, "Show the records"]));
    expect(body.textContent).not.toMatch(/\d+(\.\d+)?%/); // no percentage anywhere
    const now = body.querySelector("#bn-now .bn-lines")!.textContent!;
    expect(now).toContain("6 new leads (possible bugs) raised by the engines in the last 24 hours."); expect(now).toContain("2 test results from re-running leads as real exploits");
    expect(now).toContain("22 leads still open: 4 not checked yet, 9 checked but unsettled, 9 passed the checks"); expect(now).toContain("Autopilot is on: it started 2 of up to 5");
    expect(now).not.toContain("verdict recorded"); // no verdict was written in the window
  });

  it("what it has found is a funnel of real counts, with what was proved wrong, and misses and accuracy said to be not measured", () => {
    const f = findingsFunnel(FIX);
    expect([...f.querySelectorAll(".bn-fsteps li")].map((li) => [li.querySelector(".bn-fl")!.textContent, li.querySelector("b")!.textContent])).toEqual([
      ["Possible bugs raised", "58"], ["Checked automatically", "49"], ["Verified", "3"], ["Confirmed by a person", "1"]]);
    expect(f.textContent).toContain("Proved wrong: 33 · 31 disproved by a check · 2 false alarms found by a person · 0 withdrawn");
    expect(f.textContent).toContain("Bugs it missed: not measured yet."); expect(f.textContent).toContain("How often it is right: not measured yet");
    const empty = findingsFunnel(EMPTY); expect(empty.querySelectorAll("li.is-dark")).toHaveLength(4); expect(empty.textContent).toContain("Checked automatically—");
  });

  it("how it's getting better reads the Forge in plain words and never claims a promotion", () => {
    const t = betterLines(FIX, FORGE).textContent!;
    expect(t).toContain("13 lessons learned from its own mistakes; 0 shown to help on real code so far.");
    expect(t).toContain("It treated a multi-signature check as \"no check at all\"");
    expect(t).not.toContain("caller_guarded"); // the engineering wording stays behind "Show the records"
    expect(lessonPlain({ id: "L99", cause: "tooling", action: "Add a compiler." })).toBe("A tool limitation: Add a compiler."); // a new lesson is never hidden
    expect(t).toContain("Building 4 better engines: a sharper version of its own question rule (knows multi-signature checks and inherited rules), passed its practice tests; not yet measured on real code; a test runner that can handle linked libraries, constructor values, fallback calls and byte arguments, passed its practice tests; not yet measured on real code; shared function-id parser (apps/api/src/brain/function-id.ts), built, not tested yet; dev-pool-selection/1 (selection checks S1 to S7), built, not tested yet");
    expect(t).toContain("Nothing promoted yet: the owner, an independent reviewer and a blind test must all agree first.");
    expect(t).toContain("How far to trust each engine: not measured yet (3 verdicts by a person so far)."); expect(t).toContain("Its own questions about the code: 14 asked, 6 tested, 0 counted as a discovery.");
    expect(t).toContain("Keeping records is not the same as learning.");
    expect(betterLines(EMPTY, null).textContent).toContain("The Forge is not available from this release.");
  });

  it("what it needs from you lists the leads waiting for a verdict, each opening its trace; with nothing waiting it says so", () => {
    const n = needsLines(FIX, AP, FORGE);
    expect(n.textContent).toContain("11 leads wait for your verdict.");
    expect([...n.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["#/brain/trace/a1000000-0000-4000-8000-000000000001", "#/brain/trace/a1000000-0000-4000-8000-000000000002", "#/brain/trace/a1000000-0000-4000-8000-000000000003"]);
    expect(needsLines(EMPTY, null, null).textContent).toBe("Nothing is waiting for you right now.");
    expect(needsLines(EMPTY, { ...AP, control: { ...AP.control!, enabled: false } }, null).textContent).toContain("Autopilot is off.");
  });

  it("status and quality stay separate in the stage rows, and a selected stage opens its records under the brain", () => {
    const body = brainBody(DAY, "lead");
    const row = (k: string) => body.querySelector(`.bn-row[href="#/brain/${k}"]`)!.textContent!;
    expect(row("lead")).toContain("Active"); expect(row("lead")).toContain("Quality not measured yet."); expect(row("challenge")).toContain("Limited");
    expect(row("reproduction")).toContain("Not operational"); expect(row("adjudication")).toContain("A person's verdict"); expect(row("experience")).toContain("Not yet learning");
    expect(body.querySelector("#bn-detail")).not.toBeNull(); expect(brainBody(DAY, null).querySelector("#bn-detail")).toBeNull();
  });

  it("a stage's drill-down lists its real records as text (never markup), each opening its investigation; an empty stage says so", () => {
    const d = stageDetail(DAY.stages[0]!);
    const a = d.querySelector(".bn-items a")!;
    expect(a.getAttribute("href")).toBe("#/brain/trace/h1"); expect(a.textContent).toContain("<b>external call</b> before state update"); expect(d.querySelector(".bn-items b")).toBeNull();
    expect(a.textContent).toContain("refuted"); expect(a.textContent).toContain("2 evidence spans"); expect(a.textContent).toContain("acme/vault");
    expect(stageDetail(DAY.stages[2]!).textContent).toContain("No reproduction record is stored");
  });

  it("the records are still all there behind the disclosures: weeks, days, sources, decisions, engines, learning", () => {
    const body = brainBody(DAY, null);
    expect(body.textContent).toContain("2026-12-03"); expect(body.textContent).toContain("structural");
    expect(body.textContent).toContain("not recorded"); expect(body.textContent).toContain("Security Knowledge Library");
    expect(body.textContent).toContain("Engine evaluation could not be loaded"); // no registry passed: nothing is invented in its place
    expect(brainBody(EMPTY, null).textContent).toContain("there is no trend to show");
    const fix = brainBody(FIX, null, { engines: null, autopilot: AP, forge: FORGE });
    expect(fix.querySelectorAll("#bn-found details .bn-table")[0]!.querySelectorAll("tbody tr")).toHaveLength(12);
    expect(fix.querySelector("#bn-better details")!.textContent).toContain("QUALIFIED ON SYNTHETIC TWINS");
    expect(fix.querySelector("#bn-needs details")!.textContent).toContain("investigate");
    expect(fix.querySelectorAll("#bn-found .bn-funnel")).toHaveLength(1); // the cards moved to Loop (Grok #8 item 2); the funnel is in its own section, once
  });

  it("one lead is followed through all five stages by investigation id; a stage with nothing recorded is shown dark, not skipped", () => {
    const t: LeadTrace = { investigation_id: RUN, lead_id: "h1", standing: "refuted",
      lead: { at: "2026-12-03T06:00:00Z", claim: "external call before state update", rationale: "", class: "solidity-reentrancy", by: "structural", by_kind: "deterministic_rule", version: "3", repository: "acme/vault", commit: "d".repeat(40), evidence: [{ path: "contracts/Bank.sol", from: 15, to: 17, role: "primary" }] },
      challenge: [{ id: "e1", at: "2026-12-03T06:01:00Z", by: "reentrancy-execution-validator", version: "1", outcome: "weakens", text: "a guard blocks re-entry" }],
      reproduction: { evaluations: [], steps: [] }, adjudication: [], other_reviews: [], experience: { records: [], linked: false, note: "No experience record can be linked to a lead yet." } };
    const el = traceView(t);
    expect([...el.querySelectorAll(".bn-rung")].map((r) => [r.getAttribute("data-rung"), r.classList.contains("is-lit")])).toEqual([["lead", true], ["challenge", true], ["reproduction", false], ["adjudication", false], ["experience", false]]);
    expect(el.textContent).toContain(`investigation ${RUN}`); expect(el.textContent).toContain("contracts/Bank.sol:15-17"); expect(el.textContent).toContain("a guard blocks re-entry");
    expect(el.textContent).toContain("No reproduction was attempted for this lead."); expect(el.textContent).toContain("No person has judged this lead.");
    expect(el.querySelector(`a[href="#/mission/run/${RUN}"]`)).not.toBeNull();
    expect(parseHash("#/brain/trace/h1")).toMatchObject({ name: "brain", id: "trace", sub: "h1" });
  });

  it("the verdict form sends nothing without a verdict and reasoning, posts the owner's verdict, and names the verdicts that cannot be stored yet", async () => {
    const t: LeadTrace = { investigation_id: RUN, lead_id: "h1", standing: "survived_challenge", lead: { at: null, claim: "c", rationale: "", class: "x", by: "structural", by_kind: "deterministic_rule", version: "3", repository: null, commit: null, evidence: [] },
      challenge: [], reproduction: { evaluations: [], steps: [] }, adjudication: [], other_reviews: [], experience: { records: [], linked: false, note: "n" },
      adjudication_vocabulary: { available: ["confirmed", "false_positive", "insufficient_evidence", "unresolved"], not_yet: ["out_of_scope", "valid_wrong_severity", "duplicate"], note: "They need a new table." } };
    expect(traceView(t).querySelector("form")).toBeNull(); // no form unless the page can record
    const sent: Array<[string, Record<string, string>]> = [];
    const el = traceView(t, async (path, body) => { sent.push([path, body]); });
    const form = el.querySelector("form.bn-verdict") as HTMLFormElement; const select = form.querySelector("select")!; const why = form.querySelector("textarea")!;
    expect([...select.options].map((o) => o.value)).toEqual(["", "confirmed", "false_positive", "insufficient_evidence", "unresolved", "withdraw"]); expect(select.value).toBe("");
    expect(form.textContent).toContain("Not available yet: out of scope, valid wrong severity, duplicate"); expect(form.textContent).toContain("Nothing is submitted to any bounty platform");
    const go = () => form.dispatchEvent(new Event("submit", { cancelable: true }));
    go(); expect(sent).toEqual([]);
    select.value = "confirmed"; why.value = "too short"; go(); expect(sent).toEqual([]);
    why.value = "reproduced by hand on a local fork"; go();
    select.value = "withdraw"; why.value = "duplicate of an earlier lead"; (form.querySelector("button") as HTMLButtonElement).disabled = false; go();
    expect(sent).toEqual([["adjudication", { verdict: "confirmed", reasoning: "reproduced by hand on a local fork" }], ["withdrawal", { reason: "duplicate of an earlier lead" }]]);
  });

  it("with the full vocabulary the form asks for the detail each verdict needs and sends it; the experience stage reads as storing, not learning", async () => {
    const t: LeadTrace = { investigation_id: RUN, lead_id: "h1", standing: "survived_challenge", lead: { at: null, claim: "c", rationale: "", class: "x", by: "structural", by_kind: "deterministic_rule", version: "3", repository: null, commit: null, evidence: [] },
      challenge: [], reproduction: { evaluations: [], steps: [] }, adjudication: [], other_reviews: [], experience: { records: [], linked: false, note: "n" },
      adjudication_vocabulary: { available: ["confirmed", "false_positive", "insufficient_evidence", "unresolved", "out_of_scope", "valid_wrong_severity", "duplicate"], not_yet: [], note: "", severities: ["critical", "high", "medium", "low", "informational"] } };
    const sent: Array<[string, Record<string, string>]> = [];
    const form = traceView(t, async (path, body) => { sent.push([path, body]); }).querySelector("form.bn-verdict") as HTMLFormElement;
    const select = form.querySelector("#bn-verdict") as HTMLSelectElement; const why = form.querySelector("textarea")!; const btn = form.querySelector("button") as HTMLButtonElement;
    const go = () => { btn.disabled = false; form.dispatchEvent(new Event("submit", { cancelable: true })); };
    const pick = (v: string) => { select.value = v; select.dispatchEvent(new Event("change")); };
    expect(form.textContent).not.toContain("Not available yet");
    expect([...form.querySelectorAll<HTMLElement>(".bn-extra")].every((e) => e.hidden)).toBe(true);
    why.value = "long enough reasoning";
    pick("valid_wrong_severity"); expect((form.querySelector('[data-for="valid_wrong_severity"]') as HTMLElement).hidden).toBe(false); expect((form.querySelector('[data-for="duplicate"]') as HTMLElement).hidden).toBe(true);
    go(); expect(sent).toEqual([]); // no severity chosen
    (form.querySelector("#bn-sev-judged") as HTMLSelectElement).value = "low"; go();
    pick("duplicate"); go(); expect(sent).toHaveLength(1);
    (form.querySelector("#bn-dup") as HTMLInputElement).value = "0b7f3c1e-2a4d-4c8e-9f10-1234567890ab"; go();
    (form.querySelector("#bn-dup") as HTMLInputElement).value = "published report 12"; go();
    pick("out_of_scope"); go(); expect(sent).toHaveLength(3);
    (form.querySelector("#bn-scope") as HTMLInputElement).value = "tests are excluded"; go();
    expect(sent.map(([, b]) => b)).toEqual([
      { verdict: "valid_wrong_severity", reasoning: "long enough reasoning", severity_judged: "low" },
      { verdict: "duplicate", reasoning: "long enough reasoning", duplicate_of_lead: "0b7f3c1e-2a4d-4c8e-9f10-1234567890ab" },
      { verdict: "duplicate", reasoning: "long enough reasoning", duplicate_of_reference: "published report 12" },
      { verdict: "out_of_scope", reasoning: "long enough reasoning", scope_basis: "tests are excluded" }]);
    expect(STAGE_STATUS["storing_only"]).toMatchObject({ label: "Storing, not learning" });
  });

  it("the decisions panel shows the policy's rules, the engines that ran and did not, and says predictions are not recorded", () => {
    const el = decisionsPanel({ target: { at: "2026-12-03T06:00:00.000Z", decided_by: "agentsmith-autopilot/2", decided_by_kind: "policy", decision: "approved", repository: "acme/vaults", commit_binding: "exact_commit",
        policy: { version: "agentsmith-autopilot/2", verdict: "pass", commit: "a".repeat(40), research_score: 61.5, score_components: { priority: 30, reward: 6.5 }, rules: [{ rule: "daily_cap", pass: true, detail: "2 of 5 runs" }, { rule: "not_reserved", pass: true, detail: "" }] } },
      engines: [{ engine: "Structural analysis", step: "analyze_structure", ran: true, status: "succeeded", seconds: 7.6 }, { engine: "Slither", step: "slither_scan", ran: false, status: "not_run", reason: "not requested for this run" }],
      continuations: [{ at: null, by: "owner", what: "Reproduction round", decision_id: "0b7f3c1e-2a4d-4c8e-9f10-1234567890ab", leads: 2 }], predictions_recorded: 0, note: "The decision ledger is not built." });
    expect(el.textContent).toContain("Target approved by agentsmith-autopilot/2 (policy)"); expect(el.textContent).toContain("research score 61.5");
    expect([...el.querySelectorAll(".bn-rules li")].map((x) => x.textContent)).toEqual(["✓ daily cap · 2 of 5 runs", "✓ not reserved"]);
    expect([...el.querySelectorAll("tbody tr")].map((r) => [...r.querySelectorAll("td")].map((c) => c.textContent))).toEqual([["Structural analysis", "yes", "succeeded · 7.6 s"], ["Slither", "no", "not requested for this run"]]);
    expect(el.querySelector("tr.is-skipped")).not.toBeNull(); expect(el.textContent).toContain("Reproduction decided by owner · 2 lead(s) · decision 0b7f3c1e");
    expect(el.textContent).toContain("PREDICTIONS RECORDED BEFORE ACTING: NOT RECORDED");
    expect(decisionsPanel({ target: null, engines: [], continuations: [], predictions_recorded: 0, note: "" }).textContent).toContain("No target decision is stored");
  });

  it("a ledger record shows the prediction made before the action apart from what happened after, and says when none was made", () => {
    const rec = { id: "d1", at: "2026-12-03T06:00:00.000Z", stage: "reproduction", decided_by: "brain-reproduction-rule", decided_by_kind: "policy", policy_version: "brain-reproduction-rule/1",
      before: { observed: { leads: 2 }, believed: "2 of 2 leads can be tested by execution.", prediction: { statement: "at least one selected harness fires", basis: "fixed expectation; not calibrated", probability: null }, prediction_absent_reason: null,
        expected: { seconds: null, cost_usd: 0, information: "supported, weakened or inconclusive", basis: "no basis: 1 earlier step" }, rationale: "rule",
        options: [{ rank: 1, kind: "hypothesis", ref: "0b7f3c1e-2a4d-4c8e-9f10-1234567890ab-and-more-text-to-be-long", selected: true, reason: "has a template" }, { rank: 2, kind: "engine", ref: "slither_scan", selected: false, reason: "not installed" }] },
      after: [{ at: null, kind: "action_result", what_happened: "Foundry step succeeded: 2 supported", actual_seconds: 6.2, actual_cost_usd: 0, prediction_correct: true, advanced_investigation: true, adjudicated_label: null, explanation: null },
        { at: null, kind: "adjudicated_outcome", what_happened: "Owner verdict: confirmed.", actual_seconds: null, actual_cost_usd: null, prediction_correct: null, advanced_investigation: null, adjudicated_label: "confirmed", explanation: null }] };
    const el = ledgerRecord(rec);
    const before = el.querySelector(".bn-before")!.textContent!; const after = el.querySelector(".bn-after")!.textContent!;
    expect(before).toContain("Prediction: at least one selected harness fires · no probability (not calibrated)"); expect(before).toContain("expected time NOT ESTIMATED · expected cost US$0");
    expect(before).toContain("skipped: not installed"); expect(before).not.toContain("Foundry step succeeded");
    expect(after).toContain("Foundry step succeeded: 2 supported · actual 6.2 s · prediction held"); expect(after).toContain("Owner verdict later: confirmed"); expect(after).not.toContain("at least one selected harness");
    const none = ledgerRecord({ ...rec, before: { ...rec.before, prediction: null, prediction_absent_reason: "no calibrated predictor exists" }, after: [] });
    expect(none.textContent).toContain("Prediction: NONE MADE · no calibrated predictor exists"); expect(none.textContent).toContain("No outcome is recorded yet.");
    expect(decisionsPanel({ target: null, engines: [], continuations: [], predictions_recorded: 1, note: "n", ledger: [rec], ledger_installed: true }).querySelectorAll(".bn-ledger")).toHaveLength(1);
  });

  it("engine calibration shows each engine's declared, production and development records apart, NOT MEASURED where no rate is justified, and the router's skips with reasons", () => {
    const cellNm = { class: "access-control", declared: true, development: { leads: 14, documented_bugs: 3, flagged: 3, missed: [], exposure: "tuned" }, adjudicated: { confirmed: 2, false_positive: 1, other: 0, n: 3 }, reliability: "NOT MEASURED" as const, reliability_missing: ["n = 3 < 30", "codebase clusters not recorded"] };
    const cal = { version: "brain-engine-profiles/1",
      profiles: [{ id: "structural", name: "Structural analyzer", role: "produce", version: "1", analysis_family: "agentsmith-solidity-parser", shares_family_with: ["challenge"], integration: "integrated", status: "s",
        declared: { classes: ["access-control"], limitations: ["single-function patterns"], cost_note: "seconds of CPU" }, available_here: { available: true, reason: "available" }, measured: [],
        development: { matched_strict: ["K1"], missed: ["K3"], leads: 35, leads_on_no_key_item: 28 }, production: { steps: [{ status: "succeeded", n: 6 }], median_seconds: 7.6, leads: 40, evaluations: { supports: 0, weakens: 0, abstained: 0 }, adjudicated: 3 },
        by_class: [cellNm, { class: "reentrancy", declared: true, development: null, adjudicated: { confirmed: 0, false_positive: 0, other: 0, n: 0 }, reliability: "NOT MEASURED" as const, reliability_missing: ["no adjudicated outcome in this class"] }],
        weaknesses: [{ weakness: "development baseline: missed 1 of 8 documented bugs: K3 (reentrancy)", basis: "development" }] },
      { id: "foundry", name: "Foundry templates and reproduction", role: "reproduce", version: "1.5.1", analysis_family: "evm-execution", shares_family_with: [], integration: "attended_only", status: "s",
        declared: { classes: [], limitations: [], cost_note: null }, available_here: { available: false, reason: "not installed here: forge 1.5.1" }, measured: [],
        development: { attempts: 36, supports: 2, weakens: 1, abstained: 33 }, production: null, by_class: [], weaknesses: [] }],
      reliability: { cells: 2, measured: 0, adjudicated_outcomes: 3, rule: "a rate is shown only at n >= 30" },
      router: { version: "brain-engine-router/1", learned: false, note: "A fixed rule set.", unattended_run_here: [{ engine: "structural", step: "analyze_structure", role: "produce", order: 1, selected: true, rule: "R6", reason: "first producer" }, { engine: "slither", step: "slither_scan", role: "produce", order: null, selected: false, rule: "R3", reason: "not available here" }] },
      cross_engine: { functions_with_leads: 12, by_one_engine: [{ engine: "structural", functions: 12 }], cross_family_agreement: 0, same_family_only_agreement: 0, note: "agreement is not confirmation" } };
    const el = engineCalibrationPanel(cal); const text = el.textContent!;
    expect(text).toContain("Conditional reliability: NOT MEASURED · 3 adjudicated outcomes stored across 2 engine-and-class cells");
    const s = el.querySelector('[data-engine="structural"]')!.textContent!;
    expect(s).toContain("shares its analysis family with challenge: agreement with them is not independent"); expect(s).toContain("6 succeeded · median 7.6 s · 40 leads");
    expect(s).toContain("1 documented bugs flagged · 1 missed · 35 leads, 28 of them never adjudicated · precision NOT MEASURED");
    expect(s).toContain("3 of 3 flagged · tuned"); expect(s).toContain("2 confirmed · 1 false positive"); expect(s).toContain("NOT MEASURED n = 3 < 30; codebase clusters not recorded");
    expect(s).not.toMatch(/0\.\d\d \(n =/); expect(s).toContain("development · development baseline: missed 1 of 8");
    const f = el.querySelector('[data-engine="foundry"]')!.textContent!;
    expect(f).toContain("not available here"); expect(f).toContain("36 attempts: 2 supported, 1 weakened, 33 couldn't test"); expect(f).toContain("PRODUCTION · stored herenot read"); expect(f).toContain("No weakness is recorded.");
    expect(text).toContain("brain-engine-router/1 · fixed rules, nothing learned"); expect(text).toContain("slither · skipped (R3): not available here"); expect(text).toContain("structural · selected (R6): first producer");
    expect(text).toContain("12 functions with leads · flagged by one engine only: structural 12 · flagged by engines of different families: 0");
    expect(engineCalibrationPanel(undefined).textContent).toContain("not available from this release");
    // a measured cell shows the rate with its n; nothing else ever shows a number as reliability
    const measured = engineCalibrationPanel({ ...cal, profiles: [{ ...cal.profiles[0]!, by_class: [{ ...cellNm, reliability: { confirmed_of_adjudicated: 0.8, n: 40 }, reliability_missing: [] }] }] });
    expect(measured.textContent).toContain("0.80 (n = 40)");
  });
  it("the lead trace says which checks are independent of the engine that raised the lead", () => {
    const el = independentChecks([{ engine: "challenge", covers_class: true, relation: "same-family", available_here: true, note: "same analysis family as the engine that raised the lead: corroboration only" },
      { engine: "foundry", covers_class: true, relation: "cross-family", available_here: false, note: "independent of the engine that raised the lead" }])!;
    const li = [...el.querySelectorAll("li")]; expect(li[0]!.className).toBe("no"); expect(li[1]!.className).toBe("ok");
    expect(li[0]!.textContent).toContain("corroboration only · available here"); expect(li[1]!.textContent).toContain("independent of the engine that raised the lead · not available here");
    expect(independentChecks(undefined)).toBeNull(); expect(independentChecks([])).toBeNull();
  });

  it("the Brain's own questions are shown as untested questions with their disproof and other explanations, never as findings", () => {
    const hyp = { id: "H1:x", rule: "H1-open-writer-unlocks-guard", status: "untested", claim: "Any account may be able to pass the access check of T.sweep(address) by first calling T.register().",
      target: { contract: "T", function: "T.sweep(address)", unlocked_by: "T.register()", variable: "T.approved" }, mechanism: ["register() can be called by anyone and writes approved."], preconditions: ["The value written is the one the check compares."],
      expected_impact: "NOT ASSESSED.", supporting_evidence: [{ fact: "T.register() writes it", at: [{ file: "T.sol", line_start: 5, line_end: 5 }] }], alternative_explanations: ["Open enrolment by design."], disproved_by: ["The second call still reverts."],
      proposed_experiment: { kind: "two_step_execution", steps: ["Control: sweep must revert."], runnable_here: false, why_not: "No approved execution oracle runs a two-call sequence." }, expected_cost: "NOT ESTIMATED.", expected_value: "NOT ESTIMATED.",
      confidence: { value: "NOT CALIBRATED", justification: "No measured precision." }, prediction: { statement: "The second call passes.", probability: null, basis: "rule" }, engine_leads_on_these_functions: [] };
    const el = brainHypothesesPanel({ version: "brain-hypotheses/1", investigations_read: 2, generated: 1, tested: 0, counted_as_discoveries: 0, stored_as_leads: 0, note: "Not leads and not findings.",
      investigations: [{ run_id: "0b7f3c1e-0000", available: true, hypotheses: [hyp] }, { run_id: "1c8a4d2f-0000", available: false, reason: "the model was not stored", hypotheses: [] }] });
    const text = el.textContent!;
    expect(text).toContain("1 question asked"); expect(text).toContain("tested: 0 · counted as discoveries: 0 · stored as leads: 0");
    expect(text).toContain("UNTESTED QUESTION"); expect(text).toContain("confidence NOT CALIBRATED"); expect(text).toContain("OTHER EXPLANATIONS"); expect(text).toContain("WHAT WOULD DISPROVE IT");
    expect(text).toContain("CANNOT RUN HERE"); expect(text).toContain("(T.sol:5)"); expect(text).toContain("No probability (not calibrated)."); expect(text).toContain("No engine raised a lead on either function.");
    expect(text).toContain("Investigation 1c8a4d2f: no questions, because the model was not stored.");
    expect(text).not.toMatch(/\d+%/);
    const cmp = { brain_questions: 1, functions_with_engine_leads: 2, overlap: 1, brain_only: 0, engine_only: 1, tested: 1, supported: 0, not_supported: 1, not_applicable: 0, abstained_or_failed: 0, untested: 0, adjudicated: 0, false_positives: "NOT MEASURED", misses: "NOT MEASURED", note: "Overlap is by function." };
    const tested = brainHypothesesPanel({ version: "brain-hypotheses/1", investigations_read: 1, generated: 1, tested: 1, counted_as_discoveries: 0, stored_as_leads: 0, note: "n",
      investigations: [{ run_id: "0b7f3c1e-0000", available: true, comparison: cmp, hypotheses: [{ ...hyp, experiment: { predicted_at: "2026-12-03T10:00:00.000Z", result: "X-TWO-CALL@1-experiment: not_supported (guarded_call_still_reverts).", result_at: "2026-12-03T10:00:03.000Z", prediction_correct: false } }] }] });
    const t = tested.textContent!;
    expect(t).toContain("TESTED LOCALLY (a measurement, not a verdict)"); expect(t).toContain("The prediction did not hold."); expect(t).not.toContain("UNTESTED QUESTION");
    expect(tested.querySelector(".bn-before")!.textContent).toContain("The second call passes."); expect(tested.querySelector(".bn-before")!.textContent).not.toContain("not_supported");
    expect(tested.querySelector(".bn-after")!.textContent).toContain("not_supported (guarded_call_still_reverts)");
    expect(t).toContain("1 of 1 question on a function an engine also flagged, 0 on functions no engine flagged"); expect(t).toContain("False positives NOT MEASURED; misses NOT MEASURED."); expect(t).toContain("judged by a person 0");
    expect(brainHypothesesPanel(undefined).textContent).toContain("not available from this release");
    expect(brainHypothesesPanel({ version: "v", investigations_read: 1, generated: 0, tested: 0, counted_as_discoveries: 0, stored_as_leads: 0, note: "n", investigations: [{ run_id: "a".repeat(8), available: true, hypotheses: [] }] }).textContent).toContain("not evidence they are safe");
  });

  it("history shows verified findings to date by week and refuses to state quality before a person has judged anything; stored is kept apart from learned", () => {
    const week = (w: string, o: Partial<Brain["history"][number]>) => ({ week: w, leads: 0, wrong: 0, verified: 0, reproduced: 0, confirmed: 0, adjudicated: 0, cumulative_verified: 0, cumulative_confirmed: 0, cumulative_lessons: 0, ...o });
    const unjudged = historyTable({ ...DAY, history: [week("2026-11-30", { leads: 13, wrong: 10 })] });
    expect(unjudged.textContent).toContain("QUALITY · NOT MEASURED"); expect(unjudged.textContent).toContain("2026-11-30");
    const judged = historyTable({ ...DAY, history: [week("2026-11-30", { leads: 13, wrong: 10 }), week("2026-12-07", { leads: 6, wrong: 2, verified: 2, confirmed: 1, reproduced: 1, adjudicated: 3, cumulative_verified: 2, cumulative_confirmed: 1 })] });
    expect(judged.textContent).toContain("QUALITY · MEASURED"); expect(judged.textContent).toContain("1 of 3 leads judged by a person were confirmed");
    expect(judged.querySelectorAll("tbody tr")).toHaveLength(2);
    expect(historyTable(EMPTY).textContent).toContain("there is no history yet");
    const learning = brainBody({ ...DAY, summary: { ...DAY.summary, learned: { stored: 4, improvements_measured: 0, note: "n" } } }, null).textContent!;
    expect(learning).toContain("STORED · experience records kept"); expect(learning).toContain("LEARNED · models or policies measurably improved by them");
    expect(betterLines({ ...DAY, summary: { ...DAY.summary, learned: { stored: 4, improvements_measured: 0, note: "n" } } }, null).textContent).toContain("4 records kept; 0 measured improvements.");
  });

  it("rejects a response that is not a brain record", () => {
    expect(isBrain(DAY)).toBe(true); expect(isBrain({})).toBe(false); expect(isBrain({ ...DAY, stages: [] })).toBe(false); expect(isBrain(null)).toBe(false);
  });
});

describe("Brain: readiness to go live", () => {
  it("the readiness bar sits right under the Live investigation section, and says when the release has no record", () => {
    const r = { schema: "agentsmith-readiness/1", passed: 3, total: 8, rule: "Gates passed out of all gates.", defs: { path: "eval/loop/readiness-gates.json", commit: "abc1234" }, gates: [] };
    const live = () => { const e = document.createElement("section"); e.className = "lv"; return e; }; // the Live investigation section sits above it (Grok #8 item 2)
    const body = brainBody(FIX, null, { live: live(), engines: null, autopilot: AP, forge: FORGE, readiness: r });
    expect(body.children[1]!.classList.contains("rd")).toBe(true);
    expect(body.children[1]!.textContent).toContain("3 of 8 gates passed");
    expect(brainBody(FIX, null, { live: live(), engines: null, autopilot: AP, forge: FORGE }).children[1]!.textContent).toContain("Not available");
  });
});
