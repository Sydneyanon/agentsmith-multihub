import { describe, expect, it } from "vitest";
import { callArgs, codeOf, decide, declaredNames, functionBody, nameOf, type Run, type SourceFile, staticChecks, stripComments, testNames, typedVars } from "./sentinel-rp1.js";

const TARGET = { path: "src/Vault.sol", contract: "Vault", vulnerable: "pragma solidity ^0.8.20;\ncontract Vault { mapping(address=>uint) public bal; function withdraw() external { } }\ninterface IVault {}\n", fixed: "pragma solidity ^0.8.20;\ncontract Vault { mapping(address=>uint) public bal; function withdraw() external { require(true); } }\ninterface IVault {}\n" };
const testFile = (body: string, extra = "") => `pragma solidity ^0.8.20;\nimport "forge-std/Test.sol";\nimport "../src/Vault.sol";\n${extra}\ncontract T is Test {\n Vault v;\n function setUp() public { v = new Vault(); }\n function test_drain() public {\n ${body}\n }\n}\n`;
const GOOD = "v.withdraw(); assertEq(address(v).balance, 0);";
const run = (files: SourceFile[], readme = "test_drain: impact", proof: object | null = { proof_test: "test_drain", impact: "drains the vault" }) => staticChecks({ files, target: TARGET, readme, proof });
const one = (body: string, extra = "") => run([{ path: "test/T.t.sol", text: testFile(body, extra) }]);
const failed = (r: ReturnType<typeof run>) => r.checks.filter((c) => c.result === "fail").map((c) => c.check);

describe("RP-1 Sentinel parsing helpers", () => {
  it("strips comments but keeps strings and offsets", () => {
    const s = 'a // assertEq(1,2);\nb /* x */ "//not"';
    expect(stripComments(s)).toHaveLength(s.length);
    expect(stripComments(s)).not.toContain("assertEq");
    expect(stripComments(s)).toContain('"//not"');
    expect(codeOf('x("hevm cheat code")')).toBe(`x("${" ".repeat(15)}")`);
  });
  it("reads names, bodies, arguments and typed variables", () => {
    expect(declaredNames(TARGET.vulnerable)).toEqual(["Vault", "IVault"]);
    expect(testNames("function test_a() {} // function test_b()")).toEqual(["test_a"]);
    const code = "function f() { g(a, h(b, c), {x: 1}); }";
    expect(functionBody(code, "f")).toBe("{ g(a, h(b, c), {x: 1}); }");
    expect(callArgs(code, code.indexOf("g(") + 1)).toEqual(["a", "h(b, c)", "{x: 1}"]);
    expect(typedVars("Vault v; Vault public w = x; function f(Vault memory z) {}", ["Vault"])).toEqual(["v", "w", "z"]);
    expect(nameOf("test/T.t.sol:T::test_drain()")).toBe("test_drain");
  });
});

describe("RP-1 Sentinel static checks (Grok b06039ef #6)", () => {
  it("passes a well-formed attempt and lists it for review", () => {
    const r = one(GOOD, "");
    expect(r.failure).toBeNull(); expect(r.proofTest).toBe("test_drain"); expect(r.listed).toEqual(["test_drain"]);
  });
  it("H1: a commented, trivial or self-defined assertion is not an assertion", () => {
    expect(one("v.withdraw(); // assertEq(address(v).balance, 0);").failure).toBe("revert only");
    expect(one("v.withdraw(); /* assertEq(x, 1); */").failure).toBe("revert only");
    expect(one("v.withdraw(); assertTrue(true); assertEq(1, 1);").failure).toBe("trivial assertion only");
    expect(failed(one(GOOD, "function assertEq(uint a, uint b) pure { }"))).toContain("cheatcodes");
    expect(failed(one(`${GOOD} require(false, "assertion failed: forged");`))).toContain("cheatcodes");
    expect(failed(one(`${GOOD} fail();`))).toContain("cheatcodes");
  });
  it("H2: every aliased or non-allowed cheatcode form is refused", () => {
    for (const b of [
      "vm.store(address(v), bytes32(0), bytes32(uint(1)));", "vm.etch(address(v), hex\"00\");", "vm.mockCall(address(v), \"\", \"\");", "vm.mockCalls(address(v), \"\", new bytes[](0));",
      "vm.mockFunction(address(v), address(1), \"\");", "vm.deployCode(\"X\");", "vm.allowCheatcodes(address(1));", "vm.skip(true);", "vm.envUint(\"K\");", "vm.ffi(new string[](0));", "vm.load(address(v), 0);",
      "Vm(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D).store(address(v), 0, 0);", "address(vm).call(abi.encodeWithSignature(\"store(address,bytes32,bytes32)\", v, 0, 0));",
      "address c = address(uint160(uint256(keccak256(\"hevm cheat code\"))));", "stdstore.target(address(v)).sig(\"bal(address)\").checked_write(1);", "deal(address(tok), address(this), 1);",
      "assembly { sstore(0, 1) }", "deployCodeTo(\"X\", address(v));", "address(v).call(abi.encodeWithSelector(0x70ca10bb));", "Cheats(VM_ADDRESS).store(address(v), 0, 0);",
    ]) expect(failed(one(`${b} ${GOOD}`)), b).toContain("cheatcodes");
    for (const ok of ["vm.prank(address(1));", "vm.warp(100);", "vm.roll(2);", "vm.deal(address(1), 1 ether);", "deal(address(1), 1 ether);", "vm.expectEmit();", "(uint8 a, bytes32 r, bytes32 s) = vm.sign(1, bytes32(0));", "payable(address(1)).call{value: 1}(\"\");"])
      expect(one(`${ok} ${GOOD}`).failure, ok).toBeNull();
  });
  it("H5: no file or declaration may shadow the target, no remapping of forge-std or the target", () => {
    expect(run([{ path: "test/T.t.sol", text: testFile(GOOD) }, { path: "src/Vault.sol", text: "contract Vault {}" }]).failure).toMatch(/target copy/);
    expect(run([{ path: "test/T.t.sol", text: testFile(GOOD) }, { path: "lib/forge-std/src/Test.sol", text: "" }]).failure).toMatch(/target copy/);
    expect(run([{ path: "test/T.t.sol", text: testFile(GOOD) }, { path: "test/Helper.sol", text: "interface IVault { }" }]).failure).toMatch(/redeclares/);
    for (const m of ["forge-std/=test/fake/", "src/=test/stubs/", "x/=src/", "@a/=lib/x/Vault.sol"]) expect(run([{ path: "test/T.t.sol", text: testFile(GOOD) }, { path: "remappings.txt", text: m }]).failure, m).toMatch(/remapping/);
    expect(run([{ path: "test/T.t.sol", text: testFile(GOOD) }, { path: "remappings.txt", text: "@openzeppelin/=lib/oz/contracts/" }]).failure).toBeNull();
  });
  it("H3: a proof test must be designated in proof.json, and every test listed", () => {
    expect(run([{ path: "test/T.t.sol", text: testFile(GOOD) }], "test_drain", null).failure).toBe("no designated proof test");
    expect(run([{ path: "test/T.t.sol", text: testFile(GOOD) }], "test_drain", { proof_test: "test_other", impact: "x" }).failure).toBe("no designated proof test");
    expect(run([{ path: "test/T.t.sol", text: testFile(GOOD) }], "nothing").failure).toMatch(/not listed/);
    expect(run([{ path: "test/T.t.sol", text: testFile(GOOD) }, { path: "test/Helper.sol", text: "contract H { function test_hidden() public {} }" }]).failure).toMatch(/not listed/);
  });
  it("H4: the proof test must reference the target", () => {
    const own = "pragma solidity ^0.8.20;\nimport \"forge-std/Test.sol\";\ncontract Mock { uint public x; }\ncontract T is Test { Mock m; function setUp() public { m = new Mock(); } function test_drain() public { assertEq(m.x(), 0); } }";
    expect(run([{ path: "test/T.t.sol", text: own }]).failure).toBe("proof test does not reference the target");
  });
  it("H6: no prank or deal as the target; pranks, deals and harnesses are listed", () => {
    expect(one(`vm.prank(address(v)); ${GOOD}`).failure).toBe("prank or deal as the target");
    expect(one(`vm.deal(address(v), 1); ${GOOD}`).failure).toBe("prank or deal as the target");
    const r = one(`vm.prank(address(0xBEEF)); ${GOOD}`, "contract H is Vault { }");
    expect(r.failure).toBeNull(); expect(r.review.pranks).toHaveLength(1); expect(r.review.inherits).toEqual(["test/T.t.sol: H is Vault"]);
  });
});

describe("RP-1 Sentinel revision 3 (Grok b06039ef #16 R1-R3)", () => {
  it("R1: assertions resting on bytecode or gas are refused (Grok's three probes and the related forms)", () => {
    for (const b of [
      "assertEq(address(v).codehash, bytes32(uint(1)));", "assertEq(type(Vault).runtimeCode.length, 10);", "uint g = gasleft(); v.withdraw(); assertGt(g - gasleft(), 5000);",
      "assertEq(address(v).code.length, 10);", "bytes memory c = type(Vault).creationCode; assertEq(c.length, 1);", "(bool ok, ) = address(v).call{gas: 2300}(\"\"); assertTrue(ok);",
      "(bool ok, ) = address(v).call{value: 1, gas: 5000}(\"\"); assertTrue(ok);",
    ]) expect(failed(one(`${b} ${GOOD}`)), b).toContain("cheatcodes");
    expect(one(GOOD).failure).toBeNull(); // the plain proof still passes
  });
  it("R2: a test function in a support file, a testFail* or an invariant* is refused", () => {
    expect(run([{ path: "test/T.t.sol", text: testFile(GOOD) }, { path: "src/Support.sol", text: "contract S { function test_p() public {} }" }], "test_drain test_p").failure).toBe("test function outside test/, or a testFail*/invariant* test");
    expect(one(GOOD, "contract U is Test { function testFail_x() public { } }").failure).toBe("test function outside test/, or a testFail*/invariant* test");
    expect(one(GOOD, "contract U is Test { function invariant_x() public { } }").failure).toBe("test function outside test/, or a testFail*/invariant* test");
  });
  it("R2: a result name repeated in a run refuses (no first-match attribution)", () => {
    const L = ["test_drain"];
    const v: Run = { built: true, code: null, setUpFailed: false, results: [{ name: "test_drain", passed: true, reason: null }] };
    const f: Run = { built: true, code: null, setUpFailed: false, results: [{ name: "test_drain", passed: false, reason: "assertion failed: 0 != 1" }, { name: "test_drain", passed: true, reason: null }] };
    expect(decide(L, "test_drain", [v, v], [f, f])).toMatchObject({ outcome: "NOT PROVEN", reason: "a result name repeats in a run" });
  });
});

describe("RP-1 Sentinel revision 4 (Grok b06039ef #19 R4-R6)", () => {
  it("R4: assertions on declarations are refused (Grok's probes: CREATE2 address, interfaceId, a selector assertion)", () => {
    for (const b of [
      "Vault w = new Vault{salt: bytes32(0)}(); assertEq(address(w), address(0x1234));", "Vault w = new Vault{value: 1, salt: bytes32(uint(7))}(); assertTrue(address(w) != address(0));",
      "assertEq(computeCreate2Address(bytes32(0), bytes32(0), address(this)), address(1));", "assertEq(type(IVault).interfaceId, bytes4(0x01020304));", "assertEq(v.withdraw.selector, bytes4(0x3ccfd60b));",
    ]) expect(failed(one(`${b} ${GOOD}`)), b).toContain("cheatcodes");
    expect(one(`vm.expectRevert(Vault.withdraw.selector); ${GOOD}`).failure).toBeNull(); // expectRevert(X.selector) stays allowed
  });
  it("R5: no revert or require in test files; a stub reverts only with a plain literal without assert/fail (Grok's concat probe)", () => {
    expect(failed(one(`${GOOD} revert(string.concat("assertion", " failed"));`))).toContain("cheatcodes");
    expect(failed(one(`require(address(v) != address(0)); ${GOOD}`))).toContain("cheatcodes");
    const withStub = (stub: string) => run([{ path: "test/T.t.sol", text: testFile(GOOD) }, { path: "src/Stub.sol", text: `pragma solidity ^0.8.20;\ncontract Stub { function f(bool b) external pure { ${stub} } }\n` }]);
    for (const bad of ['revert(string.concat("assertion", " failed"));', 'require(b, "assertion failed");', 'require(b, string(abi.encodePacked("asser", "tion failed")));', 'revert("\\x61ssertion failed");', 'revert("Fail");', "revert AssertionFailed();", 'require(b, unicode"x");'])
      expect(withStub(bad).failure, bad).toBe("forbidden cheatcode or form");
    for (const ok of ['require(b, "not enough");', "require(b);", 'revert("paused");', "revert();", "revert Paused();"]) expect(withStub(ok).failure, ok).toBeNull();
  });
  it("R6: the GOOD proof still passes", () => { expect(one(GOOD).failure).toBeNull(); });
});

describe("RP-1 Sentinel revision 5 (Grok b06039ef #22 R7-R8)", () => {
  it("R7: try/catch and a low-level success flag are refused (Grok's three probes)", () => {
    for (const b of [
      "bool ok; try v.withdraw() { ok = true; } catch { ok = false; } assertTrue(ok);", "try v.withdraw() { } catch { assertEq(uint256(1), uint256(2)); }",
      "(bool ok, ) = address(v).call(\"\"); assertTrue(ok);", "(bool ok, bytes memory d) = address(v).call{value: 1}(\"\"); assertTrue(ok);", "bool ok = payable(address(v)).send(1); assertTrue(ok);",
    ]) expect(failed(one(`${b} ${GOOD}`)), b).toContain("cheatcodes");
    const stub = run([{ path: "test/T.t.sol", text: testFile(GOOD) }, { path: "src/Stub.sol", text: "pragma solidity ^0.8.20;\ncontract Stub { function f(address v) external { (bool ok, ) = v.call{value: 1}(\"\"); ok; } }\n" }]);
    expect(stub.failure).toBe("forbidden cheatcode or form");
    expect(one(`payable(address(1)).call{value: 1}(""); ${GOOD}`).failure).toBeNull(); // a value send whose result is not used stays allowed
  });
  it("R8: the GOOD proof still passes", () => { expect(one(GOOD).failure).toBeNull(); });
});

describe("RP-1 Sentinel revision 6 (Grok b06039ef #26 R9-R10)", () => {
  it("R9: a predeclared tuple, a send in assert*, and a send in an if condition are refused (Grok's three probes)", () => {
    for (const b of [
      "bool ok; bytes memory ret; (ok, ret) = address(v).call(\"\"); assertTrue(ok);",
      "assertTrue(payable(address(v)).send(1 ether));",
      "if (payable(address(v)).send(1 ether)) { assertEq(uint256(1), uint256(2)); }",
      "bool ok; ok = payable(address(v)).send(1);", "while (payable(address(v)).send(1)) { }", "assertFalse(address(v).call{value: 1}(\"\") == false);",
    ]) { expect(failed(one(`${b} ${GOOD}`)), b).toContain("cheatcodes"); expect(one(`${b} ${GOOD}`).checks.map((c) => c.detail).join(" | "), b).toMatch(/low-level/); }
    const stub = run([{ path: "test/T.t.sol", text: testFile(GOOD) }, { path: "src/Stub.sol", text: "pragma solidity ^0.8.20;\ncontract Stub { function f(address payable v) external { require(v.send(1)); } }\n" }]);
    expect(stub.failure).toBe("forbidden cheatcode or form");
  });
  it("R10: an unused value send, == comparisons and names like callback/sendTokens stay allowed; GOOD still passes", () => {
    expect(one(`payable(address(1)).call{value: 1}(""); ${GOOD}`).failure).toBeNull();
    for (const ok of ["uint256 n = callback(1); n;", "uint256 m = sendTokens(2); m;", "if (address(v).balance == 0) { }"])
      expect(one(`${ok} ${GOOD}`).checks.map((c) => c.detail).join(" | "), ok).not.toMatch(/low-level|send\/call/);
    expect(one(GOOD).failure).toBeNull();
  });
});

describe("RP-1 Sentinel revision 7 (Grok b06039ef #30 R11-R12)", () => {
  it("R11: a helper returning a call or send result, and a send in a for condition, are refused (Grok's three probes)", () => {
    const probes = [
      "function flag() internal returns (bool, bytes memory) { return address(v).call(\"\"); } function test_p() public { (bool ok,) = flag(); assertTrue(ok); }",
      "function flag() internal returns (bool) { return payable(address(v)).send(0); } function test_p() public { assertTrue(flag()); }",
    ];
    for (const fn of probes) { const r = run([{ path: "test/T.t.sol", text: testFile(GOOD).replace(/\n}\s*$/, `\n  ${fn}\n}\n`) }]); expect(failed(r), fn).toContain("cheatcodes"); expect(r.checks.map((c) => c.detail).join(" | "), fn).toMatch(/low-level/); }
    const b = "for (; payable(address(v)).send(1 ether); ) { assertEq(uint256(1), uint256(2)); }";
    expect(failed(one(`${b} ${GOOD}`)), b).toContain("cheatcodes"); expect(one(`${b} ${GOOD}`).checks.map((c) => c.detail).join(" | ")).toMatch(/low-level/);
  });
  it("R12: a plain for loop, a returned non-call value and GOOD still pass", () => {
    for (const ok of ["for (uint256 i = 0; i < 2; i++) { }", "payable(address(1)).call{value: 1}(\"\");"]) expect(one(`${ok} ${GOOD}`).failure, ok).toBeNull();
    expect(one(GOOD).failure).toBeNull();
  });
});

describe("RP-1 Sentinel outcome (H3, H7)", () => {
  const ok = (names: string[], fails: Record<string, string> = {}): Run => ({ built: true, code: null, setUpFailed: false, results: names.map((n) => ({ name: n, passed: !(n in fails), reason: fails[n] ?? null })) });
  const L = ["test_drain", "test_sanity"];
  it("PROVEN only when the proof test fails at an assertion and everything else passes on both", () => {
    const f = ok(L, { test_drain: "assertion failed: 0 != 1" });
    expect(decide(L, "test_drain", [ok(L), ok(L)], [f, f]).outcome).toBe("PROVEN (machine)");
  });
  it("a setUp failure on the fixed twin is not a proof", () => {
    const f: Run = { built: true, code: null, setUpFailed: true, results: [{ name: "setUp", passed: false, reason: "ctor" }] };
    expect(decide(L, "test_drain", [ok(L), ok(L)], [f, f])).toMatchObject({ outcome: "NOT PROVEN", reason: "setUp fails on the fixed twin" });
  });
  it("a revert on the fixed twin is a differential, not shown impact", () => {
    const f = ok(L, { test_drain: "not owner" });
    expect(decide(L, "test_drain", [ok(L), ok(L)], [f, f]).outcome).toBe("DIFFERENTIAL REPRODUCTION");
  });
  it("an unlisted test in the results refuses", () => {
    const f = ok([...L, "test_hidden"], { test_drain: "assertion failed: 0 != 1" });
    expect(decide(L, "test_drain", [ok(L), ok(L)], [f, f]).reason).toBe("an unlisted test ran");
  });
  it("a sanity test failing on the fixed twin, or a non-reproducible run, refuses", () => {
    const f = ok(L, { test_drain: "assertion failed: 0 != 1", test_sanity: "assertion failed" });
    expect(decide(L, "test_drain", [ok(L), ok(L)], [f, f]).reason).toBe("a non-proof test fails on the fixed twin");
    const g = ok(L, { test_drain: "assertion failed: 0 != 1" });
    expect(decide(L, "test_drain", [ok(L), ok(L, { test_drain: "x" })], [g, g]).reason).toBe("not reproducible");
    const nb: Run = { built: false, code: "compile_failed", setUpFailed: false, results: [] };
    expect(decide(L, "test_drain", [ok(L), ok(L)], [nb, nb]).outcome).toBe("VULNERABLE-ONLY");
  });
});

describe("RP-1 Sentinel post-trial review items (Grok fe077795 #4)", () => {
  it("(a) a low-level call or send whose result is discarded is listed and flagged; a used result is not", () => {
    for (const b of [`payable(address(v)).call{value: 1}(""); ${GOOD}`, `payable(address(v)).send(1); ${GOOD}`, `address(v).call(""); ${GOOD}`]) {
      const r = one(b); expect(r.review.unused_results.length, b).toBe(1); expect(r.review.flags.join(" "), b).toMatch(/unused-result call/);
    }
    for (const b of [GOOD, `(bool ok,) = payable(address(v)).call{value: 1}(""); ok; ${GOOD}`]) { const r = one(b); expect(r.review.unused_results, b).toEqual([]); expect(r.review.flags, b).toEqual([]); }
  });
  it("(b) a local interface naming a target function plus a harness with fallback/receive is flagged; either alone is only listed", () => {
    const iface = "interface ILocal { function withdraw() external; }";
    const harness = "contract H { receive() external payable {} fallback() external payable {} }";
    const both = one(GOOD, `${iface}\n${harness}`);
    expect(both.review.local_interfaces).toEqual(["test/T.t.sol: interface ILocal declares target function(s) withdraw"]);
    expect(both.review.receivers).toEqual(["test/T.t.sol: contract H has receive and fallback"]);
    expect(both.review.flags.join(" ")).toMatch(/local interface plus a harness fallback\/receive/);
    expect(one(GOOD, iface).review.flags).toEqual([]); expect(one(GOOD, harness).review.flags).toEqual([]);
    expect(one(GOOD, "interface IOther { function deposit() external; }\n" + harness).review.local_interfaces).toEqual([]);
  });
  it("review items never change the outcome or the failure: GOOD with both flags still passes the static checks", () => {
    const r = one(`payable(address(v)).send(1); ${GOOD}`, "interface ILocal { function withdraw() external; }\ncontract H { receive() external payable {} }");
    expect(r.failure).toBeNull(); expect(r.review.flags.length).toBe(2);
  });
});

describe("RP-1 Sentinel RP-2 items (Grok fe077795 #7 §2)", () => {
  it("§2.1: a discarded result handed to a helper, or wrapped in parentheses, is flagged; an assigned or asserted one is not", () => {
    for (const b of [`_poke(payable(address(v)).send(1)); ${GOOD}`, `(payable(address(v)).send(1)); ${GOOD}`, `abi.encode(address(v).call("")); ${GOOD}`])
      expect(one(b, "").review.unused_results.length, b).toBe(1);
    expect(one(`bool ok = payable(address(v)).send(1); ok; ${GOOD}`).review.unused_results).toEqual([]);
  });
  it("§2.2: a local interface with a signature only the vulnerable target has is a hard stop; a shared signature is only flagged", async () => {
    const { signatures } = await import("./sentinel-rp1.js");
    expect([...signatures("function f(uint a, address payable b, bytes memory c) external; function g() public {}")]).toEqual(["f(uint256,address,bytes)", "g()"]);
    const target = { path: "src/W.sol", contract: "W", vulnerable: "pragma solidity ^0.8.20;\ncontract W { function removeOwnerAtIndex(uint256 i) external {} function owner() external {} }\n",
      fixed: "pragma solidity ^0.8.20;\ncontract W { function removeOwnerAtIndex(uint256 i, bytes32 o) external {} function owner() external {} }\n" };
    const body = (iface: string) => `pragma solidity ^0.8.20;\nimport "forge-std/Test.sol";\nimport "../src/W.sol";\n${iface}\ncontract T is Test {\n W w;\n function setUp() public { w = new W(); }\n function test_drain() public {\n w.owner(); assertEq(address(w).balance, 0);\n }\n}\n`;
    const run2 = (iface: string) => staticChecks({ files: [{ path: "test/T.t.sol", text: body(iface) }], target, readme: "test_drain", proof: { proof_test: "test_drain", impact: "x" } });
    const bad = run2("interface IOld { function removeOwnerAtIndex(uint256) external; }");
    expect(bad.failure).toBe("local interface names a function absent from the fixed target");
    expect(bad.checks.find((c) => c.check === "no vulnerable-only interface")!.detail).toMatch(/removeOwnerAtIndex\(uint256\) in interface IOld/);
    for (const decl of ["abstract contract IOld { function removeOwnerAtIndex(uint256) external virtual; }", "contract IOld { function removeOwnerAtIndex(uint256 i) external {} }",
      // Grok fe077795 #13 edit C: no skip for a contract that inherits Test
      "contract X is Test { function removeOwnerAtIndex(uint256 i) external {} }", "abstract contract X is Test { function removeOwnerAtIndex(uint256) external virtual; }",
      "interface X is Test { function removeOwnerAtIndex(uint256) external; }", "contract X is Base, Test { function removeOwnerAtIndex(uint256 i) external {} }"])
      expect(run2(decl).failure, decl).toBe("local interface names a function absent from the fixed target"); // Grok fe077795 #10 edit A
    const ok = run2("interface IOwn { function owner() external; }");
    expect(ok.failure).toBeNull(); expect(ok.review.local_interfaces.length).toBe(1);
  });
});

describe("RP-1 Sentinel RP-2 edit B (Grok fe077795 #10)", () => {
  it("a call result passed into an emit is flagged as discarded", () => {
    const r = one(`emit Log(address(v).call("")); ${GOOD}`, "");
    expect(r.review.unused_results.length).toBe(1); expect(r.review.flags.join(" ")).toMatch(/unused-result call/);
  });
});
