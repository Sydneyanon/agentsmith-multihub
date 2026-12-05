/**
 * SK-reentrancy-1 candidate (eval/brief/SK-reentrancy-1, frozen prereg; mechanism M-RE-HOOK). NOT in the production pipeline: the
 * incumbent Structural reentrancy rule stays in use, unchanged, until a promotion.
 *
 * The candidate is Structural extended by one rule: an entry point hands control to a token receiver hook on an address the caller
 * chooses, holds no lock at that call, and only afterwards writes state V that ANOTHER state-changing entry point of the same deployed
 * contract reads. A holder re-entering that entry point from the hook sees the old V (cross-function reentrancy through a token hook).
 * The incumbent needs the stale read in the same function, so it is silent on this shape.
 *
 * Deterministic, over the same structural index and traces as the incumbent. A finding is a lead, never a verified vulnerability.
 */
import { ProgramIndex } from "../index.js";
import { Analyzer, type Finding } from "../specialists.js";
import type { Ev, TraceResult } from "../trace.js";
import type { FunctionDef } from "../parser.js";

export const CANDIDATE_ID = "structural-reentrancy/2 (SK-reentrancy-1)";
/** receiver hooks a token operation calls on the recipient (ERC721, ERC1155, ERC777, ERC677/1363) */
const HOOK = /(?:^|\.)(onERC721Received|onERC1155Received|onERC1155BatchReceived|tokensReceived|tokensToSend|onTokenTransfer|onTransferReceived)$/;
/**
 * Token operations that call such a hook when their body is not in the analysed sources (an imported base).
 * KNOWN DEAD as of Grok 0bd36050 #34: the tracer emits no call event for an unresolved INTERNAL call (`_safeMint(to, id)` with the
 * ERC721 base missing), so this branch only matches a member call on an attacker-chosen target (`token.safeTransferFrom(...)`).
 * Pinned by a test; not widened before the run. ERC1155 `_mint` / ERC721 `_mint` are deliberately absent: `_mint` in ERC20 and
 * ERC721 calls no hook, so the name alone does not say a hook is called (the ERC1155 `_mint` hook is therefore missed when its base
 * is not in the sources; recorded in eval/brief/SK-reentrancy-1/run-decisions.md).
 */
const HOOK_OP = /^(?:_safeMint|_safeTransfer|_safeTransferFrom|safeTransferFrom|safeBatchTransferFrom|_safeBatchTransferFrom|_mintBatch)$/;

type Call = Extract<Ev, { k: "call" }>;

function isHookCall(c: Call): boolean {
  if (!c.attackerTarget || !(c.low === null || c.low === "call")) return false;
  if (c.callee && HOOK.test(c.callee)) return true;
  return !c.calleeResolved && !!c.callee && HOOK_OP.test(c.callee.replace(/^.*\./, ""));
}

/** the incumbent's lock test: a guard that reads V followed by a write to V, both before the call */
function lockedAt(ev: Ev[], i: number): boolean {
  for (let a = 0; a < i; a++) { const g = ev[a]!; if (g.k !== "guard") continue; for (let b = a + 1; b < i; b++) { const w = ev[b]!; if (w.k === "write" && g.reads.includes(w.variable)) return true; } }
  return false;
}

const reads = (t: TraceResult): Set<string> => {
  const s = new Set<string>();
  for (const e of t.events) { if (e.k === "read") s.add(e.variable); else if (e.k === "guard") e.reads.forEach((r) => s.add(r)); }
  return s;
};
const changesState = (fn: FunctionDef, t: TraceResult): boolean => !/\b(view|pure)\b/.test(fn.mutability) && t.events.some((e) => e.k === "write" || e.k === "call");

export function hookFindings(ix: ProgramIndex, a: Analyzer = new Analyzer(ix)): Finding[] {
  const out: Finding[] = [];
  for (const c of [...ix.contracts.values()].sort((x, y) => x.file.localeCompare(y.file) || x.name.localeCompare(y.name))) {
    if (c.kind !== "contract") continue;
    const entries = ix.deployedEntryPoints(c.name);
    const traces = new Map(entries.map((f) => [f, a.trace(f)] as const));
    for (const fn of entries) {
      const ev = traces.get(fn)!.events;
      for (let i = 0; i < ev.length; i++) {
        const call = ev[i]!; if (call.k !== "call" || !isHookCall(call) || lockedAt(ev, i)) continue;
        const writtenBefore = new Set(ev.slice(0, i).flatMap((e) => (e.k === "write" ? [e.variable] : [])));
        for (let b = i + 1; b < ev.length; b++) {
          const w = ev[b]!;
          if (w.k !== "write" || w.variable.startsWith("<") || writtenBefore.has(w.variable)) continue;
          const other = entries.find((g) => g !== fn && changesState(g, traces.get(g)!) && reads(traces.get(g)!).has(w.variable));
          if (!other) continue;
          const tr = traces.get(fn)!;
          out.push({
            class: "reentrancy", contract: fn.contract, function: fn.name, file: call.file, line: call.line,
            claim: `${fn.contract}.${fn.name} calls the receiver hook ${call.callee ?? call.targetText} on ${call.targetText} (${call.file}:${call.line}) and only afterwards writes ${w.variable} (${w.file}:${w.line}), which ${fn.contract}.${other.name} reads; a receiver re-entering ${other.name} from the hook sees the old ${w.variable}.`,
            rationale: "Cross-function reentrancy through a token receiver hook: no lock is held at the hook call, and the state another entry point relies on is updated after it.",
            requiredChecks: [`Confirm ${other.name} can be called from the hook and acts on ${w.variable}`, "Confirm no lock covers both entry points", "Reproduce with a receiver that re-enters in a local fork test"],
            alternatives: ["A lock or access check the analysis could not see may block the re-entry", `The stale ${w.variable} may not change the outcome of ${other.name}`],
            spans: [{ file: call.file, lineStart: call.line, lineEnd: call.line, role: "primary" }, { file: w.file, lineStart: w.line, lineEnd: w.line, role: "supporting" }],
            chain: call.chain, assumptions: tr.assumptions.slice(), confidence: tr.assumptions.length || tr.unknowns.length ? "medium" : "high",
            detail: { candidate: CANDIDATE_ID, mechanism: "M-RE-HOOK", callLine: call.line, writeLine: w.line, writtenVariable: w.variable, readBy: other.name, hook: call.callee ?? null },
          });
          break;
        }
      }
    }
  }
  return out;
}

/** The candidate: the incumbent Structural findings plus the hook rule, one finding per (file, line, class, function). */
export function analyzeCandidate(sources: ReadonlyArray<{ path: string; text: string }>): { findings: Finding[]; problems: string[] } {
  const ix = new ProgramIndex(sources); const a = new Analyzer(ix);
  const seen = new Set<string>(); const findings: Finding[] = [];
  for (const f of [...a.analyze(), ...hookFindings(ix, a)]) { const k = `${f.file}:${f.line}:${f.class}:${f.function}`; if (!seen.has(k)) { seen.add(k); findings.push(f); } }
  return { findings, problems: ix.problems };
}
