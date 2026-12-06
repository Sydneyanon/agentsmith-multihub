import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { parseSolidity, type ContractDef, type Param } from "../../analysis/solidity/parser.js";

/**
 * RULES-1 target surface: what a fuzz rule can see of one contract, recovered with the repository's structural Solidity parser
 * (no compiler, no execution). It lists the contract's callable functions (its own and inherited, plus the getters of public
 * state variables) with ABI-normalised parameter types, its constructor, and the source text of the contract and its bases (for
 * the code-shape triggers). Anything the parser cannot type is marked unsupported, never guessed.
 */
export type SurfaceParam = { name: string; abi: string | null; raw: string };
export type SurfaceFn = {
  name: string; params: SurfaceParam[]; returns: Array<string | null>; mutability: "view" | "pure" | "nonpayable" | "payable";
  /** ABI signature, e.g. deposit(uint256,address); null when a parameter type is unsupported */
  signature: string | null; origin: "function" | "getter"; contract: string; file: string; line: number;
};
export type TargetSurface = {
  contract: string; file: string; kind: ContractDef["kind"]; bases: string[];
  functions: SurfaceFn[]; ctor: SurfaceParam[] | null; ctorPayable: boolean; hasReceive: boolean;
  /** source text of the target and every base found in the project (for triggers) */
  source: string; pragmaSource: string; files: string[]; problems: string[];
};

const SKIP_DIRS = new Set([".git", "node_modules", "out", "cache", "crytic-export", "__rules__", "artifacts"]);
export function listSol(dir: string, limit = 4000): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const n of readdirSync(d).sort()) {
      if (out.length >= limit) return;
      const p = join(d, n); const st = statSync(p, { throwIfNoEntry: false }); if (!st) continue;
      if (st.isDirectory()) { if (!SKIP_DIRS.has(n)) walk(p); } else if (st.isFile() && n.endsWith(".sol")) out.push(p);
    }
  };
  walk(dir);
  return out;
}

const ELEMENTARY = /^(uint(8|16|24|32|40|48|56|64|72|80|88|96|104|112|120|128|136|144|152|160|168|176|184|192|200|208|216|224|232|240|248|256)?|int(8|16|24|32|40|48|56|64|72|80|88|96|104|112|120|128|136|144|152|160|168|176|184|192|200|208|216|224|232|240|248|256)?|address|bool|string|bytes([1-9]|[12][0-9]|3[0-2])?|byte)$/;

/** ABI type of a declared type, or null when unsupported (struct, enum, function type, mapping). Contract/interface names become address. */
export function abiType(raw: string, contractNames: ReadonlySet<string>): string | null {
  let t = raw.replace(/\s+/g, "");
  t = t.replace(/^addresspayable/, "address").replace(/\b(memory|calldata|storage)\b/g, "");
  const arr = /^(.*?)((\[\d*\])+)$/.exec(t);
  const base = arr ? arr[1]! : t; const suffix = arr ? arr[2]! : "";
  let b: string | null;
  if (ELEMENTARY.test(base)) b = base === "uint" ? "uint256" : base === "int" ? "int256" : base === "byte" ? "bytes1" : base;
  else if (contractNames.has(base) || contractNames.has(base.split(".").pop()!)) b = "address";
  else b = null;
  return b === null ? null : b + suffix;
}

/** split `mapping(K=>V)` (spaces removed) into its key types and final value type */
function mappingGetter(raw: string): { keys: string[]; value: string } | null {
  let t = raw.replace(/\s+/g, ""); const keys: string[] = [];
  while (t.startsWith("mapping(")) {
    const inner = t.slice("mapping(".length, -1); const i = inner.indexOf("=>"); if (i < 0) return null;
    keys.push(inner.slice(0, i).replace(/^(address)payable$/, "$1")); t = inner.slice(i + 2);
  }
  return keys.length ? { keys, value: t } : null;
}

const toParam = (p: Param, i: number, names: ReadonlySet<string>): SurfaceParam => ({ name: p.name ?? `arg${i}`, raw: p.type, abi: abiType(p.type, names) });
const sigOf = (name: string, ps: SurfaceParam[]) => (ps.every((p) => p.abi) ? `${name}(${ps.map((p) => p.abi).join(",")})` : null);

export type ProjectIndex = { contracts: Map<string, ContractDef>; sources: Map<string, string>; names: Set<string>; problems: string[]; files: string[] };

export function indexProject(dir: string): ProjectIndex {
  const files = listSol(dir); const contracts = new Map<string, ContractDef>(); const sources = new Map<string, string>(); const problems: string[] = [];
  for (const f of files) {
    const rel = relative(dir, f).split(sep).join("/"); const src = readFileSync(f, "utf8"); sources.set(rel, src);
    const parsed = parseSolidity(rel, src);
    for (const p of parsed.problems) problems.push(`${rel}: ${p}`);
    for (const c of parsed.contracts) if (!contracts.has(c.name)) contracts.set(c.name, c);
  }
  return { contracts, sources, names: new Set(contracts.keys()), problems, files: [...sources.keys()] };
}

/** the surface of `contract` (optionally pinned to `file`, relative to dir) */
export function loadSurface(dir: string, contract: string, file?: string | undefined, idx = indexProject(dir)): TargetSurface {
  let c = idx.contracts.get(contract);
  if (file) { const parsed = parseSolidity(file, idx.sources.get(file) ?? readFileSync(join(dir, file), "utf8")); c = parsed.contracts.find((x) => x.name === contract) ?? c; }
  if (!c) throw new Error(`contract ${contract} not found under ${dir}`);
  // C3-style linearisation is not needed for a surface: most-derived first, then bases depth-first, first definition wins
  const order: ContractDef[] = []; const seen = new Set<string>();
  const visit = (x: ContractDef) => { if (seen.has(x.name)) return; seen.add(x.name); order.push(x); for (const b of [...x.bases].reverse()) { const bc = idx.contracts.get(b); if (bc) visit(bc); } };
  visit(c);
  const fns: SurfaceFn[] = []; const have = new Set<string>(); const names = idx.names;
  for (const k of order) {
    for (const f of k.functions) {
      if (f.kind !== "function" || !(f.visibility === "public" || f.visibility === "external")) continue;
      const params = f.params.map((p, i) => toParam(p, i, names)); const signature = sigOf(f.name, params);
      const key = signature ?? `${f.name}/${params.length}`; if (have.has(key)) continue; have.add(key);
      fns.push({ name: f.name, params, returns: f.returns.map((r) => abiType(r.type, names)), mutability: (["view", "pure", "payable"].includes(f.mutability) ? f.mutability : "nonpayable") as SurfaceFn["mutability"], signature, origin: "function", contract: k.name, file: k.file, line: f.startLine });
    }
    for (const v of k.stateVars) {
      if (v.visibility !== "public") continue;
      const m = mappingGetter(v.type);
      const params: SurfaceParam[] = m ? m.keys.map((t, i) => ({ name: `key${i}`, raw: t, abi: abiType(t, names) })) : [];
      const ret = abiType(m ? m.value : v.type, names);
      const signature = sigOf(v.name, params); const key = signature ?? `${v.name}/${params.length}`; if (have.has(key)) continue; have.add(key);
      fns.push({ name: v.name, params, returns: [ret], mutability: "view", signature, origin: "getter", contract: k.name, file: k.file, line: v.line });
    }
  }
  const ctorDef = c.functions.find((f) => f.kind === "constructor");
  const text = order.map((k) => { const src = idx.sources.get(k.file); return src ? src.split("\n").slice(k.startLine - 1, k.endLine).join("\n") : ""; }).join("\n");
  return {
    contract: c.name, file: c.file, kind: c.kind, bases: order.slice(1).map((k) => k.name), functions: fns,
    ctor: ctorDef ? ctorDef.params.map((p, i) => toParam(p, i, names)) : [], ctorPayable: ctorDef?.mutability === "payable",
    hasReceive: order.some((k) => k.functions.some((f) => f.kind === "receive" || (f.kind === "fallback" && f.mutability === "payable"))),
    source: text, pragmaSource: idx.sources.get(c.file) ?? "", files: idx.files, problems: idx.problems,
  };
}
