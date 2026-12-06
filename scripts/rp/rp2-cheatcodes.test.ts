import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { canonical, canonicalSignature, cheatcodeReach, selector, selectorProblem, typeEnv, VM_NAMES, VM_SELECTORS, VM_SOL } from "./rp2-cheatcodes.js";
import { FORGE_STD_TYPES, VM_FUNCTIONS } from "./rp2-vm.js";
import { ALLOWED_CHEATCODES, callArgs, codeOf } from "./sentinel-rp1.js";

const TARGET = { vulnerable: "pragma solidity ^0.8.20;\ncontract Vault { struct P { address a; bytes32 b; bytes32 c; } enum K { A, B } }\n", fixed: "" };
const reach = (text: string, path = "test/T.t.sol") => cheatcodeReach([{ path, text: `pragma solidity ^0.8.20;\n${text}\n` }], TARGET).problems;

describe("RP-2 review: the Vm data (rp2-vm.ts) is the pinned forge-std Vm.sol", () => {
  it("known selectors and the allow-list split", () => {
    const sel = (sig: string) => VM_FUNCTIONS.find((f) => f.signature === sig)?.selector;
    expect(sel("store(address,bytes32,bytes32)")).toBe("70ca10bb"); expect(sel("etch(address,bytes)")).toBe("b4d6c782");
    expect(sel("mockCall(address,bytes,bytes)")).toBe("b96213e4"); expect(sel("prank(address)")).toBe("ca669fa7"); expect(sel("warp(uint256)")).toBe("e5d6bf02");
    expect(sel("sign((address,uint256,uint256,uint256),bytes32)")).toBe("b25c5a25");
    for (const f of VM_FUNCTIONS) expect(selector(f.signature), f.signature).toBe(f.selector);
    for (const n of ["store", "etch", "mockCall", "load", "record", "accesses", "setNonce", "snapshotState", "revertToState", "readFile", "ffi"]) expect(VM_NAMES.has(n), n).toBe(true);
    for (const n of ALLOWED_CHEATCODES) expect(VM_NAMES.has(n), n).toBe(false);
    expect(VM_SOL.sha256).toBe("9068805b59ac1d0ea03a8fa1f15ae49c094e0c6c852a2500e0dd112f264b2cb1");
  });
  const image = join(process.env.AGENTSMITH_TOOLS_ROOT?.trim() || join(process.env.HOME ?? "/root", ".cache/agentsmith-tools/image"), "lib/forge-std/src");
  it.skipIf(!existsSync(join(image, "Vm.sol")))("re-derived from the image's Vm.sol text (sha256, every function, every forge-std type)", () => {
    const src = readFileSync(join(image, "Vm.sol"), "utf8");
    expect(createHash("sha256").update(src).digest("hex")).toBe(VM_SOL.sha256);
    const code = codeOf(src); const env = typeEnv([src]);
    const sigs = new Set([...code.matchAll(/\bfunction\s+([A-Za-z_]\w*)\s*\(/g)].map((m) => canonicalSignature(m[1]!, callArgs(code, m.index! + m[0].length - 1), env)));
    expect(sigs.has(null)).toBe(false);
    expect([...sigs].sort()).toEqual(VM_FUNCTIONS.map((f) => f.signature).sort());
    const walk = (d: string): string[] => readdirSync(d).flatMap((e) => (statSync(join(d, e)).isDirectory() ? walk(join(d, e)) : [join(d, e)]));
    const types = new Set(walk(image).filter((p) => p.endsWith(".sol")).flatMap((p) => [...codeOf(readFileSync(p, "utf8")).matchAll(/\b(?:struct|enum)\s+([A-Za-z_]\w*)\s*\{|\btype\s+([A-Za-z_]\w*)\s+is\b/g)].map((m) => m[1] ?? m[2]!)));
    expect([...types].sort()).toEqual([...FORGE_STD_TYPES].sort());
  });
});

describe("RP-2 review: canonical ABI types", () => {
  const env = typeEnv([TARGET.vulnerable, "struct Q { Vault.P p; uint[2] xs; } type W is uint128;"]);
  it("elementary, arrays, structs, enums, user-defined value types, contract types", () => {
    expect(canonicalSignature("f", ["uint a", "int", "byte", "address payable to", "bytes calldata d", "uint[] memory xs", "string memory s"], env)).toBe("f(uint256,int256,bytes1,address,bytes,uint256[],string)");
    expect(canonicalSignature("g", ["P calldata p", "Vault.K k", "Q memory q", "W w", "IERC20Like token", "Vault v"], env)).toBe("g((address,bytes32,bytes32),uint8,((address,bytes32,bytes32),uint256[2]),uint128,address,address)");
  });
  it("unresolvable: a forge-std struct, a qualified name not declared here, fixed-point, a function type", () => {
    for (const t of ["Rpc", "Wallet", "VmSafe.Log", "Other.S", "fixed128x18"]) expect(canonical(t, env), t).toBeNull();
    expect(canonicalSignature("h", ["function (uint) external f"], env)).toBeNull();
  });
  it("C2: a collision under another name is refused; the same allowed cheatcode is not", () => {
    const fake = new Map([[selector("zz_collide(address)"), "store"], [selector("prank(address)"), "prank"], [selector("yy(uint256)"), "warp"]]);
    expect(selectorProblem("zz_collide", "zz_collide(address)", fake)).toMatch(/selector of the cheatcode store/);
    expect(selectorProblem("prank", "prank(address)", fake)).toBeNull();
    // an allowed cheatcode reached under another name is refused too (a renamed prank would escape RP-1's "prank as target")
    expect(selectorProblem("yy", "yy(uint256)", fake)).toMatch(/selector of the cheatcode warp/);
    expect(selectorProblem("price", "price()")).toBeNull();
  });
});

describe("RP-2 review: cheatcode reach C1–C6 (item 1)", () => {
  it("C1: a cheatcode name declared by an interface, abstract contract or contract", () => {
    for (const t of ["interface ICheat { function store(address,bytes32,bytes32) external; }", "abstract contract A { function mockCall(address, bytes calldata, bytes calldata) external virtual; }",
      "contract S { function etch(address, bytes calldata) external {} }", "contract S { function load(address a, bytes32 s) public view returns (bytes32) { return s; } }", "contract S { function store() external {} }"])
      expect(reach(t).join(" "), t).toMatch(/Vm cheatcode name/);
  });
  it("C2 on public getters: by selector only (a getter with a cheatcode's signature is refused; a mere name is not)", () => {
    for (const t of ["contract S { mapping(address => mapping(bytes32 => mapping(bytes32 => uint))) public store; }", "contract S { uint256 public snapshotState; }", "contract S { mapping(uint256 => bool) public revertToState; }", "contract S { mapping(address => mapping(bytes32 => bytes32)) public load; }"])
      expect(reach(t).join(" "), t).toMatch(/selector of the cheatcode/);
    for (const t of ["contract Store {} contract S { Store public store; }", "contract S { uint public total; mapping(address => uint) public etch; }"]) expect(reach(t), t).toEqual([]);
    expect(reach("contract S { uint public record; }").join(" ")).toMatch(/selector of the cheatcode record/); // record() is itself a cheatcode
  });
  it("C1 does not touch internal/private functions, libraries, allowed names or ordinary stubs", () => {
    for (const t of ["contract S { function store(uint x) internal {} function load() private {} }", "library L { function store(uint x) external {} }",
      "interface I { function prank(address) external; function warp(uint256) external; }", "contract FakeOracle { uint public price = 1; function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) {} }",
      "interface IERC20 { function transfer(address, uint256) external returns (bool); function balanceOf(address) external view returns (uint256); }"])
      expect(reach(t), t).toEqual([]);
  });
  it("C2: a parameter whose type cannot be resolved is refused (its selector cannot be checked)", () => {
    expect(reach("interface I { function f(Rpc memory r) external; }").join(" ")).toMatch(/cannot be computed/);
    expect(reach("interface I { function f(Other.S memory r) external; }").join(" ")).toMatch(/cannot be computed/);
    expect(reach("interface I { function f(Vault.P memory p) external; }")).toEqual([]);
  });
  it("C3–C6: hex\"…\", cheatcode-address pieces, hevm bytes, decoded or joined strings, VmSafe", () => {
    const cases: Array<[string, RegExp]> = [
      ['contract C { bytes h = hex"00"; }', /hex"…"/], ["contract C { bytes h = hex'6865766d'; }", /hex"…"/],
      ["contract C { address a = address(uint160(0x7109709ecfa91a80626ff3989d68f67f00000000) + 0x5b1dd12d); }", /part of the cheatcode address/],
      ["contract C { uint160 a = 0x7109709e_cfa91a80 << 96; }", /part of the cheatcode address/], ["contract C { uint160 a = 0x5b1dd12d; }", /part of the cheatcode address/],
      ["contract C { uint160 a = 645326474426547203313410069153905908525362434349; }", /decimal literal/],
      ["contract C { bytes32 h = keccak256(abi.encodePacked(bytes15(0x6865766d20636865617420636f6465))); }", /hevm/],
      ['contract C { bytes32 h = keccak256("\\x68evm cheat code"); }', /decodes/], ['contract C { bytes32 h = keccak256("\\u0068evm"); }', /decodes/],
      ['contract C { bytes32 h = keccak256("he" "vm ch" "eat code"); }', /join/], ['contract C { bytes32 h = keccak256(abi.encodePacked("h", "e", "v", "m")); }', /join/],
      ["contract C { function f() public { VmSafe(address(1)).getNonce(address(this)); } }", /VmSafe/],
    ];
    for (const [t, re] of cases) expect(reach(t).join(" "), t).toMatch(re);
    expect(reach('contract C { uint x = 0x1234567890abcdef; uint y = 123456789012345; string s = "cheap code"; }')).toEqual([]);
  });
});
