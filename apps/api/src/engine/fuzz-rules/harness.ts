import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { RULE_BY_ID, type ArgKind, type BuildCtx, type Caller, type Mock } from "./catalogue.js";
import { fuzzArg, ownerArg, type CtorBinding, type RuleSelection } from "./select.js";
import type { SurfaceFn, TargetSurface } from "./surface.js";

/**
 * RULES-1 harness generator: one Solidity contract per (target, rule), `RulesHarness_<id>`, deriving from RulesBase (sol/RulesMocks.sol).
 * Its argument-less constructor deploys the mocks, the actors and the target, then runs the rule's setup. Its public `act_*`
 * functions are the fuzzers' actions; `property_<slug>()` (Medusa) and `echidna_<slug>()` (Echidna) return the same boolean.
 * All calls to the target are low-level (abi.encodeWithSignature), so the harness does not depend on the target's return types.
 */
export const MOCKS_PATH = fileURLToPath(new URL("./sol/RulesMocks.sol", import.meta.url));
export const mocksSource = () => readFileSync(MOCKS_PATH, "utf8");
export const HARNESS_DIR = "__rules__";

export type Harness = { rule: string; contract: string; file: string; source: string; sha256: string; properties: { medusa: string; echidna: string } };

const ident = (s: string) => s.replace(/[^A-Za-z0-9_]/g, "_");

function encodeCall(signature: string, exprs: string[]): string { return `abi.encodeWithSignature(${JSON.stringify(signature)}${exprs.map((e) => `, ${e}`).join("")})`; }

/** fuzzed arguments for every parameter of `f`; `over[i]` replaces parameter i (with `$x` standing for its fuzz variable) */
function fuzzCall(f: SurfaceFn, over: Record<number, string> = {}): { params: string; call: string } {
  const vars: string[] = []; const exprs: string[] = [];
  f.params.forEach((p, i) => { const v = `a${i}`; vars.push(`uint256 ${v}`); exprs.push(over[i] ? over[i]!.replace(/\$x/g, v) : fuzzArg(p.abi, v)!); });
  if (f.mutability === "payable") vars.push("uint256 av");
  return { params: vars.join(", "), call: encodeCall(f.signature!, exprs) };
}

function callAs(caller: Caller, data: string, payable: boolean): string {
  if (caller === "owner") return payable ? `(bool ok, ) = target.call{value: _amt(av) % (address(this).balance + 1)}(${data});` : `(bool ok, ) = target.call(${data});`;
  return `(bool ok, ) = ${caller}.exec(target, ${data}, ${payable ? `_amt(av) % (address(${caller}).balance + 1)` : "0"});`;
}

/** A Solidity import line, built in code so the line in the generated TEXT is not mistaken for a JS module import. */
const solImport = (path: string): string => `import "${path}";`;

export function generateHarness(o: { surface: TargetSurface; selection: RuleSelection; ctor: CtorBinding; solc: string; targetImport: string }): Harness {
  const rule = RULE_BY_ID.get(o.selection.rule); if (!rule) throw new Error(`unknown rule ${o.selection.rule}`);
  if (!o.selection.applicable) throw new Error(`${rule.id} does not apply: ${o.selection.missing.join("; ")}`);
  if ("error" in o.ctor) throw new Error(o.ctor.error);
  const sel = o.selection;
  const ctx: BuildCtx = {
    has: (role) => role in sel.roles,
    enc: (role, vals) => {
      const b = sel.roles[role]; if (!b) throw new Error(`${rule.id}: role ${role} is not bound`);
      return encodeCall(b.signature, b.args.map((k: ArgKind) => { const v = vals[k]; if (v === undefined) throw new Error(`${rule.id}: role ${role} needs ${k}`); return v; }));
    },
    privHash: sel.privViews.length
      ? `keccak256(abi.encodePacked(${sel.privViews.map((v) => `_vh(${v.arg === "none" ? encodeCall(v.signature, []) : encodeCall(v.signature, [`address(${v.arg})`])})`).join(", ")}))`
      : "bytes32(0)",
  };
  const b = rule.build(ctx);
  const actions: string[] = [];
  if (b.actions) actions.push(b.actions);

  // generic surface actions
  const sp = rule.surface; const ownerSetup: string[] = [];
  if (sp) {
    sel.surface.forEach((f, i) => {
      const fc = fuzzCall(f);
      for (const caller of sp.callers) {
        actions.push(`function act_s${i}_${ident(f.name)}_${caller}(${fc.params}) public {${sp.pre ? `\n        ${sp.pre}` : ""}
        ${callAs(caller, fc.call, f.mutability === "payable")}
        ok;${sp.post ? `\n        ${sp.post}` : ""}
    }`);
      }
      if (sp.ownerFirst) {
        const used = { a: false, b: false }; const ms = new Set<Mock>();
        const args = f.params.map((p) => ownerArg(p, used, ms) ?? fuzzArg(p.abi, "0")!);
        ownerSetup.push(`target.call(${encodeCall(f.signature!, args)});`);
      }
    });
  }
  // callers-supplied counterparty entries (R15, R16)
  if (rule.entry) {
    const e = rule.entry;
    sel.entries.forEach((x, i) => {
      const over: Record<number, string> = { [x.overrideIndex]: e.addressExpr };
      if (e.bytesExpr && x.bytesIndex !== null) over[x.bytesIndex] = e.bytesExpr;
      const fc = fuzzCall(x.fn, over);
      actions.push(`function act_e${i}_${ident(x.fn.name)}(${fc.params}) public {${e.pre ? `\n        ${e.pre}` : ""}
        ${callAs("attacker", fc.call, x.fn.mutability === "payable")}
        ok;${e.post ? `\n        ${e.post}` : ""}
    }`);
    });
  }
  // direct callback calls (R14)
  sel.callbacks.forEach((f, i) => {
    const fc = fuzzCall(f);
    actions.push(`function act_cb${i}_${ident(f.name)}(${fc.params}) public {
        uint256 v0 = _balAB(address(victim)); uint256 t0 = _balAB(target);
        ${callAs("attacker", fc.call, f.mutability === "payable")}
        ok;
        if (_balAB(address(victim)) < v0 || _balAB(target) < t0) violated = true;
    }`);
  });

  const contract = `RulesHarness_${rule.id}`;
  const source = `// SPDX-License-Identifier: MIT
// GENERATED by AgentSmith RULES-1 (apps/api/src/engine/fuzz-rules) for ${o.surface.contract}: rule ${rule.id} ${rule.slug} (${rule.class}).
// ${rule.statement}
pragma solidity ${o.solc};

${solImport(o.targetImport)}
${solImport("./RulesMocks.sol")}

contract ${contract} is RulesBase {
    ${b.state ?? ""}

    constructor() public payable {
        _boot();
        target = address(new ${o.surface.contract}(${o.ctor.exprs.join(", ")}));
        _fund();
        ${ownerSetup.join("\n        ")}
        ${b.setup ?? ""}
    }

    ${actions.join("\n\n    ")}

    function _rule() internal view returns (bool) {
        ${b.property}
    }
    function property_${rule.slug}() public view returns (bool) { return _rule(); }
    function echidna_${rule.slug}() public view returns (bool) { return _rule(); }
}
`;
  return { rule: rule.id, contract, file: `${HARNESS_DIR}/Harness_${rule.id}.sol`, source, sha256: createHash("sha256").update(source).digest("hex"), properties: { medusa: `property_${rule.slug}`, echidna: `echidna_${rule.slug}` } };
}
