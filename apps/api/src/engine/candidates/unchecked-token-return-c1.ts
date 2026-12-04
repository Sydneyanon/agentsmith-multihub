import { parseSolidity, type Expr, type FunctionDef, type Stmt } from "../../analysis/solidity/parser.js";

/**
 * Candidate structural rule `unchecked-call/token-return/c1` (unchecked return value, SWC-104, for token calls). A CANDIDATE only: the
 * active structural analyzer (analysis/solidity/specialists.ts) is not changed and never calls this. Promotion is the owner's decision alone.
 *
 * Gap it addresses: the active `unchecked-call` class only looks at low-level calls (`.call`, `.send`, `.delegatecall`). ERC-20 tokens report
 * failure by returning `false` from `transfer`, `transferFrom` and `approve`; a contract that throws that value away carries on as if the
 * tokens moved. This is the most common SWC-104 case in audits.
 *
 * Definition (written from SWC-104 and the ERC-20 standard): a finding is raised on a statement whose whole expression is a member call
 *   `<receiver>.transfer(a, b)`, `<receiver>.transferFrom(a, b, c)` or `<receiver>.approve(a, b)`
 * with exactly that number of arguments (so the one-argument ether `address.transfer(x)` is not matched), where the receiver is not `this`
 * or `super`, i.e. the returned boolean is neither tested, assigned, returned nor passed on.
 *
 * Deliberately NOT raised (recorded limits): calls inside `try`, calls through a library wrapper (`safeTransfer`, `safeApprove`, which revert
 * on failure), calls whose result is assigned and then ignored, and other value-returning calls (swaps, deposits), whose meaning the rule
 * cannot know. A token that reverts instead of returning false makes a finding harmless in practice; the rule cannot see the token.
 */
export const UNCHECKED_TOKEN_RETURN_C1 = { id: "unchecked-call/token-return/c1", class: "unchecked-call", swc: "SWC-104" } as const;

export interface TokenReturnFinding { contract: string; function: string; file: string; line: number; method: "transfer" | "transferFrom" | "approve"; detail: string }

const ARITY: Record<string, number> = { transfer: 2, transferFrom: 3, approve: 2 };

function discardedTokenCall(e: Expr): { method: TokenReturnFinding["method"]; line: number } | null {
  if (e.k !== "call" || e.fn.k !== "member") return null;
  const m = e.fn.name; if (!(m in ARITY) || e.args.length !== ARITY[m]) return null;
  const recv = e.fn.obj; if (recv.k === "id" && (recv.name === "this" || recv.name === "super")) return null;
  return { method: m as TokenReturnFinding["method"], line: e.line };
}

function scanFunction(fn: FunctionDef): TokenReturnFinding[] {
  if (!fn.body || fn.kind === "modifier") return [];
  const out: TokenReturnFinding[] = [];
  const walk = (stmts: Stmt[]): void => {
    for (const s of stmts) {
      switch (s.k) {
        case "expr": {
          const h = discardedTokenCall(s.e);
          if (h) out.push({ contract: fn.contract, function: fn.name || fn.kind, file: fn.file, line: h.line, method: h.method,
            detail: `the boolean returned by ${h.method} is discarded; a token that returns false on failure lets execution continue as if the tokens moved` });
          break;
        }
        case "if": walk(s.then); walk(s.els); break;
        case "loop": walk(s.body); break;
        case "block": walk(s.body); break;
        case "try": walk(s.body); s.catches.forEach(walk); break;
        default: break;
      }
    }
  };
  walk(fn.body);
  return out;
}

/** Runs the candidate over a set of sources. Never throws on a parse problem: unparseable files are reported, not guessed. */
export function uncheckedTokenReturnC1(sources: ReadonlyArray<{ path: string; text: string }>): { findings: TokenReturnFinding[]; problems: string[] } {
  const findings: TokenReturnFinding[] = []; const problems: string[] = [];
  for (const s of sources) {
    let parsed;
    try { parsed = parseSolidity(s.path, s.text); } catch (e) { problems.push(`${s.path}: ${(e as Error).message.slice(0, 120)}`); continue; }
    problems.push(...parsed.problems.map((p) => `${s.path}: ${p}`));
    for (const c of parsed.contracts) { if (c.kind === "interface") continue; for (const fn of c.functions) findings.push(...scanFunction(fn)); }
  }
  findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
  return { findings, problems };
}
