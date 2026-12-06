/**
 * SCOUT-1 project map: the pure half (no process is started here, so every rule is unit-tested in scripts/scout/map-lib.test.ts).
 *   - `defaultScope`: which files are in scope when the caller gives no list;
 *   - `relaxExactPragma`: the one source change a map compile may make (an exact `pragma solidity 0.8.13;` the tools image does not pin
 *     becomes `^0.8.13`, same line count), recorded as fidelity `slither-relaxed-pragma`;
 *   - `textFacts`: the fallback when compiling fails (fidelity `text`): contracts, inheritance, state, modifiers, functions and their
 *     effects read from the source text with comments and strings blanked (line numbers kept);
 *   - `renderMap`: map.json -> MAP.md, compact, with a size budget that summarises instead of dumping.
 * FACTS only. Nothing here says whether anything is a bug.
 */

export type Fidelity = "slither" | "slither-relaxed-pragma" | "text";
export type FnFacts = {
  sig: string; lines: [number, number] | null; visibility?: string; mutability?: string; kind?: string; modifiers?: string[];
  /** null for internal/private functions and constructors */ caller?: string | null;
  writes?: string[]; calls?: string[]; moves?: string[]; prices?: string[]; loops?: string[]; unchecked?: number; uses?: string[];
  internal?: string[]; reach_writes?: string[]; reach_calls?: string[]; reach_moves?: string[]; reach_uses?: string[];
};
export type ContractFacts = {
  name: string; kind: "contract" | "abstract" | "interface" | "library"; file: string; lines: [number, number] | null; inherits: string[];
  inherited_by: string[]; state: string[]; modifiers: Array<{ name: string; lines: [number, number] | null; checks: string[]; writes: string[] }>;
  functions: FnFacts[]; entry_points: string[]; fidelity?: Fidelity;
};
export type Role = { guard: string; functions: string[]; writes: string[] };
export type FileRow = { path: string; lines: number; contracts: string[]; fidelity: Fidelity; note?: string };
export type ProjectMap = {
  schema: "agentsmith-scout-map/1"; project: string; fidelity: Fidelity | "mixed"; files: FileRow[]; contracts: ContractFacts[]; roles: Role[];
  compile: unknown[]; tools: Record<string, string>; truncated: string[];
};

// ------------------------------------------------------------------------------------------------ scope
const OUT_OF_SCOPE_DIR = /(^|\/)(node_modules|lib|test|tests|mock|mocks|Mock|Mocks|examples?|scripts?|deploy|broadcast|interfaces?|\.git|__scout__)(\/|$)/;
/** in-scope files when the caller gives no list: every .sol file outside third-party, test, mock, script and interface folders */
export function defaultScope(paths: readonly string[]): string[] {
  return paths.filter((p) => p.endsWith(".sol") && !p.endsWith(".t.sol") && !p.endsWith(".s.sol") && !OUT_OF_SCOPE_DIR.test(p)).sort();
}

// ------------------------------------------------------------------------------------------------ pragma relaxation
/** `pragma solidity 0.8.13;` / `=0.8.13` -> `^0.8.13` (same line), only for an exact version; null when there is none to relax */
export function relaxExactPragma(src: string): string | null {
  let changed = false;
  const out = src.replace(/^(\s*pragma\s+solidity\s+)=?\s*(\d+\.\d+\.\d+)\s*;/gm, (_m, pre: string, v: string) => { changed = true; return `${pre}^${v};`; });
  return changed ? out : null;
}

// ------------------------------------------------------------------------------------------------ text fallback
/** comments and string contents replaced by spaces; newlines kept, so line numbers do not move */
export function blank(src: string): string {
  let out = ""; let i = 0; const n = src.length;
  while (i < n) {
    const c = src[i]!; const d = src[i + 1];
    if (c === "/" && d === "/") { while (i < n && src[i] !== "\n") { out += " "; i++; } continue; }
    if (c === "/" && d === "*") { out += "  "; i += 2; while (i < n && !(src[i] === "*" && src[i + 1] === "/")) { out += src[i] === "\n" ? "\n" : " "; i++; } if (i < n) { out += "  "; i += 2; } continue; }
    if (c === '"' || c === "'") { out += c; i++; while (i < n && src[i] !== c) { if (src[i] === "\\") { out += " "; i++; } out += src[i] === "\n" ? "\n" : " "; i++; } if (i < n) { out += c; i++; } continue; }
    out += c; i++;
  }
  return out;
}
const lineAt = (s: string, idx: number) => s.slice(0, idx).split("\n").length;
/** index of the brace closing the one at `open` */
function closeBrace(s: string, open: number): number { let d = 0; for (let i = open; i < s.length; i++) { if (s[i] === "{") d++; else if (s[i] === "}") { d--; if (d === 0) return i; } } return s.length - 1; }
const uniq = <T,>(a: T[]) => [...new Set(a)];
const VALUE_CALL = /\b([A-Za-z_][\w.()\[\]]*?)\.(transfer|transferFrom|safeTransfer|safeTransferFrom|safeTransferETH|sendValue|send|mint|burn|burnFrom|approve|safeApprove|deposit|withdraw|redeem)\s*\(/g;
const INTERNAL_VALUE = /(?<![\w.])(_mint|_burn|_transfer|_safeMint|_safeTransfer|_transferFrom|_approve|safeTransferETH|_safeTransferETH|_sendValue)\s*\(/g;
const PRICE_CALL = /\b([A-Za-z_][\w.()\[\]]*?)\.(latestRoundData|latestAnswer|getRoundData|getReserves|slot0|observe|consult|getPrice|price|getUnderlyingPrice|getAmountsOut|getAmountsIn|getAmountOut|quote|pricePerShare|getPricePerFullShare|exchangeRate\w*|totalAssets|convertTo\w+|preview\w+|get_virtual_price|get_dy|getRate|getAssetPrice|totalSupply)\s*\(|\b([A-Za-z_][\w.()\[\]]*?)\.balanceOf\(\s*address\(\s*this\s*\)\s*\)/g;
const EXT_CALL = /(?<![\w.])((?:msg\.sender|[A-Za-z_]\w*(?:\([^()]*\))?(?:\[[^\]]*\])?))\.([A-Za-z_]\w*)(\{[^}]*\})?\s*\(/g;
const NOT_A_CALL = new Set(["push", "pop", "length", "selector", "encode", "encodePacked", "encodeWithSelector", "encodeWithSignature", "decode"]);
const NOT_A_CONTRACT = new Set(["abi", "msg", "block", "tx", "this", "super", "type", "bytes", "string", "Math", "SafeMath", "SafeCast", "Address", "Strings", "ECDSA", "MerkleProof"]);
const sigOf = (name: string, params: string) => `${name}(${params.split(",").map((p) => p.trim().split(/\s+/)[0] ?? "").filter(Boolean).join(",")})`;

export function textFacts(path: string, src: string): ContractFacts[] {
  const b = blank(src); const out: ContractFacts[] = [];
  const head = /\b(abstract\s+contract|contract|interface|library)\s+([A-Za-z_]\w*)\s*(?:is\s+([^{]+))?\{/g;
  let m: RegExpExecArray | null;
  while ((m = head.exec(b))) {
    const open = m.index + m[0].length - 1; const close = closeBrace(b, open); const body = b.slice(open + 1, close); const base = open + 1;
    const kindWord = m[1]!.replace(/\s+/g, " ");
    const kind = kindWord === "abstract contract" ? "abstract" : (kindWord as ContractFacts["kind"]);
    const c: ContractFacts = { name: m[2]!, kind, file: path, lines: [lineAt(b, m.index), lineAt(b, close)], inherits: (m[3] ?? "").split(",").map((x) => x.trim().split(/[\s(]/)[0]!).filter(Boolean),
      inherited_by: [], state: [], modifiers: [], functions: [], entry_points: [], fidelity: "text" };
    // top-level members of the contract body: walk it, skipping nested braces
    let depth = 0; let stmt = ""; let stmtStart = 0;
    for (let i = 0; i < body.length; i++) {
      const ch = body[i]!;
      if (depth === 0 && stmt.trim() === "") stmtStart = i;
      if (ch === "{") {
        if (depth === 0) {
          const header = stmt.trim(); const end = closeBrace(body, i); const inner = body.slice(i + 1, end);
          const fm = /^(function\s+([A-Za-z_]\w*)|constructor|fallback|receive|modifier\s+([A-Za-z_]\w*))\s*\(([^)]*)\)([\s\S]*)$/.exec(header);
          if (fm) {
            const l0 = lineAt(b, base + stmtStart + (stmt.length - stmt.trimStart().length)); const l1 = lineAt(b, base + end);
            if (fm[3]) c.modifiers.push({ name: fm[3], lines: [l0, l1], checks: guardsIn(inner), writes: [] });
            else addFn(c, fm, inner, [l0, l1]);
          }
          i = end; stmt = ""; continue;
        }
      }
      if (ch === ";" && depth === 0) {
        const s = stmt.trim().replace(/\s+/g, " ");
        const fm = /^function\s+([A-Za-z_]\w*)\s*\(([^)]*)\)(.*)$/.exec(s);
        if (fm) c.functions.push({ sig: sigOf(fm[1]!, fm[2]!), lines: [lineAt(b, base + stmtStart), lineAt(b, base + i)], visibility: /\bexternal\b/.test(fm[3]!) ? "external" : "public" });
        else if (s && !/^(using|event|error|struct|enum|import|pragma)\b/.test(s) && kind !== "interface") c.state.push(s.replace(/\s*=(?!>).*$/, "").slice(0, 90));
        stmt = ""; continue;
      }
      stmt += ch;
    }
    out.push(c);
    head.lastIndex = close;
  }
  return out;

  function addFn(c: ContractFacts, fm: RegExpExecArray, inner: string, lines: [number, number]) {
    const name = fm[2] ?? fm[1]!.split(/\s/)[0]!; const tail = fm[5] ?? "";
    const visibility = (/\b(external|public|internal|private)\b/.exec(tail)?.[1]) ?? (fm[2] ? "public" : "public");
    const mutability = (/\b(payable|view|pure)\b/.exec(tail)?.[1]) ?? "";
    const known = new Set(["external", "public", "internal", "private", "payable", "view", "pure", "virtual", "override", "returns", "memory", "calldata", "storage"]);
    const modifiers = uniq([...tail.replace(/returns\s*\([^)]*\)/, "").replace(/override\s*\([^)]*\)/, "").matchAll(/\b([A-Za-z_]\w*)\b/g)].map((x) => x[1]!).filter((x) => !known.has(x)));
    const stateNames = c.state.map((s) => /([A-Za-z_]\w*)\s*$/.exec(s)?.[1]).filter(Boolean) as string[];
    const writes = uniq(stateNames.filter((v) => new RegExp(`(?<![\\w.])${v}\\b(\\s*\\[[^\\]]*\\])*(\\.[A-Za-z_]\\w*)*\\s*(=(?!=)|\\+=|-=|\\*=|/=|\\+\\+|--|\\.push\\(|\\.pop\\()|(\\+\\+|--|delete\\s+)${v}\\b`).test(inner))).sort();
    const calls = uniq([...inner.matchAll(EXT_CALL)].filter((x) => !NOT_A_CONTRACT.has(x[1]!.replace(/[(\[].*$/, "")) && !NOT_A_CALL.has(x[2]!) && !/^(require|assert|revert|emit)$/.test(x[1]!)).map((x) => `${x[1]}.${x[2]}${x[3] ? "{value}" : ""}`));
    const lns = inner.split("\n"); const firstLine = lines[0];
    const at = (re: RegExp) => lns.map((l, k) => (re.test(l) ? k : -1)).filter((k) => k >= 0);
    const moves = uniq([...lns.flatMap((l) => [...l.matchAll(VALUE_CALL)].map((x) => `${x[1]}.${x[2]}(…)`)), ...lns.flatMap((l) => [...l.matchAll(INTERNAL_VALUE)].map((x) => `${x[1]}(…)`)),
      ...lns.filter((l) => /\.call\{\s*value\s*:/.test(l)).map((l) => `ETH: ${l.trim().slice(0, 80)}`)]);
    const prices = uniq(lns.flatMap((l) => [...l.matchAll(PRICE_CALL)].map((x) => (x[2] ? `${x[1]}.${x[2]}` : `${x[3]}.balanceOf(this)`))));
    const loops = at(/\b(for|while)\s*\(/).map((k) => `L${firstLine + k} \`${lns[k]!.trim().slice(0, 60)}\``);
    const uses = uniq([...(/\bdelegatecall\b/.test(inner) ? ["delegatecall"] : []), ...(/\bassembly\b/.test(inner) ? ["assembly"] : []), ...(/\becrecover\b/.test(inner) ? ["ecrecover"] : []),
      ...(/\btx\.origin\b/.test(inner) ? ["tx.origin"] : []), ...(/\bblock\.timestamp\b/.test(inner) ? ["block.timestamp"] : []), ...(/\bselfdestruct\b/.test(inner) ? ["selfdestruct"] : []),
      ...(/\babi\.encodePacked\b/.test(inner) ? ["abi.encodePacked"] : [])]).sort();
    const isCtor = fm[1] === "constructor";
    c.functions.push({ sig: sigOf(name, fm[4] ?? ""), lines, visibility, mutability, kind: isCtor ? "constructor" : fm[1] === "fallback" || fm[1] === "receive" ? fm[1] : "", modifiers,
      caller: visibility === "public" || visibility === "external" ? (isCtor ? null : [...modifiers.map((x) => `modifier ${x}`), ...guardsIn(inner)].join("; ") || "anyone") : null,
      writes, calls: calls.slice(0, 12), moves: moves.slice(0, 12), prices, loops, unchecked: at(/\bunchecked\s*\{/).length, uses, internal: [] });
  }
  function guardsIn(inner: string): string[] {
    return uniq(inner.split(/;|\n/).map((s) => s.trim()).filter((s) => /\b(require|assert|if)\s*\(/.test(s) && /(msg\.sender|_msgSender\(\))\s*[!=]=|[!=]=\s*(msg\.sender|_msgSender\(\))|\w*(role|auth|owner|admin|allow|white|operator|manager|govern|guardian|keeper|minter)\w*\([^)]*(msg\.sender|_msgSender\(\))/i.test(s))
      .map((s) => s.replace(/,\s*"[^"]*"\s*\)/, ")").replace(/\s+/g, " ").slice(0, 80)));
  }
}

/** roles from text facts: identical guard text across entry points (the Slither half computes this from the IR instead) */
export function textRoles(cs: readonly ContractFacts[]): Role[] {
  const roles = new Map<string, Role>();
  for (const c of cs) for (const f of c.functions) {
    if (!f.caller || f.caller === "anyone" || f.mutability === "view" || f.mutability === "pure") continue;
    for (const g of f.caller.split("; ")) {
      if (!/==\s*\w|\w\s*==|modifier\s+only|role|owner|admin/i.test(g)) continue;
      const r = roles.get(g) ?? roles.set(g, { guard: g, functions: [], writes: [] }).get(g)!;
      r.functions.push(`${c.name}.${f.sig.replace(/\(.*$/, "")}`); r.writes = uniq([...r.writes, ...(f.writes ?? [])]).sort();
    }
  }
  return [...roles.values()].sort((a, b) => (a.guard < b.guard ? -1 : 1));
}

// ------------------------------------------------------------------------------------------------ render
export const TOKEN_BUDGET = 12_000;
/** a rough token count for Markdown full of identifiers (about 3.6 characters a token) */
export const approxTokens = (s: string) => Math.ceil(s.length / 3.6);
const L = (l: [number, number] | null) => (l ? `L${l[0]}-${l[1]}` : "");
const join = (a: readonly string[] | undefined, max: number) => { const x = (a ?? []).filter(Boolean); return x.length > max ? `${x.slice(0, max).join(", ")}, +${x.length - max}` : x.join(", "); };
const cleanGuard = (g: string) => g.replace(/\s*\[([^\]]+)\]$/, " (in $1)");

/** detail level 0 = everything; higher levels summarise more (used when the map exceeds the budget) */
export function renderMap(m: ProjectMap, level = 0): string {
  const cap = [12, 8, 5, 3][level] ?? 3;
  const out: string[] = [];
  const counts = m.files.reduce((a, f) => ({ ...a, [f.fidelity]: (a[f.fidelity] ?? 0) + 1 }), {} as Record<string, number>);
  out.push(`# Project map: ${m.project}`, "",
    `FACTS ONLY, no opinions about bugs. Built from ${Object.entries(counts).map(([k, v]) => `${k}: ${v} file(s)`).join(", ")}. "slither" = compiled and read from Slither ${m.tools.slither ?? ""} IR; "text" = compile failed, read from source text (less exact).`,
    "Lines are file line numbers. `who` = modifiers and caller checks found on the path (`anyone` = none found). `writes` = state written (`+` = also via internal helpers). `calls` = external calls. `moves` = ETH/token transfers, mints, burns, approvals. `price` = price/oracle/balance reads. `loops` = loop conditions (whether the bound reads a parameter or storage). Internal functions are listed only when they write state, call out, move value or loop.", "");
  out.push("## Files in scope", "", "| file | lines | contracts | fidelity |", "|---|---|---|---|");
  for (const f of m.files) out.push(`| ${f.path} | ${f.lines} | ${join(f.contracts, 6)} | ${f.fidelity}${f.note ? ` (${f.note})` : ""} |`);
  out.push("");
  if (m.roles.length) {
    out.push("## Privileged roles (caller checks against contract state) and what they control", "");
    for (const r of m.roles) out.push(`- \`${r.guard}\`: ${join(r.functions, cap + 4)}${r.writes.length ? ` -> writes ${join(r.writes, cap + 4)}` : ""}`);
    out.push("");
  }
  out.push("## Contracts", "");
  const libsAndIfaces: string[] = [];
  for (const c of m.contracts) {
    if (c.kind === "interface") { libsAndIfaces.push(`${c.name} (interface, ${c.file} ${L(c.lines)}, ${c.functions.length} fn)`); continue; }
    out.push(`### ${c.name} (${c.kind}${c.fidelity === "text" ? ", text" : ""}) ${c.file} ${L(c.lines)}`);
    if (c.inherits.length) out.push(`is ${join(c.inherits, 10)}${c.inherited_by.length ? `; inherited by ${join(c.inherited_by, 6)}` : ""}`);
    else if (c.inherited_by.length) out.push(`inherited by ${join(c.inherited_by, 6)}`);
    const consts = c.state.filter((s) => /\((constant|immutable)/.test(s) || /\bconstant\b|\bimmutable\b/.test(s));
    const vars = c.state.filter((s) => !consts.includes(s));
    if (vars.length) out.push(`state: ${join(vars.map((s) => s.replace(/^(public|internal|private)\s+/, (x) => (x.trim() === "public" ? "pub " : ""))), level >= 2 ? 10 : 30)}`);
    if (consts.length) out.push(`constants/immutables: ${join(consts.map((s) => /([A-Za-z_]\w*)\s*(\(|$)/.exec(s.replace(/\s*\((constant|immutable)[^)]*\)$/, ""))?.[1] ?? s), 20)}`);
    for (const md of c.modifiers) out.push(`modifier ${md.name} ${L(md.lines)}${md.checks.length ? `: ${join(md.checks.map(cleanGuard), 3)}` : ""}${md.writes.length ? ` writes ${join(md.writes, 4)}` : ""}`);
    if (c.entry_points.length) out.push(`inherited entry points: ${join(c.entry_points, level >= 2 ? 12 : 40)}`);
    const ext = c.functions.filter((f) => (f.visibility === "public" || f.visibility === "external") && f.mutability !== "view" && f.mutability !== "pure" && c.kind !== "library" && f.kind !== "constructor");
    const views = c.functions.filter((f) => (f.visibility === "public" || f.visibility === "external") && (f.mutability === "view" || f.mutability === "pure") && c.kind !== "library");
    const internal = c.functions.filter((f) => !ext.includes(f) && !views.includes(f) && hasEffects(f));
    if (ext.length) { out.push("entry points:"); for (const f of ext) out.push(fnLine(f, cap, true)); }
    if (views.length) out.push(`views: ${join(views.map((f) => `${f.sig.replace(/\(.*/, "")} ${L(f.lines)}`), level >= 2 ? 15 : 60)}`);
    if (internal.length) { out.push(c.kind === "library" ? "functions with effects:" : "constructor / internal with effects:"); for (const f of internal) out.push(fnLine(f, cap, false)); }
    const quiet = c.functions.filter((f) => !ext.includes(f) && !views.includes(f) && !internal.includes(f));
    if (quiet.length && level < 3) out.push(`other functions: ${join(quiet.map((f) => `${f.sig.replace(/\(.*/, "")} ${L(f.lines)}${f.modifiers?.length ? ` [${f.modifiers.join(", ")}]` : ""}`), level >= 1 ? 15 : 40)}`);
    out.push("");
  }
  if (libsAndIfaces.length) out.push("## Interfaces", "", join(libsAndIfaces, 80), "");
  if (m.truncated.length) out.push(`(lists capped: ${m.truncated.length} long lists were shortened; the source has the rest.)`);
  return out.join("\n") + "\n";
}

const NOTABLE_USES = new Set(["delegatecall", "assembly", "ecrecover", "tx.origin", "selfdestruct", "create2", "new contract"]);
function hasEffects(f: FnFacts): boolean {
  return Boolean(f.writes?.length || f.calls?.length || f.moves?.length || f.loops?.length || f.prices?.length || f.unchecked || f.uses?.some((u) => NOTABLE_USES.has(u)));
}
function fnLine(f: FnFacts, cap: number, entry: boolean): string {
  const parts: string[] = [`- ${f.sig} ${L(f.lines)}${f.mutability ? ` ${f.mutability}` : ""}${f.kind && f.kind !== "constructor" ? ` ${f.kind}` : ""}`];
  if (entry) {
    const mods = (f.modifiers ?? []).filter((x) => x !== "nonReentrant");
    // a check found inside a helper (`(in _checkOwner)`) of a listed modifier is the modifier itself: the roles section spells it out
    const checks = (f.caller ?? "").split("; ").filter((g) => g && g !== "anyone" && !g.startsWith("modifier ") && !(mods.length && /\[[^\]]+\]$/.test(g)));
    const who = [...mods, ...checks.map(cleanGuard)];
    parts.push(`who: ${who.length ? join(who, 4) : "anyone"}${f.modifiers?.includes("nonReentrant") ? " [nonReentrant]" : ""}`);
  } else if (f.visibility) parts.push(f.visibility);
  const w = [...(f.writes ?? []), ...(f.reach_writes ?? []).map((x) => `+${x}`)];
  if (w.length) parts.push(`writes: ${join(w, cap)}`);
  // `IERC20(…):IERC20.transfer` -> `IERC20(…).transfer`; `token:IERC20.transfer` keeps the variable and its type
  const calls = [...(f.calls ?? []), ...(f.reach_calls ?? []).map((x) => `+${x}`)].map((x) => x.replace(/^(\+?)(\w+)\(…\):\2\./, "$1$2(…)."));
  if (calls.length) parts.push(`calls: ${join(calls, cap)}`);
  const mv = [...(f.moves ?? []), ...(f.reach_moves ?? []).map((x) => `+${x}`)];
  if (mv.length) parts.push(`moves: ${join(mv, Math.min(cap, 6))}`);
  if (f.prices?.length) parts.push(`price: ${join(f.prices, cap)}`);
  if (f.loops?.length) parts.push(`loops: ${join(f.loops, 3)}`);
  if (f.unchecked) parts.push(`unchecked: ${f.unchecked} stmt`);
  const uses = [...(f.uses ?? []).filter((u) => u !== "block.number"), ...(f.reach_uses ?? []).map((u) => `+${u}`)];
  if (uses.length) parts.push(`uses: ${uses.join(", ")}`);
  return parts.join(" | ");
}

/** the most detailed rendering that fits the budget (level 3 is returned even when it does not) */
export function renderWithinBudget(m: ProjectMap, budget = TOKEN_BUDGET): { md: string; level: number; tokens: number } {
  for (let level = 0; level <= 3; level++) {
    const md = renderMap(m, level); const tokens = approxTokens(md);
    if (tokens <= budget || level === 3) return { md, level, tokens };
  }
  throw new Error("unreachable");
}
