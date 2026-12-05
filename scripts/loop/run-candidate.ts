/**
 * B11, the one-command loop (first increment: development only, the sealed step gated and never run).
 *
 *   npx tsx scripts/loop/run-candidate.ts <candidate-id> [--dry-run] [--append]
 *
 * Stages, each writing eval/loop/runs/<id>/<NN-stage>.json with the sha256 of its inputs and of its output. A stage whose input
 * fingerprint (its own input files plus the output sha256 of the stages it reads) is unchanged is resumed from its record; a changed
 * input recomputes it, which changes its output sha256 and so invalidates every later stage.
 *
 *   01-resolve      the candidate (scripts/loop/loop-candidates.ts: an adapter, or an LX-* improvement in eval/loop/ledger.json)
 *   02-dev-cells    development cells only, from committed records (no engine runs)
 *   03-claim        what the candidate claims from the dev numbers: label DEV, maturity tested_on_development_data, never VALIDATED
 *   04-sealed-gate  REFUSES unless prereg.json pins every frozen file at its current sha256 AND eval/loop/runs/<id>/lead-pass.json names
 *                   that prereg.json's sha256. Even when allowed it reads no sealed data: it prints the command that would run and stops.
 *   05-sentinel     the packet a fresh reviewer would get (frozen files + sha256 + raw output paths; the author's claim withheld). No agent.
 *   06-ledger       proposed ledger events, validated with apps/api/src/brain/loop/validate.ts against eval/loop/ledger.json plus the
 *                   proposal in memory. eval/loop/ledger.json is written only with --append (never with --dry-run). Nothing is marked
 *                   approved, active or promoted.
 *   07-memory       eval/loop/runs/<id>/memory-proposal.json only; eval/loop/memory and the production Brain are not touched.
 *
 * Promotion to live stays TSK's.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { validateLedger } from "../../apps/api/src/brain/loop/validate.js";
import type { Ledger, LoopEvent } from "../../apps/api/src/brain/loop/loop.js";
import { SENTINEL_CHECKS, SENTINEL_VERSION } from "../brain-cycle/sentinel.js";
import { ADAPTERS, existsRepo, isSealedPath, loadLedger, readRepoFile, resolveCandidate, sha256, type ClaimDraft, type DevCells, type ResolvedCandidate } from "./loop-candidates.js";

export const LOOP_VERSION = "b11-loop/1";
export const STAGES = ["01-resolve", "02-dev-cells", "03-claim", "04-sealed-gate", "05-sentinel", "06-ledger", "07-memory"] as const;
export type StageName = (typeof STAGES)[number];
const REPO = resolve(new URL("../..", import.meta.url).pathname);
/** the loop's own code: a change to it recomputes every stage (fingerprinted from this checkout, whatever `root` is) */
const CODE = ["scripts/loop/run-candidate.ts", "scripts/loop/loop-candidates.ts"];
const codeSha = () => sha256(CODE.map((p) => sha256(readFileSync(join(REPO, p)))).join(","));

/** JSON with sorted keys, so a hash does not depend on key order. */
export function canonical(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map(canonical).join(",")}]`;
  if (x && typeof x === "object") return `{${Object.keys(x).sort().map((k) => `${JSON.stringify(k)}:${canonical((x as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(x ?? null);
}

export interface StageRecord<T = unknown> { schema: "agentsmith-loop-stage/1"; version: string; code_sha256: string; candidate: string; stage: StageName;
  inputs: Record<string, string>; input_sha256: string; output: T; output_sha256: string; computed_at: string }
export interface RunOptions { root?: string; dryRun?: boolean; append?: boolean; now?: Date; adapters?: Readonly<Record<string, ResolvedCandidate>>; log?: (s: string) => void }
export interface RunResult { dir: string; stages: Record<StageName, { resumed: boolean; record: StageRecord }> }

const fileSha = (root: string, rel: string | null): string => {
  if (!rel) return "none";
  if (isSealedPath(rel)) return "sealed: not hashed";
  return existsRepo(root, rel) ? sha256(readRepoFile(root, rel)) : "missing";
};
export const runDir = (root: string, id: string) => join(root, "eval/loop/runs", id.replace(/[^A-Za-z0-9._-]/g, "_"));

// ---------------------------------------------------------------- the sealed gate (pure apart from hashing repo files)
export interface GateResult { allowed: boolean; refusals: string[]; prereg_sha256: string | null; pinned: Array<{ path: string; pinned: string; now: string }>; command: string | null; note: string }
export function sealedGate(root: string, c: ResolvedCandidate, leadPassRel: string): GateResult {
  const refusals: string[] = []; const pinned: GateResult["pinned"] = [];
  const note = "This increment never runs the sealed grader and never opens sealed data; when allowed it only prints the command.";
  if (!c.prereg_json || !existsRepo(root, c.prereg_json)) return { allowed: false, refusals: [`no prereg.json for ${c.id}`], prereg_sha256: null, pinned, command: null, note };
  const raw = readRepoFile(root, c.prereg_json); const preregSha = sha256(raw);
  let files: Record<string, string> = {};
  try { files = (JSON.parse(raw.toString("utf8")) as { files?: Record<string, string> }).files ?? {}; } catch { refusals.push(`${c.prereg_json} is not JSON`); }
  if (!Object.keys(files).length) refusals.push(`${c.prereg_json} pins no files`);
  for (const [p, want] of Object.entries(files)) {
    if (isSealedPath(p)) { refusals.push(`${p} is a sealed path: its pin is not verified by this increment (no sealed file is opened)`); pinned.push({ path: p, pinned: want, now: "sealed: not hashed" }); continue; }
    const now = fileSha(root, p); pinned.push({ path: p, pinned: want, now });
    if (now !== want) refusals.push(`${p}: pinned ${want.slice(0, 12)}, now ${now === "missing" ? "missing" : now.slice(0, 12)}`);
  }
  if (c.improvement?.verdict) refusals.push(`${c.id} was already graded (${c.improvement.verdict}): its unseen material is spent; a new experiment needs retry_of and new_evidence (validate.ts)`);
  for (const f of c.frozen) if (!(f in files)) refusals.push(`frozen file ${f} is not pinned by ${c.prereg_json}`);
  if (!existsRepo(root, leadPassRel)) refusals.push(`no lead approval: ${leadPassRel} is absent`);
  else {
    let lp: { prereg_sha256?: unknown; by?: unknown } = {};
    try { lp = JSON.parse(readRepoFile(root, leadPassRel).toString("utf8")) as typeof lp; } catch { refusals.push(`${leadPassRel} is not JSON`); }
    if (lp.prereg_sha256 !== preregSha) refusals.push(`${leadPassRel} names prereg sha256 ${String(lp.prereg_sha256 ?? "none").slice(0, 12)}, the current prereg.json is ${preregSha.slice(0, 12)}`);
    if (typeof lp.by !== "string" || !lp.by.trim()) refusals.push(`${leadPassRel} names no approver (by)`);
  }
  if (!refusals.length && !c.sealed_command) refusals.push(`no sealed grader command is registered for ${c.id}`);
  const allowed = refusals.length === 0;
  return { allowed, refusals, prereg_sha256: preregSha, pinned, command: allowed ? c.sealed_command : null, note };
}

// ---------------------------------------------------------------- ledger proposal
export function proposeEvents(c: ResolvedCandidate, claimSha: string, gate: GateResult, gateRecordSha: string, ledger: Ledger, now: Date, evidence: { claim: string; gate: string }): LoopEvent[] {
  const last = ledger.events.at(-1)?.at; const t = new Date(Math.max(now.getTime(), last ? Date.parse(last) : 0)).toISOString().replace(/\.\d+Z$/, "Z");
  const slug = c.id.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const improve: LoopEvent = { id: `b11-${slug}-dev-claim-${claimSha.slice(0, 8)}`, at: t, stage: "improve", kind: "completed",
    ...(c.prereg_md ? { ref: c.prereg_md } : {}),
    detail: `B11 loop: ${c.name}: development claim drafted (DEV, tested_on_development_data, not validated). Not approved, not active, not promoted.`,
    evidence: [evidence.claim] };
  const test: LoopEvent = { id: `b11-${slug}-sealed-gate-${gateRecordSha.slice(0, 8)}`, at: t, stage: "test", kind: "waiting", inputs: [improve.id],
    detail: gate.allowed ? `B11 loop: sealed grading allowed by the lead's pass but not run by this increment; command recorded for TSK/lead to run.`
      : `B11 loop: sealed grading refused (${gate.refusals.length} reason(s)): ${gate.refusals[0]}`,
    evidence: [evidence.gate] };
  return [improve, test];
}
export function validateProposal(ledger: Ledger, events: readonly LoopEvent[]): string[] {
  return validateLedger({ ...ledger, events: [...ledger.events, ...events] });
}

// ---------------------------------------------------------------- the runner
export function runCandidate(id: string, opts: RunOptions = {}): RunResult {
  const root = opts.root ?? REPO; const now = opts.now ?? new Date(); const log = opts.log ?? ((s: string) => console.log(s));
  const append = !!opts.append && !opts.dryRun;
  const dir = runDir(root, id); mkdirSync(dir, { recursive: true });
  const rel = (p: string) => p.slice(root.length + 1);
  const out = {} as RunResult["stages"];
  const code_sha256 = codeSha();

  function stage<T>(name: StageName, inputs: Record<string, string>, compute: () => T): StageRecord<T> {
    const path = join(dir, `${name}.json`); const input_sha256 = sha256(canonical({ version: LOOP_VERSION, code: code_sha256, stage: name, inputs }));
    try {
      const prev = JSON.parse(readFileSync(path, "utf8")) as StageRecord<T>;
      if (prev.input_sha256 === input_sha256 && prev.output_sha256 === sha256(canonical(prev.output))) {
        out[name] = { resumed: true, record: prev }; log(`[loop] ${id} ${name}: resumed (inputs unchanged)`); return prev;
      }
    } catch { /* no record yet */ }
    const output = compute();
    const rec: StageRecord<T> = { schema: "agentsmith-loop-stage/1", version: LOOP_VERSION, code_sha256, candidate: id, stage: name, inputs, input_sha256, output, output_sha256: sha256(canonical(output)), computed_at: now.toISOString() };
    writeFileSync(path, `${JSON.stringify(rec, null, 1)}\n`); out[name] = { resumed: false, record: rec }; log(`[loop] ${id} ${name}: computed`);
    return rec;
  }
  const up = (n: StageName) => ({ [`stage:${n}`]: out[n]!.record.output_sha256 });

  const c = resolveCandidate(root, id, opts.adapters ?? ADAPTERS);
  const r1 = stage("01-resolve", Object.fromEntries([c.prereg_json, c.prereg_md, c.decision, ...c.frozen, ...(c.source === "ledger" ? ["eval/loop/ledger.json"] : [])]
    .filter((p): p is string => !!p).map((p) => [p, fileSha(root, p)])), () => ({
    id: c.id, name: c.name, source: c.source, prereg_md: c.prereg_md, prereg_json: c.prereg_json, decision: c.decision,
    frozen: c.frozen.map((p) => ({ path: p, sha256: fileSha(root, p) })), sealed_command: c.sealed_command,
    ledger_state: c.improvement ? { state: c.improvement.state, verdict: c.improvement.verdict, approval: c.improvement.approval } : null,
  }));
  void r1;

  // dev inputs are hashed by dev() itself; run it once to learn them, then fingerprint (cheap: committed JSON only)
  const dev = c.dev(root);
  const r2 = stage<DevCells>("02-dev-cells", { ...up("01-resolve"), ...dev.inputs }, () => dev);
  const r3 = stage<ClaimDraft>("03-claim", up("02-dev-cells"), () => c.claim(r2.output));

  const leadPass = rel(join(dir, "lead-pass.json"));
  const r4 = stage<GateResult>("04-sealed-gate", { ...up("01-resolve"), ...up("03-claim"), [c.prereg_json ?? "prereg.json"]: fileSha(root, c.prereg_json), [leadPass]: fileSha(root, leadPass),
    ...Object.fromEntries(c.frozen.map((p) => [p, fileSha(root, p)])) }, () => sealedGate(root, c, leadPass));
  log(r4.output.allowed ? `[loop] ${id} sealed gate: ALLOWED, not run by this increment. Command: ${r4.output.command}`
    : `[loop] ${id} sealed gate: REFUSED\n${r4.output.refusals.map((x) => `  - ${x}`).join("\n")}`);

  const recPath = (n: StageName) => rel(join(dir, `${n}.json`));
  const r5 = stage("05-sentinel", { ...up("01-resolve"), ...up("02-dev-cells"), ...up("04-sealed-gate") }, () => {
    const packet = {
      schema: "agentsmith-loop-sentinel-packet/1", candidate: id, checks_version: SENTINEL_VERSION, checks: SENTINEL_CHECKS,
      frozen: [...new Set([...(c.prereg_json ? [c.prereg_json] : []), ...c.frozen])].map((p) => ({ path: p, sha256: fileSha(root, p) })),
      raw_outputs: [{ path: recPath("02-dev-cells"), output_sha256: r2.output_sha256, inputs: r2.inputs }],
      sealed_gate: { allowed: r4.output.allowed, record: recPath("04-sealed-gate"), output_sha256: r4.output_sha256 },
      withheld: ["03-claim.json (the author's claim and reasoning)", "decision and notes files"],
      instruction: "Recompute the development cells from the raw inputs at the listed sha256 and decide independently. No agent is spawned by this increment.",
    };
    writeFileSync(join(dir, "sentinel-packet.json"), `${JSON.stringify(packet, null, 1)}\n`);
    return { packet: rel(join(dir, "sentinel-packet.json")), packet_sha256: sha256(canonical(packet)), spawned: false };
  });
  void r5;

  const ledgerSha = fileSha(root, "eval/loop/ledger.json");
  const r6 = stage("06-ledger", { ...up("03-claim"), ...up("04-sealed-gate"), "eval/loop/ledger.json": ledgerSha }, () => {
    const ledger = loadLedger(root);
    const events = proposeEvents(c, r3.output_sha256, r4.output, r4.output_sha256, ledger, now, { claim: recPath("03-claim"), gate: recPath("04-sealed-gate") });
    const present = events.filter((e) => ledger.events.some((x) => x.id === e.id)).map((e) => e.id);
    const problems = present.length === events.length ? [] : validateProposal(ledger, events.filter((e) => !present.includes(e.id)));
    const proposal = { schema: "agentsmith-loop-ledger-proposal/1", candidate: id, events, already_in_ledger: present, validation: { against: "eval/loop/ledger.json", ledger_sha256: ledgerSha, problems },
      note: "Proposed only. Appended to eval/loop/ledger.json only with --append (not with --dry-run); then run `npm run loop:ledger` to recompile. Nothing is approved, active or promoted." };
    writeFileSync(join(dir, "ledger-proposal.json"), `${JSON.stringify(proposal, null, 1)}\n`);
    return { proposal: rel(join(dir, "ledger-proposal.json")), events: events.map((e) => e.id), problems, already_in_ledger: present };
  });
  if (r6.output.problems.length) log(`[loop] ${id} ledger proposal INVALID:\n${r6.output.problems.map((x) => `  - ${x}`).join("\n")}`);
  if (append) {
    const ledger = loadLedger(root);
    const proposal = JSON.parse(readFileSync(join(root, r6.output.proposal), "utf8")) as { events: LoopEvent[] };
    const fresh = proposal.events.filter((e) => !ledger.events.some((x) => x.id === e.id));
    if (r6.output.problems.length) log(`[loop] ${id} --append refused: the proposal does not validate`);
    else if (!fresh.length) log(`[loop] ${id} --append: already in the ledger, nothing written`);
    else {
      const next: Ledger = { ...ledger, events: [...ledger.events, ...fresh] };
      const p = validateLedger(next); if (p.length) throw new Error(`[loop] refusing to write an invalid ledger: ${p.join("; ")}`);
      writeFileSync(join(root, "eval/loop/ledger.json"), `${JSON.stringify(next, null, 1)}\n`);
      log(`[loop] ${id} appended ${fresh.length} event(s) to eval/loop/ledger.json; run \`npm run loop:ledger\``);
    }
  }

  stage("07-memory", { ...up("03-claim"), ...up("04-sealed-gate") }, () => {
    const claim = r3.output;
    const proposal = {
      schema: "agentsmith-loop-memory-proposal/1", status: "proposal_only", candidate: id,
      target: "eval/loop/memory (NOT written by this increment); the production Brain is not touched",
      warning: "apps/api/src/brain/loop/planner.ts reads a lesson WITHOUT a verdict as a pass: this record must not be copied into eval/loop/memory before a graded verdict exists (B12, after a verified B9 gain).",
      record: { id: `EXP-PROPOSED-${id}`, kind: "lesson", recorded_at: null, source: id,
        summary: `${c.name}: development evidence only. ${claim.claims.join("; ")}. Checks: ${claim.checks.map((k) => `${k.rule}: ${k.result}`).join("; ") || "none"}.`,
        lesson: { blind_spot: c.improvement?.problem ?? c.blind_spot ?? "not stated", candidate: c.name, candidate_state: `development only; sealed gate ${r4.output.allowed ? "allowed, not run" : "refused"}; not graded, not approved`,
          claim_limit: claim.limits.join("; "), evidence: "development data", experiment: id } },
    };
    writeFileSync(join(dir, "memory-proposal.json"), `${JSON.stringify(proposal, null, 1)}\n`);
    return { proposal: rel(join(dir, "memory-proposal.json")), proposal_sha256: sha256(canonical(proposal)) };
  });
  return { dir, stages: out };
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  const args = process.argv.slice(2); const id = args.find((a) => !a.startsWith("--"));
  if (!id) { console.error("usage: run-candidate.ts <candidate-id> [--dry-run] [--append]"); process.exit(2); }
  const r = runCandidate(id, { dryRun: args.includes("--dry-run"), append: args.includes("--append") });
  console.log(`[loop] ${id}: ${STAGES.map((s) => `${s}${r.stages[s]?.resumed ? " (resumed)" : ""}`).join(", ")}; records in ${r.dir.slice(REPO.length + 1)}`);
}
