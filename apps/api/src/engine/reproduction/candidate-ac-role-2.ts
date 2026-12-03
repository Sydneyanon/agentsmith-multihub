import { runForgeTest, type ForgeRun } from "../tools/foundry.js";
import { sha256 } from "../tools/run-tool.js";
import type { VerifiedTools } from "../tools/tools-image.js";
import { derive, type Derived } from "./derive.js";
import { preregistrationDigest, TEMPLATES } from "./registry.js";
import { compileTarget } from "./run-template.js";
import { authorTest, cheatcodeViolations, type AbiEntry, type TemplateAuthorInput } from "./template-author.js";

/**
 * CANDIDATE template T-AC-ROLE@2 (measurement only; never evidence; not registered; not used by any workflow step).
 *
 * Why it exists: development baseline 1 (eval/dev/engine-baseline-nssc-1) found the frozen T-AC-ROLE@1 abstaining whenever the
 * anchor takes parameters. This candidate changes ONE thing: how the anchor call is encoded. Everything else is the frozen template:
 * the harness is the frozen author's own output for the same contract (authored against an ABI in which the anchor's inputs are
 * removed) with the anchor's call data rewritten, and the outcome is the frozen derivation's. The three preregistered files
 * (registry.ts, template-author.ts, derive.ts) are not edited; their digest is recorded with every candidate run.
 *
 * Argument policy, fixed here before any run (eval/dev/template-candidate-ac-role-2/RULES.md):
 *   address      the CALLER (the deployer in setup and in the C-PRIV witness, the attacker in the attack)
 *   uintN, intN  1
 *   bool         true
 *   bytesN       N bytes of 0x01
 *   anything else (arrays, bytes, string, tuples): abstain
 *
 * Its result is a MEASUREMENT: `would_be` says what the frozen derivation returns for the candidate harness, and nothing is ever
 * written as an evaluation. Promotion to evidence needs twin qualification, a registered version and the owner's approval.
 */
export const CANDIDATE_AC_ROLE_2 = { id: "T-AC-ROLE@2-candidate", basedOn: "T-AC-ROLE@1", useAs: "measurement" as const, argumentPolicy: "address=caller; uintN,intN=1; bool=true; bytesN=0x01 repeated; else abstain" };

export type CandidateAuthored = { ok: true; content: string; observations: string[]; anchorSignature: string; arguments: string[] }
  | { ok: false; code: "not_applicable" | "unsupported_parameter" | "unsupported_by_model" | "no_template" | "input_invalid" | "rewrite_failed"; reason: string };

/** the Solidity expression for one argument, or null when the policy does not cover the type */
export function argumentFor(type: string): string | null {
  if (type === "address") return "who";
  if (type === "bool") return "true";
  const u = /^(u?int)(\d{0,3})$/.exec(type); if (u) return `${u[1]}${u[2] || "256"}(1)`;
  const b = /^bytes(\d{1,2})$/.exec(type); if (b && Number(b[1]) >= 1 && Number(b[1]) <= 32) return `bytes${b[1]}(hex"${"01".repeat(Number(b[1]))}")`;
  return null;
}

export function authorCandidate(input: TemplateAuthorInput): CandidateAuthored {
  if (input.cls !== "access-control") return { ok: false, code: "not_applicable", reason: `the candidate covers access-control only, not ${input.cls}` };
  const named = input.artefact.abi.filter((e) => e.type === "function" && e.name === input.anchor.function);
  if (named.length === 0) return { ok: false, code: "unsupported_by_model", reason: `the compiler ABI has no external function ${input.anchor.function} (internal, a fallback, or misnamed)` };
  if (named.length > 1) return { ok: false, code: "unsupported_by_model", reason: `${input.anchor.function} is overloaded: the anchor names no single signature` };
  const anchor = named[0]!; const inputs = anchor.inputs ?? [];
  if (inputs.length === 0) return { ok: false, code: "not_applicable", reason: "the anchor has no inputs: the frozen T-AC-ROLE@1 applies and the candidate adds nothing" };
  const args: string[] = [];
  for (const p of inputs) { const a = argumentFor(p.type); if (a === null) return { ok: false, code: "unsupported_parameter", reason: `parameter type ${p.type} is outside the candidate's argument policy` }; args.push(a); }
  // the frozen author, unchanged, on the same contract with the anchor's inputs removed from the ABI it reads
  const stripped: AbiEntry[] = input.artefact.abi.map((e) => (e === anchor ? { ...e, inputs: [] } : e));
  const frozen = authorTest({ anchor: input.anchor, cls: input.cls, artefact: { ...input.artefact, abi: stripped } });
  if (!frozen.ok) return frozen;
  if (frozen.template.id !== CANDIDATE_AC_ROLE_2.basedOn) return { ok: false, code: "rewrite_failed", reason: `the frozen author used ${frozen.template.id}, not ${CANDIDATE_AC_ROLE_2.basedOn}` };
  const signature = `${anchor.name}(${inputs.map((i) => i.type).join(",")})`;
  const oldDef = `function _anchor() internal pure returns (bytes memory) { return abi.encodeWithSelector(bytes4(keccak256("${anchor.name}()"))); }`;
  const newDef = `function _anchorFor(address who) internal pure returns (bytes memory) { who; return abi.encodeWithSelector(bytes4(keccak256("${signature}")), ${args.join(", ")}); }`;
  let src = frozen.files[0]!.content;
  if (src.split(oldDef).length !== 2) return { ok: false, code: "rewrite_failed", reason: "the frozen harness does not hold exactly one anchor encoder of the expected form" };
  src = src.replace(oldDef, newDef);
  let sites = 0;
  src = src.replace(/\b(_call|_try)\((DEPLOYER|ATTACKER), t, _anchor\(\)/g, (_m, f: string, who: string) => { sites++; return `${f}(${who}, t, _anchorFor(${who})`; });
  if (sites !== 3 || /_anchor\(\)/.test(src)) return { ok: false, code: "rewrite_failed", reason: `expected exactly 3 anchor call sites in the frozen harness, rewrote ${sites}` };
  src = src.replace("// GENERATED by ", `// CANDIDATE ${CANDIDATE_AC_ROLE_2.id}: MEASUREMENT ONLY, never evidence. Anchor call rewritten to ${signature} with ${CANDIDATE_AC_ROLE_2.argumentPolicy}.\n// Otherwise GENERATED by `);
  const bad = cheatcodeViolations(src); if (bad.length) return { ok: false, code: "input_invalid", reason: `cheatcodes outside the allow-list: ${bad.join(", ")}` };
  return { ok: true, content: src, observations: frozen.observations, anchorSignature: signature, arguments: args };
}

export type CandidateRun = {
  candidate: string; status: "measured" | "abstained" | "tool_failed"; abstention?: { code: string; reason: string };
  /** what the frozen derivation returns for the candidate harness: a measurement, never an evaluation */
  would_be: Pick<Derived, "outcome" | "code" | "effectTier" | "observations"> | null;
  anchor_signature: string | null; arguments: string[] | null; test_sha256: string | null; frozen_preregistration_digest: string; tools_verified: boolean | null; raw_output_sha256: string[];
};

export async function runCandidate(input: { files: ReadonlyArray<{ path: string; content: Buffer }>; anchor: TemplateAuthorInput["anchor"]; cls: string; image: VerifiedTools; timeoutMs?: number }): Promise<CandidateRun> {
  const base = { candidate: CANDIDATE_AC_ROLE_2.id, would_be: null, anchor_signature: null as string | null, arguments: null as string[] | null, test_sha256: null as string | null, frozen_preregistration_digest: preregistrationDigest(), tools_verified: null as boolean | null, raw_output_sha256: [] as string[] };
  const comp = await compileTarget({ files: input.files, path: input.anchor.file, contract: input.anchor.contract, image: input.image });
  if (!comp.ok) return { ...base, status: "abstained", abstention: { code: comp.failure.code === "compile_failed" ? "old_solidity_not_compiled" : comp.failure.code, reason: comp.failure.detail.slice(0, 300) } };
  const a = authorCandidate({ anchor: input.anchor, cls: input.cls, artefact: { abi: comp.abi, bytecode: comp.bytecode, compiler: `solc ${comp.solc}` } });
  if (!a.ok) return { ...base, status: "abstained", abstention: { code: a.code, reason: a.reason } };
  const meta = { anchor_signature: a.anchorSignature, arguments: a.arguments, test_sha256: sha256(a.content) };
  const runs: ForgeRun[] = [];
  for (let i = 0; i < 2; i++) {
    const r = await runForgeTest({ files: [], test: { files: [{ path: "test/Repro.t.sol", content: Buffer.from(a.content, "utf8") }], matchTest: "test_" }, forgeBin: "", solcBin: "", image: input.image, timeoutMs: input.timeoutMs ?? 600_000 });
    if (!r.ok) return { ...base, ...meta, status: "tool_failed", abstention: { code: r.failure.code, reason: r.failure.detail.slice(0, 300) } };
    runs.push(r);
  }
  const verified = runs.every((r) => r.verified);
  const d = derive(TEMPLATES[CANDIDATE_AC_ROLE_2.basedOn]!, runs[0]!.results, runs[1]!.results, a.observations, { toolsVerified: verified });
  return { ...base, ...meta, status: "measured", would_be: { outcome: d.outcome, code: d.code, effectTier: d.effectTier, observations: d.observations }, tools_verified: verified, raw_output_sha256: runs.map((r) => r.rawOutputSha256) };
}
