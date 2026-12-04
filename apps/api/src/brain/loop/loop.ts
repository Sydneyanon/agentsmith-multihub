/**
 * The self-improvement loop, read-only. Everything here is DERIVED from the persisted loop ledger (eval/loop/ledger.json, compiled into
 * ledger.generated.ts by `npm run loop:ledger`): nothing is assumed, animated or estimated. The rules the Loop tab relies on:
 *
 *  - A stage's health comes only from recorded events: no event -> Unverified; an unresolved failure -> Broken; a wait for a person ->
 *    Waiting (never Broken); a run in progress -> Running (Degraded once it is older than STALL_HOURS); partial -> Degraded; else Working.
 *  - A connection i -> i+1 is healthy only when the next stage's latest completed event names an event of stage i as its input.
 *  - The feedback connection (Apply learning -> Investigate) is healthy only when a later investigation recorded that it RETRIEVED a
 *    stored experience record and that the record changed a decision.
 *  - Loop efficiency (operational) and proven security improvement are separate numbers; see `efficiency`.
 *  - Nothing promotes: an improvement that passed waits for the owner ("awaiting human approval").
 */

export const STAGES = [
  { id: "investigate", label: "Investigate", short: "Investigate" },
  { id: "observe", label: "Observe", short: "Observe" },
  { id: "learn", label: "Learn", short: "Learn" },
  { id: "weaknesses", label: "Identify weaknesses", short: "Weaknesses" },
  { id: "improve", label: "Create improvements", short: "Improve" },
  { id: "test", label: "Test", short: "Test" },
  { id: "sentinel", label: "Sentinel verification", short: "Sentinel" },
  { id: "apply", label: "Apply learning", short: "Apply" },
] as const;
export type StageId = (typeof STAGES)[number]["id"];
export type Health = "working" | "running" | "waiting" | "degraded" | "broken" | "unverified";
export const STALL_HOURS = 6;
export const STALE_HOURS = 72;

export interface LoopEvent { id: string; at: string; stage: StageId; kind: "started" | "completed" | "failed" | "recovered" | "waiting"; partial?: boolean;
  inputs?: string[]; ref?: string; detail: string; evidence: string[] }
export type ImprovementState = "proposed" | "hypothesis" | "building" | "testing" | "awaiting_sentinel" | "passed" | "failed" | "inconclusive" | "blocked" | "awaiting_human_approval" | "approved" | "active" | "rejected";
export type Maturity = "proposed" | "tested_on_development_data" | "evaluated_on_unseen_data" | "verified" | "approved" | "active";
export interface Improvement { id: string; title: string; target: string; problem: string; hypothesis: string; candidate: string; baseline: string;
  prereg: { path: string; commit: string } | null; state: ImprovementState; maturity: Maturity; verdict: "pass" | "fail" | "insufficient" | "inconclusive" | null;
  security_capability: boolean; metrics: Record<string, number | string | boolean>; result_path: string | null;
  sentinel: { verdict: string; path: string; reviewer: string } | null; approval: "not_requested" | "awaiting" | "approved" | "rejected"; blocked_by: string | null;
  history: Array<{ at: string; state: ImprovementState; note: string }>; notes: string[];
  /** a repeat of an earlier improvement that failed or was insufficient: allowed only with new evidence named here */
  retry_of?: string; new_evidence?: string }
export interface Experience { id: string; recorded_at: string; source: string; summary: string; path: string }
export interface Retrieval { id: string; at: string; experience: string; used_by: string; decision: string; changed_decision: boolean; measured: string }
export interface Weakness { id: string; rank: number; title: string; component: string; evidence: string; impact: string; status: string }
export interface Component { id: string; label: string; status: Health; basis: string; evidence: string[] }
export interface Ledger { schema: "agentsmith-loop-ledger/1"; generated_at: string; events: LoopEvent[]; improvements: Improvement[]; experience: Experience[];
  retrievals: Retrieval[]; weaknesses: Weakness[]; components: Component[]; priorities: Array<{ rank: number; title: string; why: string; blocked_by: string | null }>; audit: string }

const t = (s: string) => Date.parse(s);
const latest = (es: LoopEvent[]) => [...es].sort((a, b) => t(b.at) - t(a.at) || b.id.localeCompare(a.id))[0];

export function stageHealth(events: readonly LoopEvent[], stage: StageId, now: Date): { health: Health; since: string | null; last: LoopEvent | null; reason: string } {
  const es = events.filter((e) => e.stage === stage);
  if (!es.length) return { health: "unverified", since: null, last: null, reason: "No recorded event for this stage." };
  const last = latest(es)!;
  switch (last.kind) {
    case "failed": return { health: "broken", since: last.at, last, reason: `Failed: ${last.detail}` };
    case "waiting": return { health: "waiting", since: last.at, last, reason: `Waiting for a person: ${last.detail}` };
    case "started": {
      const hours = (now.getTime() - t(last.at)) / 3_600_000;
      return hours > STALL_HOURS ? { health: "degraded", since: last.at, last, reason: `Started ${Math.round(hours)} h ago and never finished: ${last.detail}` }
        : { health: "running", since: last.at, last, reason: `Running: ${last.detail}` };
    }
    default: return last.partial ? { health: "degraded", since: last.at, last, reason: `Partial: ${last.detail}` } : { health: "working", since: last.at, last, reason: last.detail };
  }
}

export interface Connection { from: StageId; to: StageId; health: "healthy" | "broken" | "waiting" | "unverified"; reason: string; feedback: boolean }
export function connections(l: Pick<Ledger, "events" | "retrievals">, now: Date): Connection[] {
  return STAGES.map((s, i) => {
    const next = STAGES[(i + 1) % STAGES.length]!; const feedback = i === STAGES.length - 1;
    const a = stageHealth(l.events, s.id, now); const b = stageHealth(l.events, next.id, now);
    if (a.health === "broken") return { from: s.id, to: next.id, health: "broken", reason: `${s.label} failed, so nothing reaches ${next.label}.`, feedback };
    const doneB = l.events.filter((e) => e.stage === next.id && (e.kind === "completed" || e.kind === "recovered"));
    const fromIds = new Set(l.events.filter((e) => e.stage === s.id).map((e) => e.id));
    const fed = doneB.filter((e) => (e.inputs ?? []).some((x) => fromIds.has(x)));
    if (feedback) {
      const used = l.retrievals.filter((r) => r.changed_decision && fed.some((e) => e.id === r.used_by));
      if (used.length) return { from: s.id, to: next.id, health: "healthy", reason: `${used.length} stored experience record(s) retrieved by a later investigation and changed its decision (${used.map((r) => r.id).join(", ")}).`, feedback };
      return { from: s.id, to: next.id, health: a.health === "waiting" ? "waiting" : "unverified", reason: "No later investigation has recorded retrieving and using a stored lesson: the loop is not closed.", feedback };
    }
    if (b.health === "broken" && fed.length === 0) return { from: s.id, to: next.id, health: "broken", reason: `${next.label} failed before using ${s.label}'s output.`, feedback };
    if (fed.length) return { from: s.id, to: next.id, health: "healthy", reason: `${next.label} used ${s.label}'s output (${fed[fed.length - 1]!.id}).`, feedback };
    if (a.health === "waiting") return { from: s.id, to: next.id, health: "waiting", reason: a.reason, feedback };
    return { from: s.id, to: next.id, health: "unverified", reason: `No recorded hand-off from ${s.label} to ${next.label}.`, feedback };
  });
}

/**
 * Loop efficiency (operational). A cycle is an improvement that was registered. It is CLOSED when it has (1) a recorded verdict, (2) a
 * Sentinel review, (3) its result persisted, and (4) a later retrieval of what it taught. efficiency = closed / registered, shown only
 * with at least MIN_CYCLES registered; below that it is "Not enough data". Blocked cycles count as registered and not closed.
 * Proven security improvement is separate and is a count, never a percentage: improvements that passed on unseen data, were
 * confirmed by Sentinel and approved by the owner (active), with those awaiting approval listed beside it.
 */
export const MIN_CYCLES = 3;
export function efficiency(l: Pick<Ledger, "improvements" | "retrievals" | "experience">) {
  const reg = l.improvements.filter((i) => i.prereg);
  const learnedFrom = new Set(l.retrievals.filter((r) => r.changed_decision).map((r) => l.experience.find((x) => x.id === r.experience)?.source).filter(Boolean));
  const closed = reg.filter((i) => i.verdict && i.sentinel && i.result_path && learnedFrom.has(i.id));
  const parts = reg.map((i) => ({ id: i.id, verdict: !!i.verdict, sentinel: !!i.sentinel, persisted: !!i.result_path, learning_used: learnedFrom.has(i.id) }));
  const enough = reg.length >= MIN_CYCLES;
  return {
    operational: { registered: reg.length, closed: closed.length, value: enough ? closed.length / reg.length : null, enough_data: enough,
      label: enough ? `${closed.length} of ${reg.length} registered improvement cycles closed` : `Not enough data: ${reg.length} of the ${MIN_CYCLES} registered cycles needed`,
      calculation: "closed / registered; closed = recorded verdict AND Sentinel review AND result persisted AND what it taught was retrieved and changed a later decision", parts },
    security: { active: l.improvements.filter((i) => i.state === "active" && i.security_capability).length,
      awaiting_approval: l.improvements.filter((i) => i.state === "awaiting_human_approval" && i.security_capability).map((i) => i.id),
      /** security candidates that were graded on unseen data, by verdict: attempts, never counted as improvements */
      graded: (["pass", "fail", "insufficient", "inconclusive"] as const).reduce<Record<string, string[]>>((a, v) => ({ ...a,
        [v]: l.improvements.filter((i) => i.security_capability && i.prereg && i.verdict === v).map((i) => i.id) }), {}),
      rule: "A security capability improvement counts only when it passed on unseen data, Sentinel confirmed it and the owner approved it. Awaiting approval is listed, not counted." },
  };
}

export type Overall = "closed" | "waiting" | "broken" | "running" | "degraded" | "open" | "unverified";
export function loopView(l: Ledger, now: Date = new Date()) {
  const stages = STAGES.map((s) => ({ ...s, ...stageHealth(l.events, s.id, now) }));
  const conns = connections(l, now);
  const ageHours = (now.getTime() - t(l.generated_at)) / 3_600_000;
  const broken = stages.filter((s) => s.health === "broken").map((s) => s.id);
  const brokenConns = conns.filter((c) => c.health === "broken");
  const overall: Overall = broken.length || brokenConns.length ? "broken" : stages.some((s) => s.health === "running") ? "running"
    : stages.some((s) => s.health === "unverified") ? "unverified" : stages.some((s) => s.health === "degraded") ? "degraded"
    : conns.every((c) => c.health === "healthy") ? (stages.some((s) => s.health === "waiting") ? "waiting" : "closed")
    : conns.some((c) => c.health === "waiting") ? "waiting" : "open";
  return {
    generated_at: l.generated_at, now: now.toISOString(), stale: ageHours > STALE_HOURS, age_hours: Math.round(ageHours * 10) / 10,
    overall, broken_at: { stages: broken, connections: brokenConns.map((c) => `${c.from}->${c.to}`) },
    idle: !stages.some((s) => s.health === "running"),
    stages, connections: conns, efficiency: efficiency(l),
    improvements: l.improvements, experience: l.experience, retrievals: l.retrievals, weaknesses: [...l.weaknesses].sort((a, b) => a.rank - b.rank),
    components: l.components, priorities: [...l.priorities].sort((a, b) => a.rank - b.rank), audit: l.audit,
    rule: "Read-only. Derived from the committed loop ledger; nothing here promotes, runs or changes an engine.",
  };
}
export type LoopView = ReturnType<typeof loopView>;
