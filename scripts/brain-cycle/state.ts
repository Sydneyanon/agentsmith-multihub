/**
 * State of the Brain's continuous learning cycle between runs. The daily scheduled session keeps ONE file, `state.json`, on the branch
 * `brain-cycle/state` (contract: docs/architecture/brain-continuous-learning.md, "The scheduled cycle"). These helpers read and write it
 * and decide "nothing new". They never push, merge or deploy; committing the file to the branch is the session's step.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

export const STATE_SCHEMA = "agentsmith-brain-cycle-state/1";
export const STATE_BRANCH = "brain-cycle/state";

export interface CandidateState { id: string; stage: string; next_step: string }
export interface CycleInputs { main_sha: string; library_manifest_hash: string; candidates: CandidateState[] }
export interface CycleState extends CycleInputs {
  schema: typeof STATE_SCHEMA;
  /** sha256 of the generated records the last run wrote (library/records, the generated API record, eval/library-used.json) */
  records_hash: string | null;
  /** the top proposals and their next step, as of the last run */
  open_proposals: Array<{ id: string; ready: boolean; next_step: string }>;
  runs: number;
}

export const initialState = (): CycleState => ({ schema: STATE_SCHEMA, main_sha: "", library_manifest_hash: "", candidates: [], records_hash: null, open_proposals: [], runs: 0 });

/** Canonical JSON (stable key order as written here, two-space indent, final newline) so an unchanged state is a byte-identical file. */
export const stateJson = (s: CycleState): string => `${JSON.stringify({ schema: s.schema, main_sha: s.main_sha, library_manifest_hash: s.library_manifest_hash, candidates: s.candidates, records_hash: s.records_hash, open_proposals: s.open_proposals, runs: s.runs }, null, 2)}\n`;

export function parseState(text: string): CycleState {
  const d = JSON.parse(text) as Partial<CycleState>;
  if (d.schema !== STATE_SCHEMA) throw new Error(`state.json: schema ${String(d.schema)} is not ${STATE_SCHEMA}`);
  if (typeof d.main_sha !== "string" || typeof d.library_manifest_hash !== "string" || !Array.isArray(d.candidates)) throw new Error("state.json: malformed");
  return { ...initialState(), ...d } as CycleState;
}
/** A missing file is the initial state; a malformed one is an error (never silently reset). */
export const readState = (path: string): CycleState => (existsSync(path) ? parseState(readFileSync(path, "utf8")) : initialState());
export const writeState = (path: string, s: CycleState): void => writeFileSync(path, stateJson(s));

/** Reads state.json from a ref (default origin/brain-cycle/state) without checking it out; null when the branch or file does not exist. */
export function readStateFromRef(repo: string, ref = `origin/${STATE_BRANCH}`): CycleState | null {
  try { return parseState(execFileSync("git", ["show", `${ref}:state.json`], { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })); } catch { return null; }
}

export const sameCandidates = (a: readonly CandidateState[], b: readonly CandidateState[]): boolean =>
  JSON.stringify([...a].sort((x, y) => x.id.localeCompare(y.id))) === JSON.stringify([...b].sort((x, y) => x.id.localeCompare(y.id)));
/** Nothing new: the main SHA, the library manifest hash and every candidate's stage are what the last run saw. */
export const nothingNew = (s: CycleState, i: CycleInputs): boolean =>
  s.runs > 0 && s.main_sha === i.main_sha && s.library_manifest_hash === i.library_manifest_hash && sameCandidates(s.candidates, i.candidates);
