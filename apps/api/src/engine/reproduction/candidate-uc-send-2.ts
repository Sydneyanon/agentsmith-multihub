import { runForgeTest, type ForgeRun } from "../tools/foundry.js";
import { sha256 } from "../tools/run-tool.js";
import type { VerifiedTools } from "../tools/tools-image.js";
import { argumentFor } from "./candidate-ac-role-2.js";
import { derive, type Derived } from "./derive.js";
import { preregistrationDigest, TEMPLATES } from "./registry.js";
import { compileTarget } from "./run-template.js";
import { authorTest, cheatcodeViolations, type AbiEntry, type TemplateAuthorInput } from "./template-author.js";

/**
 * CANDIDATE template T-UC-SEND@2-candidate (Stage 4C; measurement only; never evidence; not registered; not used by any workflow step).
 *
 * Why it exists: the Stage 3 cycle (2026-12-04) found the frozen T-UC-SEND@1 abstaining on every unchecked-call anchor. On the development
 * half the reasons were: the anchor takes parameters or is payable (41), the constructor takes parameters (12), and no payable no-input
 * function exists to create a credit (10). This candidate changes ONE thing, the way arguments are supplied, in the two places where
 * the frozen author refuses to supply them:
 *   1. the anchor call: inputs are encoded by the fixed argument policy below, and a payable anchor is called with value 0;
 *   2. the credit set-up: a payable function WITH inputs, all covered by the policy, becomes a credit function too (the frozen strategy
 *      uses payable no-input functions only), called exactly as the frozen strategy calls credit functions (the recipient with
 *      1 ether, then the honest account with 2 ether).
 * Everything else is the frozen template: the harness is the frozen author's own output for the same contract (authored against an ABI
 * in which those functions' inputs are removed and the anchor is made non-payable), with the call data of those functions rewritten;
 * the observations and the outcome are the frozen derivation's (O-SILENT@1). The constructor rule is unchanged (constructor parameters
 * still abstain). registry.ts, template-author.ts, derive.ts and candidate-ac-role-2.ts are not edited; their digest is recorded with
 * every candidate run.
 *
 * Argument policy (the T-AC-ROLE@2-candidate policy, reused unchanged; fixed before any Library run):
 *   address      the CALLER of that call (the recipient for its own credit and its anchor calls, the honest account for its credit)
 *   uintN, intN  1
 *   bool         true
 *   bytesN       N bytes of 0x01
 *   anything else (arrays, bytes, string, tuples): abstain
 *
 * Its result is a MEASUREMENT: `would_be` is what the frozen derivation returns for the candidate harness. Promotion to evidence needs
 * a preregistered evaluation, twin discrimination, Sentinel review, a registered version and the owner's approval.
 */
export const CANDIDATE_UC_SEND_2 = {
  id: "T-UC-SEND@2-candidate", basedOn: "T-UC-SEND@1", useAs: "measurement" as const,
  argumentPolicy: "address=caller; uintN,intN=1; bool=true; bytesN=0x01 repeated; else abstain",
  changes: ["anchor inputs encoded by the policy; a payable anchor is called with value 0", "payable functions with policy-covered inputs are credit functions too"],
};

export type UcCandidateAuthored = { ok: true; content: string; observations: string[]; anchorSignature: string; creditSignatures: string[]; changed: string[] }
  | { ok: false; code: "not_applicable" | "unsupported_parameter" | "unsupported_by_model" | "no_template" | "input_invalid" | "rewrite_failed"; reason: string };

const isPayable = (e: AbiEntry) => e.stateMutability === "payable" || e.payable === true;
const sigOf = (e: AbiEntry) => `${e.name}(${(e.inputs ?? []).map((i) => i.type).join(",")})`;
const selOf = (name: string) => `bytes4(keccak256("${name}()"))`;
/** the policy's encoder for one function, as a Solidity helper taking the caller */
const encoder = (helper: string, e: AbiEntry, args: string[]) =>
  `    function ${helper}(address who) internal pure returns (bytes memory) { who; return abi.encodeWithSelector(bytes4(keccak256("${sigOf(e)}"))${args.length ? `, ${args.join(", ")}` : ""}); }\n`;

export function authorUcCandidate(input: TemplateAuthorInput): UcCandidateAuthored {
  if (input.cls !== "unchecked-call") return { ok: false, code: "not_applicable", reason: `the candidate covers unchecked-call only, not ${input.cls}` };
  const fns = input.artefact.abi.filter((e) => e.type === "function" && e.name);
  const named = fns.filter((e) => e.name === input.anchor.function);
  if (named.length === 0) return { ok: false, code: "unsupported_by_model", reason: `the compiler ABI has no external function ${input.anchor.function} (internal, a fallback, or misnamed)` };
  if (named.length > 1) return { ok: false, code: "unsupported_by_model", reason: `${input.anchor.function} is overloaded: the anchor names no single signature` };
  const anchor = named[0]!; const anchorIn = anchor.inputs ?? [];
  const anchorArgs: string[] = [];
  for (const p of anchorIn) { const a = argumentFor(p.type); if (a === null) return { ok: false, code: "unsupported_parameter", reason: `anchor parameter type ${p.type} is outside the candidate's argument policy` }; anchorArgs.push(a); }
  // extra credit functions: payable, with inputs, every input covered, the name not overloaded and not the anchor
  const count = new Map<string, number>(); for (const e of fns) count.set(e.name!, (count.get(e.name!) ?? 0) + 1);
  const extra: Array<{ e: AbiEntry; args: string[] }> = [];
  for (const e of fns) {
    if (e === anchor || !isPayable(e) || !(e.inputs ?? []).length || count.get(e.name!)! > 1) continue;
    const args = (e.inputs ?? []).map((p) => argumentFor(p.type)); if (args.some((a) => a === null)) continue;
    extra.push({ e, args: args as string[] });
  }
  const changed: string[] = [];
  if (anchorIn.length) changed.push("anchor_inputs"); if (isPayable(anchor)) changed.push("payable_anchor"); if (extra.length) changed.push("credit_with_inputs");
  if (!changed.length) return { ok: false, code: "not_applicable", reason: "the anchor has no inputs, is not payable and no payable function with inputs exists: the frozen T-UC-SEND@1 applies and the candidate adds nothing" };
  // the frozen author, unchanged, on the same contract with those inputs removed (and the anchor made non-payable) in the ABI it reads
  const extraSet = new Set(extra.map((x) => x.e));
  const stripped: AbiEntry[] = input.artefact.abi.map((e) => {
    if (e === anchor) { const { payable: _p, ...rest } = e; return { ...rest, inputs: [], stateMutability: isPayable(e) ? "nonpayable" : e.stateMutability } as AbiEntry; }
    return extraSet.has(e) ? { ...e, inputs: [] } : e;
  });
  const frozen = authorTest({ anchor: input.anchor, cls: input.cls, artefact: { ...input.artefact, abi: stripped } });
  if (!frozen.ok) return frozen;
  if (frozen.template.id !== CANDIDATE_UC_SEND_2.basedOn) return { ok: false, code: "rewrite_failed", reason: `the frozen author used ${frozen.template.id}, not ${CANDIDATE_UC_SEND_2.basedOn}` };
  let src = frozen.files[0]!.content;
  // 1. the anchor encoder
  const oldAnchor = `    function _anchor() internal pure returns (bytes memory) { return abi.encodeWithSelector(${selOf(anchor.name!)}); }\n`;
  if (src.split(oldAnchor).length !== 2) return { ok: false, code: "rewrite_failed", reason: "the frozen harness does not hold exactly one anchor encoder of the expected form" };
  let helpers = encoder("_anchorFor", anchor, anchorArgs);
  const sites: Array<[string, string]> = [
    ["AcceptingReceiver(payable(address(r))).act(t, _anchor(), 0)", "AcceptingReceiver(payable(address(r))).act(t, _anchorFor(address(r)), 0)"],
    ["a.act(t, _anchor(), 0)", "a.act(t, _anchorFor(address(a)), 0)"],
    ["bool ok = r.act(t, _anchor(), 0)", "bool ok = r.act(t, _anchorFor(address(r)), 0)"],
  ];
  for (const [from, to] of sites) { if (src.split(from).length !== 2) return { ok: false, code: "rewrite_failed", reason: `expected exactly one anchor call site "${from}" in the frozen harness` }; src = src.replace(from, to); }
  if (/_anchor\(\)/.test(src.replace(oldAnchor, ""))) return { ok: false, code: "rewrite_failed", reason: "an anchor call site was left unrewritten" };
  // 2. the credit calls of the extra credit functions
  extra.forEach((x, i) => {
    const h = `_creditFor${i}`; helpers += encoder(h, x.e, x.args);
    const recip = `r.act(t, abi.encodeWithSelector(${selOf(x.e.name!)}), 1 ether)`; const honest = `_call(HONEST, t, abi.encodeWithSelector(${selOf(x.e.name!)}), 2 ether)`;
    if (src.split(recip).length !== 2 || src.split(honest).length !== 2) { src = ""; return; }
    src = src.replace(recip, `r.act(t, ${h}(address(r)), 1 ether)`).replace(honest, `_call(HONEST, t, ${h}(HONEST), 2 ether)`);
  });
  if (!src) return { ok: false, code: "rewrite_failed", reason: "a credit call of a payable function with inputs was not found exactly once in the frozen harness" };
  src = src.replace(oldAnchor, helpers);
  src = src.replace("// GENERATED by ", `// CANDIDATE ${CANDIDATE_UC_SEND_2.id}: MEASUREMENT ONLY, never evidence. Changed: ${changed.join(", ")}. Policy: ${CANDIDATE_UC_SEND_2.argumentPolicy}.\n// Otherwise GENERATED by `);
  const bad = cheatcodeViolations(src); if (bad.length) return { ok: false, code: "input_invalid", reason: `cheatcodes outside the allow-list: ${bad.join(", ")}` };
  return { ok: true, content: src, observations: frozen.observations, anchorSignature: sigOf(anchor), creditSignatures: extra.map((x) => sigOf(x.e)), changed };
}

export type UcCandidateRun = {
  candidate: string; status: "measured" | "abstained" | "tool_failed"; abstention?: { code: string; reason: string };
  /** what the frozen derivation returns for the candidate harness: a measurement, never an evaluation */
  would_be: Pick<Derived, "outcome" | "code" | "effectTier" | "observations"> | null;
  anchor_signature: string | null; credit_signatures: string[] | null; changed: string[] | null; test_sha256: string | null;
  frozen_preregistration_digest: string; tools_verified: boolean | null; raw_output_sha256: string[];
};

export async function runUcCandidate(input: { files: ReadonlyArray<{ path: string; content: Buffer }>; anchor: TemplateAuthorInput["anchor"]; cls: string; image: VerifiedTools; timeoutMs?: number }): Promise<UcCandidateRun> {
  const base = { candidate: CANDIDATE_UC_SEND_2.id, would_be: null, anchor_signature: null as string | null, credit_signatures: null as string[] | null, changed: null as string[] | null, test_sha256: null as string | null,
    frozen_preregistration_digest: preregistrationDigest(), tools_verified: null as boolean | null, raw_output_sha256: [] as string[] };
  const comp = await compileTarget({ files: input.files, path: input.anchor.file, contract: input.anchor.contract, image: input.image });
  if (!comp.ok) return { ...base, status: "abstained", abstention: { code: comp.failure.code === "compile_failed" ? "old_solidity_not_compiled" : comp.failure.code, reason: comp.failure.detail.slice(0, 300) } };
  const a = authorUcCandidate({ anchor: input.anchor, cls: input.cls, artefact: { abi: comp.abi, bytecode: comp.bytecode, compiler: `solc ${comp.solc}` } });
  if (!a.ok) return { ...base, status: "abstained", abstention: { code: a.code, reason: a.reason } };
  const meta = { anchor_signature: a.anchorSignature, credit_signatures: a.creditSignatures, changed: a.changed, test_sha256: sha256(a.content) };
  const runs: ForgeRun[] = [];
  for (let i = 0; i < 2; i++) {
    const r = await runForgeTest({ files: [], test: { files: [{ path: "test/Repro.t.sol", content: Buffer.from(a.content, "utf8") }], matchTest: "test_" }, forgeBin: "", solcBin: "", image: input.image, timeoutMs: input.timeoutMs ?? 600_000 });
    if (!r.ok) return { ...base, ...meta, status: "tool_failed", abstention: { code: r.failure.code, reason: r.failure.detail.slice(0, 300) } };
    runs.push(r);
  }
  const verified = runs.every((r) => r.verified);
  const d = derive(TEMPLATES[CANDIDATE_UC_SEND_2.basedOn]!, runs[0]!.results, runs[1]!.results, a.observations, { toolsVerified: verified });
  return { ...base, ...meta, status: "measured", would_be: { outcome: d.outcome, code: d.code, effectTier: d.effectTier, observations: d.observations }, tools_verified: verified, raw_output_sha256: runs.map((r) => r.rawOutputSha256) };
}
