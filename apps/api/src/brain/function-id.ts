/**
 * The function ids the models and the Brain's rules write, parsed in one place (lesson L5, eval/dev/brain-h2-nssc-1/RESULT.md).
 *
 * An id is `<contract>.<declaration>`:
 *   - `<contract>` is a contract name, or, when the name is declared in more than one file, the ProgramIndex's `Name@<path>` form
 *     (analysis/solidity/index.ts), whose path ends in `.sol` and may itself hold dots, slashes and `@`;
 *   - `<declaration>` is `name(type,...)` for a function (parameter types may hold dots, e.g. `Lib.S`), a bare `fallback` or
 *     `receive`, or `constructor@<contract>`.
 * Splitting at the first `.` (the LOOP-1 runner's defect) breaks the `@path` form. This parser never guesses: anything it cannot
 * read is returned as `ok: false` with the reason, and a caller counts it.
 */
export type FunctionId = {
  ok: true; raw: string;
  /** the contract as the model names it, `Name` or `Name@path.sol` */
  contract: string;
  /** the contract name alone, as solc and the experiments name it */
  name_of_contract: string;
  /** the declaring file named by the `@path` form; null for a plain name */
  path: string | null;
  /** the function name alone (`fallback`, `receive`, `constructor` for those) */
  function: string;
  /** what follows the contract: `name(types)`, `fallback`, `receive`, `constructor@...` */
  declaration: string;
  kind: "function" | "fallback" | "receive" | "constructor";
};
export type FunctionIdError = { ok: false; raw: string; reason: string };

const IDENT = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

/** `Name` or `Name@path.sol` -> its parts; null when it is neither */
export function parseContractId(contract: string): { name: string; path: string | null } | null {
  const at = contract.indexOf("@");
  if (at === -1) return IDENT.test(contract) ? { name: contract, path: null } : null;
  const name = contract.slice(0, at), path = contract.slice(at + 1);
  return IDENT.test(name) && path.length > 4 && path.endsWith(".sol") ? { name, path } : null;
}

/** the contract name without the index's `@path` suffix (a plain name is returned unchanged) */
export const bareContract = (contract: string): string => (contract.includes("@") ? contract.slice(0, contract.indexOf("@")) : contract);

export function parseFunctionId(raw: string): FunctionId | FunctionIdError {
  const fail = (reason: string): FunctionIdError => ({ ok: false, raw, reason });
  if (typeof raw !== "string" || raw.trim() !== raw || raw === "") return fail("empty, or surrounded by white space");
  let contract: string, declaration: string;
  const ctor = raw.indexOf(".constructor@");
  if (ctor !== -1) { contract = raw.slice(0, ctor); declaration = raw.slice(ctor + 1); }
  else {
    const paren = raw.indexOf("(");
    const head = paren === -1 ? raw : raw.slice(0, paren);
    const dot = head.lastIndexOf(".");
    if (dot <= 0) return fail("no `.` between a contract and a declaration");
    contract = raw.slice(0, dot); declaration = raw.slice(dot + 1);
  }
  const c = parseContractId(contract);
  if (!c) return fail(`\`${contract}\` is neither a contract name nor the Name@path.sol form`);
  if (declaration.startsWith("constructor@")) return { ok: true, raw, contract, name_of_contract: c.name, path: c.path, function: "constructor", declaration, kind: "constructor" };
  if (declaration === "fallback" || declaration === "receive") return { ok: true, raw, contract, name_of_contract: c.name, path: c.path, function: declaration, declaration, kind: declaration };
  const paren = declaration.indexOf("(");
  if (paren === -1 || !declaration.endsWith(")")) return fail(`\`${declaration}\` is not name(types), fallback, receive or constructor@...`);
  const fn = declaration.slice(0, paren);
  if (!IDENT.test(fn)) return fail(`\`${fn}\` is not a function name`);
  return { ok: true, raw, contract, name_of_contract: c.name, path: c.path, function: fn, declaration, kind: "function" };
}
