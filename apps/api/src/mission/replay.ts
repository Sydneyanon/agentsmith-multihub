import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { InvestigationRecord } from "../analysis/solidity/findings.js";
import { leadView, type LeadView } from "./investigation.js";

/**
 * The Mission Control replay: one recorded run (docs/research-runs/rehearsal-1/evidence.json), reduced to the stages the page
 * animates. Every value is read from that record by the pointer stated next to it; nothing is invented or scaled. The page always
 * labels it REPLAY. `replay.generated.ts` is the output; replay.test.ts regenerates it and fails on any difference.
 */

export const REPLAY_SOURCE = "docs/research-runs/rehearsal-1/evidence.json";

export type StageKey = "scout" | "map" | "propose" | "approve" | "investigate" | "dossier";
export interface ReplayStage { key: StageKey; title: string; recorded_ms: number; facts: Array<[string, string]>; pointer: string }
/** The recorded run in the same shape as GET /v1/research/runs/:id/investigation, so the hub renders both the same way. */
export interface ReplayInvestigation {
  source: "replay"; repository: string; commit: string;
  steps: Array<{ key: string; status: string; ms: number | null; live: false; worker: string }>;
  files: Array<{ path: string; text: string }>; functions: string[]; leads: LeadView[];
  sources: { files: string; functions: string; leads: string; steps: string };
}
export interface Replay {
  source: { path: string; sha256: string; recorded_at: string; result: string };
  investigation: ReplayInvestigation;
  label: string;
  target: { programme: string; repository: string; commit: string };
  stages: ReplayStage[];
}

type J = Record<string, any>;
const num = (v: unknown, what: string): number => { if (typeof v !== "number" || !Number.isFinite(v) || v < 0) throw new Error(`replay: ${what} missing`); return v; };
const str = (v: unknown, what: string): string => { if (typeof v !== "string" || !v) throw new Error(`replay: ${what} missing`); return v; };

export function buildReplay(root: string): Replay {
  const text = readFileSync(join(root, REPLAY_SOURCE), "utf8");
  const e = JSON.parse(text) as J;
  const step = (k: number): J => { const x = (e.steps as J[]).find((y) => y.n === k); if (!x) throw new Error(`replay: step ${k} missing`); return x; };
  const run = step(28).outputs.steps as J[];
  const runStep = (key: string): J => { const x = run.find((y) => y.step === key); if (!x) throw new Error(`replay: run step ${key} missing`); return x; };
  const p = e.programme as J;
  const target = (e.mappings as J[]).find((m) => m.repository === e.pin.repository);
  if (!target) throw new Error("replay: pinned repository has no mapping");
  const structural = e.engine_accounting_run.structural as J;
  const challenge = e.engine_accounting_run.challenge as J;
  const outcomes = challenge.evaluations_by_evaluator_outcome as Record<string, number>;
  const byOutcome = (o: string) => Object.entries(outcomes).filter(([k]) => k.endsWith(`:${o}`)).reduce((t, [, v]) => t + v, 0);
  const d = e.dossier_summary as J;
  const sum = (...ks: number[]) => ks.reduce((t, k) => t + num(step(k).ms, `step ${k} ms`), 0);

  // the investigation, from the run's own records: examined files and functions, the dossier's finding records, the step timings
  const examined = JSON.parse(readFileSync(join(root, "docs/research-runs/rehearsal-1/engines/structural-examined.json"), "utf8")) as { files: string[]; functions: string[] };
  const dossier = JSON.parse(readFileSync(join(root, "docs/research-runs/rehearsal-1/dossier.json"), "utf8")) as { findings: { investigations: InvestigationRecord[] } };
  const investigation: ReplayInvestigation = {
    source: "replay", repository: str(e.pin.repository, "repository"), commit: str(e.pin.commit, "commit"),
    steps: run.map((x) => ({ key: str(x.step, "step"), status: str(x.status, "status"), ms: num(x.ms, "ms"), live: false as const, worker: "remote-local" })),
    // the fixture repository the rehearsal served (scripts/first-investigation-rehearsal.ts: eval/dev/contracts)
    files: examined.files.map((path) => ({ path, text: readFileSync(join(root, "eval/dev", path), "utf8") })),
    functions: examined.functions.map((f) => f.split(" ")[0]!),
    leads: dossier.findings.investigations.map((r) => leadView(r, new Map())),
    sources: { files: "eval/dev/contracts (served as acme/rehearsal-vault)", functions: "engines/structural-examined.json", leads: "dossier.json findings.investigations", steps: "evidence.json steps[n=28].outputs.steps" },
  };
  return {
    source: { path: REPLAY_SOURCE, sha256: createHash("sha256").update(text).digest("hex"), recorded_at: str(e.started_at, "started_at"), result: str(e.result, "result") },
    investigation,
    label: "REPLAY of a recorded rehearsal: a synthetic fixture repository on an isolated network. Not a real bounty and not live.",
    target: { programme: `${str(p.project_name, "programme")} (${str(p.canonical_key, "key")})`, repository: str(e.pin.repository, "repository"), commit: str(e.pin.commit, "commit") },
    stages: [
      { key: "scout", title: "Scout finds the programme", recorded_ms: sum(5), pointer: "steps[n=5], programme",
        facts: [["Programme", str(p.project_name, "name")], ["Source", str(p.canonical_key, "key").split(":")[0]!], ["Max reward", `$${Number(p.max_reward).toLocaleString("en-US")}`],
          ["Verification", str(p.verification, "verification")], ["Eligibility", str(p.eligibility.tier, "tier")]] },
      { key: "map", title: "Repository mapped", recorded_ms: sum(6), pointer: "steps[n=6], mappings",
        facts: [["Repository", str(target.repository, "repo")], ["Evidence", str(target.verification_status, "status")], ["Confidence", str(target.confidence, "confidence")],
          ["Repositories found", String((e.mappings as J[]).length)]] },
      { key: "propose", title: "Proposed for approval; nothing runs yet", recorded_ms: sum(7), pointer: "steps[n=7].outputs.proposed",
        facts: [["Proposals", String(num(step(7).outputs.proposed, "proposed"))], ["Runs started", "0 (needs owner approval)"]] },
      { key: "approve", title: "Commit pinned; owner approves and signs", recorded_ms: sum(8, 12, 16, 17, 18), pointer: "steps[n=8,12,16,17,18], pin, approval",
        facts: [["Commit", str(e.pin.commit, "commit").slice(0, 12)], ["Decision", str(e.approval.decision_id, "decision").slice(0, 8)], ["Signed statement", str(e.approval.signed_statement_sha256, "sha").slice(0, 12)]] },
      { key: "investigate", title: "Investigation", pointer: "steps[n=28].outputs.steps, engine_accounting_run",
        recorded_ms: num(runStep("acquire_repository").ms, "acquire") + num(runStep("analyze_structure").ms, "analyze") + num(runStep("challenge_leads").ms, "challenge"),
        facts: [["Files sealed", String(num(e.snapshot.file_count, "files"))], ["Contracts", String(num(structural.contracts, "contracts"))], ["Functions", String(num(structural.functions, "functions"))],
          ["Leads (structural)", String(num(structural.hypotheses, "hypotheses"))], ["Challenges", String(num(challenge.evaluations_recorded, "evaluations"))],
          ["Supported", String(byOutcome("supports"))], ["Weakened", String(byOutcome("weakens"))], ["Inconclusive", String(byOutcome("inconclusive"))]] },
      { key: "dossier", title: "Dossier built", recorded_ms: num(runStep("build_dossier").ms, "dossier"), pointer: "dossier_summary",
        facts: [["Entries", String(num(d.entries, "entries"))], ["Corroborated (same family, not independent)", String(num(d.verdicts.corroborated_same_family, "corr"))],
          ["Weakened", String(num(d.verdicts.weakened, "weak"))], ["Open", String(num(d.verdicts.open, "open"))], ["Coverage", str(d.coverage.status, "coverage")]] },
    ],
  };
}

export function renderReplayModule(r: Replay): string {
  return ["// GENERATED by apps/api/src/mission/replay-main.ts from docs/research-runs/rehearsal-1/evidence.json. Do not edit by hand:",
    "// replay.test.ts regenerates it and fails on any difference. Regenerate with `npm run mission:replay`.", 'import type { Replay } from "./replay.js";', "",
    `export const REPLAY: Replay = ${JSON.stringify(r, null, 1)};`, ""].join("\n");
}
