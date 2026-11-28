/**
 * Per-file compiler selection by version pragma (C4), over the PINNED solc set of the tools image only. Nothing is downloaded and
 * nothing is guessed: a file with no pragma, a pragma this parser does not understand, or a pragma no pinned solc satisfies is NOT
 * compiled; it is recorded as an explicit abstention with the reason.
 *
 * Supported pragma syntax (the npm-semver subset solc accepts): `^x.y.z`, `~x.y.z`, `=x.y.z`, `x.y.z`, `>`, `>=`, `<`, `<=`, a space
 * separated conjunction, `||` alternatives, `x.y` (missing patch = 0, or a range for `^`/`~`/bare). Every `pragma solidity` statement of
 * the file must hold. The HIGHEST pinned version that satisfies all of them is chosen; when it does not compile the file, the runner
 * tries the next lower pinned version the pragmas allow (`candidates`), and records every attempt.
 */
type V = [number, number, number];
const parseV = (s: string): V | null => { const m = /^(\d+)\.(\d+)(?:\.(\d+))?$/.exec(s); return m ? [Number(m[1]), Number(m[2]), m[3] === undefined ? 0 : Number(m[3])] : null; };
const cmp = (a: V, b: V) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
type Pred = (v: V) => boolean;

function comparator(tok: string): Pred | null {
  const m = /^(\^|~|>=|<=|>|<|=)?\s*v?(\d+\.\d+(?:\.\d+)?)$/.exec(tok); if (!m) return null;
  const op = m[1] ?? ""; const v = parseV(m[2]!)!; const hasPatch = m[2]!.split(".").length === 3;
  switch (op) {
    case "^": { const upper: V = v[0] > 0 ? [v[0] + 1, 0, 0] : v[1] > 0 ? [0, v[1] + 1, 0] : [0, 0, v[2] + 1]; return (x) => cmp(x, v) >= 0 && cmp(x, upper) < 0; }
    case "~": { const upper: V = [v[0], v[1] + 1, 0]; return (x) => cmp(x, v) >= 0 && cmp(x, upper) < 0; }
    case ">=": return (x) => cmp(x, v) >= 0;
    case "<=": return (x) => cmp(x, v) <= 0;
    case ">": return (x) => cmp(x, v) > 0;
    case "<": return (x) => cmp(x, v) < 0;
    default: return hasPatch ? (x) => cmp(x, v) === 0 : (x) => x[0] === v[0] && x[1] === v[1];
  }
}
/** one pragma expression, e.g. `^0.4.15` or `>=0.4.22 <0.6.0 || ^0.8.0`; null when unparseable */
export function pragmaPredicate(expr: string): Pred | null {
  const alts = expr.split("||").map((a) => a.trim().replace(/([<>=^~]+)\s+(?=\d)/g, "$1").split(/\s+/).filter(Boolean));
  if (!alts.length || alts.some((a) => !a.length)) return null;
  const preds = alts.map((a) => a.map(comparator));
  if (preds.some((a) => a.some((p) => p === null))) return null;
  return (v) => preds.some((a) => a.every((p) => p!(v)));
}
/** every `pragma solidity <expr>;` of a source, comments removed */
export function solidityPragmas(source: string): string[] {
  const text = source.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/[^\n]*/g, " ");
  return [...text.matchAll(/\bpragma\s+solidity\s+([^;]+);/g)].map((m) => m[1]!.trim());
}
export type SolcChoice = { ok: true; version: string; pragmas: string[]; /** every pinned version the pragmas allow, highest first */ candidates: string[] } | { ok: false; code: "no_pragma" | "pragma_unparsed" | "no_pinned_solc"; pragmas: string[]; detail: string };
export function selectSolc(source: string, pinned: readonly string[]): SolcChoice {
  const pragmas = solidityPragmas(source);
  if (!pragmas.length) return { ok: false, code: "no_pragma", pragmas, detail: "no `pragma solidity`: the compiler version cannot be determined, and none is guessed" };
  const preds = pragmas.map(pragmaPredicate);
  if (preds.some((p) => p === null)) return { ok: false, code: "pragma_unparsed", pragmas, detail: `pragma not understood: ${pragmas.join("; ").slice(0, 200)}` };
  const ok = pinned.map((s) => ({ s, v: parseV(s) })).filter((x): x is { s: string; v: V } => x.v !== null && preds.every((p) => p!(x.v!))).sort((a, b) => cmp(b.v, a.v));
  if (!ok.length) return { ok: false, code: "no_pinned_solc", pragmas, detail: `no pinned solc (${pinned.join(", ")}) satisfies ${pragmas.join("; ").slice(0, 200)}` };
  return { ok: true, version: ok[0]!.s, pragmas, candidates: ok.map((x) => x.s) };
}
