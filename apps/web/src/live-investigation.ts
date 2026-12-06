import { h } from "./dom.js";
import { describeError } from "./api.js";
import { exactTime } from "./format.js";
import type { Ctx } from "./ctx.js";
import type { Mission, MissionRun } from "./types.js";
import { investigationPanel, STEP_NAME, type InvModel } from "./view-investigation.js";
import { num, staleSince, updatedText, type Source } from "./num.js";

/**
 * The Brain page's Live investigation section (Grok b06039ef #8 item 2, #9, #10, #17). Display only: it reads
 * GET /v1/mission (current.active, current.last_finished) and GET /v1/research/runs/:id/investigation, and it issues
 * no other request. It reuses the bounty replay's investigationPanel. Real run records only: when nothing runs it says idle
 * and shows the last completed run once; when there is no run record at all it says so (the rehearsal replay is not substituted).
 * A run linked to a bounty is LIVE (with its project name; the hub is behind login); a run with no bounty link is TEST.
 */
export const POLL_MS = 15_000;
/** the run list is a live query polled every POLL_MS: older than two polls means the page is not getting fresh records */
export const STALE_MS = 2 * POLL_MS;
/** agent stages that are not workflow steps yet (Grok #17 section 4 (a)): shown as not recorded, never as a status */
export const AGENT_STAGES = ["REPRODUCER", "CHALLENGER", "SENTINEL"] as const;

export type RunLabel = { kind: "LIVE" | "TEST"; text: string };
export const runLabel = (r: { bounty_id?: string | null; project_name?: string | null }): RunLabel =>
  r.bounty_id ? { kind: "LIVE", text: `LIVE · ${r.project_name ?? "bounty"}` } : { kind: "TEST", text: "TEST" };

/** the step a run is on now: the one whose lease a worker holds, else the first unfinished one */
export function currentStep(r: MissionRun): string {
  const s = r.steps.find((x) => x.live) ?? r.steps.find((x) => x.status !== "succeeded");
  if (!s) return "all steps done";
  return `${STEP_NAME[s.key] ?? s.key.toUpperCase()} ${s.live ? "running" : s.status.replace(/_/g, " ")}`;
}

/** keep the viewer's choice while that run is still active; otherwise the newest active run */
export function pickRun(active: MissionRun[], selected: string | null): string | null {
  return active.some((r) => r.id === selected) ? selected : active[0]?.id ?? null;
}

type StepRec = InvModel["steps"][number] & { attempt?: number | null; started_at?: string | null; completed_at?: string | null };
/** what a tapped step shows: its record, as returned by the investigation endpoint. Numbers go through num() with that record as source. */
export function stepRecord(s: StepRec, src: Source | null = null): Array<[string, string | HTMLElement]> {
  const rows: Array<[string, string | HTMLElement]> = [["step", STEP_NAME[s.key] ?? s.key], ["status", s.live ? "running (a worker holds the lease now)" : s.status.replace(/_/g, " ")]];
  if (s.attempt !== undefined && s.attempt !== null) rows.push(["attempt", num(s.attempt, src)]);
  rows.push(["started", s.started_at ? exactTime(s.started_at) : "not started"], ["completed", s.completed_at ? exactTime(s.completed_at) : "not completed"]);
  if (s.ms !== null) rows.push(["duration", num(s.ms, src, "ms")]);
  if (s.live && s.worker) rows.push(["worker", s.worker]);
  return rows;
}
/** identifiers (repository, run id, worker) are names, not counts: marked for the no-source walker */
const ident = (t: string) => h("span", { "data-ident": "" }, t);
const runName = (r: { repository: string | null; id: string }) => ident(r.repository ?? `run ${r.id.slice(0, 8)}`);

export interface LiveSectionOpts { pollMs?: number; visible?: () => boolean; schedule?: (f: () => void, ms: number) => void; now?: () => Date }

export function liveInvestigationSection(ctx: Ctx, opts: LiveSectionOpts = {}): HTMLElement {
  const pollMs = opts.pollMs ?? POLL_MS;
  const visible = opts.visible ?? (() => typeof document === "undefined" || document.visibilityState !== "hidden");
  const schedule = opts.schedule ?? ((f, ms) => { setTimeout(f, ms); });
  const now = opts.now ?? (() => new Date());
  const updated = h("span", { class: "small muted lv-upd" }, "updated: not yet");
  const picker = h("div", { class: "lv-pick", role: "group", "aria-label": "Runs in progress" });
  const state = h("p", { class: "lv-state" }, "Loading…");
  const holder = h("div", { class: "lv-panel" });
  const agents = h("div", { class: "lv-agents", "aria-label": "Agent stages" }, ...AGENT_STAGES.map((a) => h("div", { class: "ag off" }, h("b", {}, a), h("small", {}, "not recorded for this run"))));
  const record = h("div", { class: "lv-record", "aria-live": "polite" });
  const root = h("section", { class: "panel lv", "aria-label": "Live investigation" },
    h("div", { class: "lv-head" }, h("h2", {}, "Live investigation"), updated), picker, state, holder, agents, record,
    h("p", { class: "small muted" }, "Display only: nothing here starts, stops or reorders work. LIVE = a run linked to a bounty; TEST = a run with no bounty link."));

  let selected: string | null = null; let shownId: string | null = null; let panel: ReturnType<typeof investigationPanel> | null = null; let model: InvModel | null = null;
  let tapped: string | null = null; let started = false; let recSrc: Source | null = null;

  const showRecord = () => {
    const s = tapped && model ? (model.steps as StepRec[]).find((x) => x.key === tapped) : null;
    record.replaceChildren(...(s ? [h("h3", { class: "bn-h3" }, `${STEP_NAME[s.key] ?? s.key} · the record`), h("dl", { class: "bn-dl" }, ...stepRecord(s, recSrc).flatMap(([k, v]) => [h("dt", {}, k), h("dd", k === "worker" ? { "data-ident": "" } : {}, v)]))] : []));
  };
  holder.addEventListener("click", (ev) => {
    const ag = (ev.target as HTMLElement).closest?.("[data-step]") as HTMLElement | null;
    if (!ag) return; tapped = tapped === ag.dataset.step ? null : ag.dataset.step ?? null; showRecord();
  });
  holder.addEventListener("keydown", (ev) => { if ((ev.key === "Enter" || ev.key === " ") && (ev.target as HTMLElement).dataset?.step) { ev.preventDefault(); (ev.target as HTMLElement).click(); } });

  const showModel = (m: InvModel, id: string) => {
    model = m; recSrc = { query: `GET /v1/research/runs/${id}/investigation`, generated_at: now().toISOString() };
    holder.dataset.src = `GET /v1/research/runs/${id}/investigation @ ${recSrc.generated_at}`; // the reused panel: one record, one source
    if (!panel || shownId !== id) { panel = investigationPanel(m); holder.replaceChildren(panel.el); shownId = id; tapped = null; } else panel.setModel(m);
    panel.update(null); showRecord();
  };
  const loadRun = (id: string) => ctx.api.get<InvModel>(`/v1/research/runs/${encodeURIComponent(id)}/investigation`).then((m) => showModel(m, id));

  const tick = async () => {
    let mission: Mission;
    try { mission = await ctx.api.get<Mission>("/v1/mission"); } catch (e) {
      state.textContent = `No data: the run list could not be loaded (${describeError(e).title}).`; picker.replaceChildren(); return;
    }
    const stale = staleSince(mission.generated_at, STALE_MS, now());
    updated.textContent = stale ? `${updatedText(mission.generated_at)} · ${stale}` : updatedText(mission.generated_at);
    const active = mission.current?.active ?? [];
    selected = pickRun(active, selected);
    picker.replaceChildren(...(active.length > 1 ? active.map((r) => {
      const l = runLabel(r);
      const b = h("button", { type: "button", class: `chip-link lv-chip ${l.kind === "LIVE" ? "is-live" : "is-test"}${r.id === selected ? " is-on" : ""}`, "aria-pressed": r.id === selected ? "true" : "false" },
        h("b", {}, l.text), " · ", runName(r), ` · ${currentStep(r)}`);
      b.addEventListener("click", () => { selected = r.id; void tick(); });
      return b;
    }) : []));
    if (selected) {
      const r = active.find((x) => x.id === selected)!; const l = runLabel(r);
      state.replaceChildren(h("span", { class: `badge ${l.kind === "LIVE" ? "tone-amber" : "tone-cyan"}` }, l.text), " ", runName(r), ` · started ${r.started_at ? exactTime(r.started_at) : "not yet"} · ${currentStep(r)}`);
      try { await loadRun(selected); } catch (e) { holder.replaceChildren(h("p", { class: "muted" }, `No data: the run record could not be loaded (${describeError(e).title}).`)); panel = null; shownId = null; }
      return;
    }
    const last = mission.current?.last_finished ?? null;
    if (!last) { state.textContent = "Idle. Nothing is running, and there is no run record yet."; holder.replaceChildren(); delete holder.dataset.src; panel = null; shownId = null; model = null; showRecord(); return; }
    const l = runLabel(last);
    state.replaceChildren("Idle. Nothing is running. Last completed: ", h("span", { class: `badge ${l.kind === "LIVE" ? "tone-amber" : "tone-cyan"}` }, l.text), " ", runName(last), ` · ${last.status.replace(/_/g, " ")} ${exactTime(last.ended_at)}`);
    if (shownId !== last.id) { try { await loadRun(last.id); } catch (e) { holder.replaceChildren(h("p", { class: "muted" }, `No data: the run record could not be loaded (${describeError(e).title}).`)); } }
  };
  const loop = () => {
    if (started && !root.isConnected) return; if (root.isConnected) started = true;
    if (visible()) void tick();
    schedule(loop, pollMs);
  };
  loop();
  return root;
}
