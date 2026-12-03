import { parseSolidity, type ContractDef, type FunctionDef, type ParsedFile, type StateVar } from "./parser.js";

/** All parsed contracts of one snapshot, with inheritance resolved so helpers and modifiers are found where Solidity would find them. */
export class ProgramIndex {
  readonly contracts = new Map<string, ContractDef>();
  readonly files: ParsedFile[] = [];
  readonly problems: string[] = [];
  /** file -> true when its pragma allows pre-0.8 compilers, where arithmetic wraps instead of reverting */
  readonly wrapsArithmetic = new Map<string, boolean>();

  constructor(sources: ReadonlyArray<{ path: string; text: string }>) {
    for (const s of sources) {
      const pr = /pragma\s+solidity\s+([^;]+);/.exec(s.text.replace(/\/\/.*$/gm, ""));
      const ver = pr ? /(\d+)\.(\d+)/.exec(pr[1]!) : null;
      // no pragma: infer pre-0.8 (wrapping) semantics only from unmistakable legacy syntax, otherwise assume checked arithmetic
      const legacyMarkers = /\bthrow\s*;|\bsuicide\s*\(|\bsha3\s*\(|\.call\.value\s*\(|\bvar\s+\w+\s*=|\)\s*constant\s+returns/.test(s.text);
      this.wrapsArithmetic.set(s.path, ver ? Number(ver[1]) === 0 && Number(ver[2]) < 8 : legacyMarkers);
      const parsed = parseSolidity(s.path, s.text);
      // A function named exactly like its contract is the constructor before 0.5 and a compile error from 0.5 on, so it is always treated as
      // the constructor; a NEAR-MISS name stays an ordinary public function (the classic wrong-constructor-name bug).
      for (const c of parsed.contracts) for (const f of c.functions) if (f.kind === "function" && f.name === c.name) f.kind = "constructor";
      this.files.push(parsed);
      for (const p of parsed.problems) this.problems.push(`${s.path}: ${p}`);
      for (const c of parsed.contracts) {
        // A name defined in several files (common for repeated interfaces) gets a file-qualified id for every later definition, so both are
        // analysed and a contract resolves its bases against its own file first.
        if (this.contracts.has(c.name)) { const id = `${c.name}@${s.path}`; for (const f of [...c.functions, ...c.modifiers]) f.contract = id; c.name = id; }
        this.contracts.set(c.name, c);
      }
    }
  }

  /** The contract followed by its bases, most-derived first (right-most base first, as in Solidity linearisation). */
  linearize(name: string, seen?: Set<string>): ContractDef[] {
    if (seen) return this.linearizeFrom(name, seen);
    let r = this.linearized.get(name); if (!r) { r = this.linearizeFrom(name, new Set()); this.linearized.set(name, r); }
    return [...r];
  }
  /** memo of linearize(name) from a fresh walk; the contract map is complete once the constructor returns */
  private readonly linearized = new Map<string, ContractDef[]>();
  private linearizeFrom(name: string, seen: Set<string>): ContractDef[] {
    const c = this.contracts.get(name); if (!c || seen.has(name)) return [];
    seen.add(name);
    const out: ContractDef[] = [c];
    for (const b of [...c.bases].reverse()) out.push(...this.linearizeFrom(this.contracts.has(`${b}@${c.file}`) ? `${b}@${c.file}` : b, seen));
    return out;
  }

  findFunctions(contract: string, name: string): FunctionDef[] {
    const out: FunctionDef[] = [];
    for (const c of this.linearize(contract)) for (const f of c.functions) if (f.name === name && f.kind === "function") out.push(f);
    return out;
  }
  /** the most-derived definition matching the argument count (overloads are resolved by arity only) */
  findFunction(contract: string, name: string, argc: number): FunctionDef | null {
    const all = this.findFunctions(contract, name);
    return all.find((f) => f.params.length === argc && f.body) ?? all.find((f) => f.params.length === argc) ?? all[0] ?? null;
  }
  findModifier(contract: string, name: string): FunctionDef | null {
    for (const c of this.linearize(contract)) for (const m of c.modifiers) if (m.name === name) return m;
    return null;
  }
  stateVar(contract: string, name: string): (StateVar & { owner: string }) | null {
    for (const c of this.linearize(contract)) for (const v of c.stateVars) if (v.name === name) return { ...v, owner: c.name };
    return null;
  }
  isContractLike(name: string): boolean { return this.contracts.has(name); }
  /** a call-syntax name that is an event visible from `contract` (its linearisation or its file): before 0.4.21 an event was emitted this way */
  isEvent(contract: string, name: string): boolean { return this.visible(contract, name, "events"); }
  /** a call-syntax name that is a struct visible from `contract`: `S(a, b)` constructs a struct value, it calls nothing */
  isStruct(contract: string, name: string): boolean { return this.visible(contract, name, "structs"); }
  private visible(contract: string, name: string, what: "events" | "structs"): boolean {
    const lin = this.linearize(contract);
    if (lin.some((c) => c[what].includes(name))) return true;
    const file = lin[0]?.file; const f = file ? this.files.find((x) => x.file === file) : undefined;
    return Boolean(f && (f[what].includes(name) || f.contracts.some((c) => c[what].includes(name))));
  }
  /**
   * The externally callable, state-changing surface of a DEPLOYABLE contract: the most-derived definition of every function in its
   * linearisation, each returned as a view whose `contract` is the deployed contract, so it is analysed with the deployed contract's
   * virtual dispatch (a base's `upgradeTo` calling `_authorizeUpgrade` reaches the override this contract really has).
   */
  deployedEntryPoints(contract: string): FunctionDef[] {
    const seen = new Set<string>(); const out: FunctionDef[] = [];
    for (const c of this.linearize(contract)) for (const f of c.functions) {
      if (!(f.kind === "function" || f.kind === "receive" || f.kind === "fallback")) continue;
      const sig = f.kind === "function" ? `${f.name}/${f.params.map((p) => p.type).join(",")}` : f.kind;
      if (seen.has(sig)) continue; seen.add(sig);
      if ((f.visibility === "external" || f.visibility === "public") && f.body && f.mutability !== "view" && f.mutability !== "pure") out.push(f.contract === contract ? f : { ...f, contract });
    }
    return out;
  }
  /** contracts that some deployable (non-abstract) contract in the snapshot inherits from */
  inheritedByDeployable(): Set<string> {
    const out = new Set<string>();
    for (const c of this.contracts.values()) if (c.kind === "contract") for (const b of this.linearize(c.name).slice(1)) out.add(b.name);
    return out;
  }
  /** every external/public function declared on the contract itself (inherited ones are analysed in their own contract) */
  entryPoints(contract: string): FunctionDef[] {
    const c = this.contracts.get(contract); if (!c) return [];
    return c.functions.filter((f) => (f.kind === "function" || f.kind === "receive" || f.kind === "fallback") && (f.visibility === "external" || f.visibility === "public") && f.body && f.mutability !== "view" && f.mutability !== "pure");
  }
}
