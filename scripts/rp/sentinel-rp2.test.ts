import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { SENTINEL_CHECK_NAMES, staticChecksRp2 } from "./sentinel-rp2.js";
import { decide, staticChecks, type Run, type SourceFile } from "./sentinel-rp1.js";

const ORACLE = "0x1111111111111111111111111111111111111111";
const OTHER = "0x2222222222222222222222222222222222222222";
const SELFADDR = "0x3333333333333333333333333333333333333333";
const TV = `pragma solidity ^0.8.20;\ninterface IOracle { function price() external view returns (uint); }\ncontract Vault { address constant ORACLE = ${ORACLE}; Vault constant ME = Vault(${SELFADDR}); mapping(address=>uint) public bal; function withdraw() external { IOracle(ORACLE).price(); } }\n`;
const TARGET = { path: "src/Vault.sol", contract: "Vault", vulnerable: TV, fixed: TV.replace("function withdraw() external {", "function withdraw() external { require(true);") };
const STUB = "pragma solidity ^0.8.20;\ncontract FakeOracle { function price() external pure returns (uint) { return 1; } }\n";
const testFile = (setUp: string, body = "v.withdraw(); assertEq(address(v).balance, 0);", extra = "") => `pragma solidity ^0.8.20;\nimport "forge-std/Test.sol";\nimport "../src/Vault.sol";\nimport "../stubs/FakeOracle.sol";\n${extra}\ncontract T is Test {\n Vault v; FakeOracle o;\n function setUp() public { v = new Vault(); ${setUp} }\n function test_drain() public {\n ${body}\n }\n}\n`;
const run = (files: SourceFile[]) => staticChecksRp2({ files, target: TARGET, readme: "test_drain: impact", proof: { proof_test: "test_drain", impact: "drains the vault" } });
const withStub = (t: string, stub = STUB, more: SourceFile[] = []) => run([{ path: "test/T.t.sol", text: t }, { path: "stubs/FakeOracle.sol", text: stub }, ...more]);
const failed = (r: ReturnType<typeof run>) => r.checks.filter((c) => c.result === "fail").map((c) => c.check);
const ETCH = `vm.etch(${ORACLE}, address(new FakeOracle()).code);`;

const LIB = (body: string, decl = 'bytes32 constant POSITION = keccak256("app.storage");', head = "internal pure returns (S storage s)") => `pragma solidity ^0.8.20;\nlibrary LibS {\n ${decl}\n struct S { uint x; }\n function s() ${head} ${body}\n}\ncontract Stub { function x() external view returns (uint) { return LibS.s().x; } }\n`;
const GOOD_GETTER = "{ assembly { s.slot := POSITION } }";
const asm = (lib: string, test = testFile("")) => run([{ path: "test/T.t.sol", text: test }, { path: "stubs/FakeOracle.sol", text: STUB }, { path: "stubs/LibS.sol", text: lib }]);
/** a target that hard-codes the slot 0xabab…ab (as a diamond's storage position would be) */
const HEX_SLOT = `0x${"ab".repeat(32)}`;
const HEX_TARGET = { ...TARGET, vulnerable: TARGET.vulnerable + `contract Diamond { bytes32 constant DIAMOND_STORAGE_POSITION = ${HEX_SLOT}; }\n` };
const asmT = (lib: string, target: typeof TARGET, test = testFile("")) => staticChecksRp2({ files: [{ path: "test/T.t.sol", text: test }, { path: "stubs/FakeOracle.sol", text: STUB }, { path: "stubs/LibS.sol", text: lib }], target, readme: "test_drain: impact", proof: { proof_test: "test_drain", impact: "drains the vault" } });

describe("RP-2 Sentinel: RP-1 is reused unchanged", () => {
  it("sentinel-rp1.ts is the reviewed candidate, byte for byte", () => {
    expect(createHash("sha256").update(readFileSync(new URL("./sentinel-rp1.ts", import.meta.url))).digest("hex")).toBe("741ea5ce66a6c657ee074d00bf1d3fafeba67fe677ff764a6c854a2f74834f5a");
  });
  it("an attempt without the new forms gets RP-1's verdict and checks", () => {
    const files = [{ path: "test/T.t.sol", text: testFile("") }, { path: "stubs/FakeOracle.sol", text: STUB }];
    const r1 = staticChecks({ files, target: TARGET, readme: "test_drain: impact", proof: { proof_test: "test_drain", impact: "drains the vault" } });
    const r2 = run(files);
    expect(r2.failure).toBe(r1.failure); expect(r2.failure).toBeNull();
    expect(r2.checks.slice(3)).toEqual(r1.checks); expect(r2.review.stubs).toEqual(r1.review.stubs);
  });
  it("every check name the Sentinel emits is on the fixed list", () => {
    const names = new Set<string>();
    for (const r of [run([{ path: "test/T.t.sol", text: testFile(ETCH) }, { path: "stubs/FakeOracle.sol", text: STUB }]), asm(LIB(GOOD_GETTER))]) for (const c of r.checks) names.add(c.check);
    const ok = (n: string): Run => ({ built: true, code: null, setUpFailed: false, results: [{ name: n, passed: true, reason: null }] });
    for (const f of [ok("test_drain"), { built: false, code: "compile_failed", setUpFailed: false, results: [] }]) for (const c of decide(["test_drain"], "test_drain", [ok("test_drain"), ok("test_drain")], [f, f]).checks) names.add(c.check);
    for (const n of names) expect(SENTINEL_CHECK_NAMES as readonly string[]).toContain(n);
  });
});

describe("RP-2 change 2: storage-slot getter assembly", () => {
  it("accepts exactly the slot-getter shape in a stub, lists it, and RP-1 checks still pass", () => {
    for (const decl of ['bytes32 constant POSITION = keccak256("app.storage");', 'bytes32 internal constant POSITION = bytes32(uint256(keccak256("app.storage")) - 1);', `bytes32 private constant POSITION = 0x${"ab".repeat(32)};`]) {
      const r = asmT(LIB(GOOD_GETTER, decl), HEX_TARGET);
      expect(r.failure, decl).toBeNull(); expect(r.review.slot_getters).toHaveLength(1);
      expect(r.review.flags.join(" ")).toMatch(/storage-slot getter/);
    }
    expect(asm(LIB(GOOD_GETTER, undefined, "pure private returns (S storage s)")).failure).toBeNull();
  });
  it("abuse: a non-constant POSITION", () => {
    expect(asm(LIB(GOOD_GETTER, 'bytes32 POSITION = keccak256("app.storage");')).failure).toMatch(/storage-slot getter/);
    expect(asm(LIB(GOOD_GETTER, "bytes32 immutable POSITION = bytes32(0);")).failure).toMatch(/storage-slot getter/);
    expect(asm(LIB("{ assembly { s.slot := 0 } }")).failure).toMatch(/storage-slot getter/);
    expect(asm(LIB("{ assembly { s.slot := add(POSITION, 1) } }")).failure).toMatch(/storage-slot getter/);
    expect(asm(LIB(GOOD_GETTER, "bytes32 constant POSITION = keccak256(abi.encode(msg.sender));")).failure).toMatch(/storage-slot getter/);
    expect(asm(LIB(GOOD_GETTER, "uint256 constant POSITION = 1;")).failure).toMatch(/storage-slot getter/);
    // a second declaration of the name anywhere in the attempt (shadowing)
    expect(run([{ path: "test/T.t.sol", text: testFile("") }, { path: "stubs/FakeOracle.sol", text: STUB }, { path: "stubs/LibS.sol", text: LIB(GOOD_GETTER) }, { path: "stubs/Other.sol", text: "pragma solidity ^0.8.20;\ncontract Other { bytes32 constant POSITION = bytes32(0); }\n" }]).failure).toMatch(/storage-slot getter/);
  });
  it("abuse: extra statements in the block or in the function, or a different shape", () => {
    for (const body of [
      "{ assembly { s.slot := POSITION sstore(0, 1) } }", "{ assembly { s.slot := POSITION } assembly { sstore(0, 1) } }", "{ uint y = 1; assembly { s.slot := POSITION } }",
      '{ assembly ("memory-safe") { s.slot := POSITION } }', "{ assembly { s.offset := POSITION } }", "{ assembly { t.slot := POSITION } }",
      "{ assembly { s.slot := POSITION } s.x = 1; }", "{ assembly { let p := POSITION s.slot := p } }",
    ]) expect(asm(LIB(body)).failure, body).toMatch(/storage-slot getter/);
    expect(asm(LIB(GOOD_GETTER, undefined, "internal view returns (S storage s)")).failure).toMatch(/storage-slot getter/);
    expect(asm(LIB(GOOD_GETTER, undefined, "public pure returns (S storage s)")).failure).toMatch(/storage-slot getter/);
    expect(asm(LIB(GOOD_GETTER.replace("{ a", "{ a"), undefined, "internal pure returns (S storage s, uint y)")).failure).toMatch(/storage-slot getter/);
    expect(asm(LIB(GOOD_GETTER).replace("function s()", "function s(uint i)")).failure).toMatch(/storage-slot getter/);
  });
  it("abuse: assembly outside a stub, in the test contract, in setUp, in a Test-derived stub", () => {
    expect(asm(LIB(GOOD_GETTER), testFile("assembly { sstore(0, 1) }")).failure).toMatch(/storage-slot getter/);
    expect(asm(LIB(GOOD_GETTER), testFile("", "v.withdraw(); assembly { s.slot := POSITION } assertEq(address(v).balance, 0);")).failure).toMatch(/storage-slot getter/);
    // the exact getter shape, but in a test file
    expect(run([{ path: "test/T.t.sol", text: testFile("") }, { path: "stubs/FakeOracle.sol", text: STUB }, { path: "test/LibS.sol", text: LIB(GOOD_GETTER) }]).failure).toMatch(/storage-slot getter/);
    expect(asm(LIB(GOOD_GETTER).replace("library LibS {", 'import "forge-std/Test.sol";\ncontract LibS is Test {')).failure).toMatch(/storage-slot getter/);
    expect(asm(LIB("{ assembly { sstore(0, 1) } }")).failure).toMatch(/storage-slot getter/);
    const r = asm(LIB(GOOD_GETTER), testFile("assembly { sstore(0, 1) }"));
    expect(failed(r)).toEqual(["storage-slot assembly"]); expect(r.checks.find((c) => c.check === "storage-slot assembly")!.detail).toMatch(/test file/);
  });
  it("a comment or string saying assembly is not assembly; the stub hash is of the real file", () => {
    const lib = LIB(GOOD_GETTER).replace("struct S", '// assembly { sstore(0,1) }\n string constant NOTE = "assembly"; struct S');
    const r = asm(lib); expect(r.failure).toBeNull();
    expect(r.review.stubs).toContain(`stubs/LibS.sol sha256 ${createHash("sha256").update(lib).digest("hex")}`);
  });
});

describe("RP-2 change 5: the single vm.etch form", () => {
  it("accepts vm.etch(<literal from the target>, address(new Stub()).code) in setUp and lists it", () => {
    const r = withStub(testFile(ETCH)); expect(r.failure).toBeNull();
    expect(r.review.etches).toEqual([`test/T.t.sol: setUp() vm.etch(${ORACLE}, address(new FakeOracle()).code)`]);
    expect(r.review.flags.join(" ")).toMatch(/vm\.etch stand-in: 1/);
    expect(withStub(testFile(`o = new FakeOracle(); vm.etch(${ORACLE}, address(o).code); FakeOracle(${ORACLE}).price();`)).failure).toBeNull();
  });
  it("abuse: a non-literal address", () => {
    for (const a of ["address(o)", "ORACLE_ADDR", `address(${ORACLE})`, `address(uint160(${BigInt(ORACLE).toString()}))`, "makeAddr(\"o\")"])
      expect(withStub(testFile(`address ORACLE_ADDR = ${ORACLE}; vm.etch(${a}, address(new FakeOracle()).code);`)).failure, a).toMatch(/vm\.etch/);
  });
  it("abuse: an address the target does not hard-code (including one only in a comment or string of the target)", () => {
    expect(withStub(testFile(`vm.etch(${OTHER}, address(new FakeOracle()).code);`)).failure).toMatch(/vm\.etch/);
    const t2 = { ...TARGET, vulnerable: TARGET.vulnerable + `// ${OTHER}\ncontract N { string s = "${OTHER}"; }\n` };
    const r = staticChecksRp2({ files: [{ path: "test/T.t.sol", text: testFile(`vm.etch(${OTHER}, address(new FakeOracle()).code);`) }, { path: "stubs/FakeOracle.sol", text: STUB }], target: t2, readme: "test_drain", proof: { proof_test: "test_drain", impact: "x" } });
    expect(r.failure).toMatch(/vm\.etch/); expect(r.checks.find((c) => c.check === "vm.etch form")!.detail).toMatch(/does not appear/);
  });
  it("abuse: an etch in the proof test body, a helper, a constructor or a stub", () => {
    expect(withStub(testFile("", `${ETCH} v.withdraw(); assertEq(address(v).balance, 0);`)).failure).toMatch(/vm\.etch/);
    expect(withStub(testFile("", undefined, `contract H is Test { function helper() public { ${ETCH} } }`)).failure).toMatch(/vm\.etch/);
    expect(withStub(testFile("", undefined, `contract H is Test { constructor() { ${ETCH} } }`)).failure).toMatch(/vm\.etch/);
    expect(withStub(testFile(""), STUB.replace("contract FakeOracle {", `import "forge-std/Test.sol";\ncontract FakeOracle is Test { function setUp() public { vm.etch(${ORACLE}, address(this).code); }`)).failure).toMatch(/vm\.etch/);
    expect(withStub(testFile(`if (true) { ${ETCH} }`)).failure).toMatch(/vm\.etch/);
    expect(withStub(testFile(`bool b = true; b && (vm.etch(${ORACLE}, address(new FakeOracle()).code) == vm.etch(${ORACLE}, address(new FakeOracle()).code));`)).failure).toMatch(/vm\.etch/);
  });
  it("abuse: .code, runtimeCode and creationCode anywhere else stay banned", () => {
    // (a hex"…" literal is now refused first, by the cheatcode-reach check C3)
    for (const s of [`${ETCH} bytes memory c = address(v).code;`, `${ETCH} assertGt(address(v).code.length, 0);`, `bytes memory c = type(FakeOracle).runtimeCode; vm.etch(${ORACLE}, c);`, `bytes memory c = type(FakeOracle).creationCode;`, `${ETCH} vm.etch(${ORACLE}, hex"00");`]) {
      const r = withStub(testFile(s)); expect(r.failure, s).not.toBeNull();
    }
    expect(withStub(testFile(ETCH, "v.withdraw(); assertEq(address(v).code.length, 0);")).failure).toBe("forbidden cheatcode or form");
    expect(withStub(testFile(`vm.etch(${ORACLE}, type(FakeOracle).runtimeCode);`)).failure).toMatch(/vm\.etch/);
    expect(withStub(testFile(`vm.etch(${ORACLE}, address(new FakeOracle()).code.length > 0 ? hex"00" : hex"01");`)).failure).toMatch(/cheatcode/);
    expect(withStub(testFile(`vm.etch(${ORACLE}, address(new FakeOracle()).code.length > 0 ? bytes("0") : bytes("1"));`)).failure).toMatch(/vm\.etch/);
  });
  it("abuse: an etch of the target itself", () => {
    // the code source is the target
    expect(withStub(testFile(`vm.etch(${ORACLE}, address(new Vault()).code);`)).failure).toMatch(/vm\.etch/);
    expect(withStub(testFile(`vm.etch(${ORACLE}, address(v).code);`)).failure).toMatch(/vm\.etch/);
    // the address is the target's own (the target casts it to itself)
    expect(withStub(testFile(`vm.etch(${SELFADDR}, address(new FakeOracle()).code);`)).failure).toMatch(/vm\.etch/);
    // the attempt uses the etched address as the target
    const r = withStub(testFile(`${ETCH} v = Vault(payable(${ORACLE}));`)); expect(r.failure).toMatch(/vm\.etch/);
    expect(r.checks.find((c) => c.check === "vm.etch form")!.detail).toMatch(/target/);
    expect(withStub(testFile(`${ETCH} address a = ${ORACLE};`)).failure).toMatch(/vm\.etch/);
  });
  it("abuse: a stand-in declared in the test file, a stub type that is an interface, twice the same address", () => {
    expect(withStub(testFile(`vm.etch(${ORACLE}, address(new Local()).code);`, undefined, "contract Local { }")).failure).toMatch(/vm\.etch/);
    expect(withStub(testFile(`${ETCH} ${ETCH}`)).failure).toMatch(/vm\.etch/);
  });
  it("a passing etch does not hide anything else in setUp from RP-1", () => {
    expect(withStub(testFile(`${ETCH} vm.store(address(v), bytes32(0), bytes32(0));`)).failure).toBe("forbidden cheatcode or form");
    expect(withStub(testFile(`${ETCH} vm.prank(address(v));`)).failure).toBe("prank or deal as the target");
  });
});

const ICHEAT = "interface ICheat { function store(address,bytes32,bytes32) external; function etch(address,bytes calldata) external; function mockCall(address,bytes calldata,bytes calldata) external; }";
const REACH = "a way to reach the cheatcode contract outside the allow-list";

describe("RP-2 review item 1: cheatcode reach through a computed address (inherited from RP-1's BANNED list)", () => {
  const probes = [
    `ICheat(address(uint160(0x7109709ecfa91a80626ff3989d68f67f00000000) + 0x5b1dd12d)).store(address(v), bytes32(0), bytes32(uint256(1)));`,
    `ICheat(address(uint160(uint256(keccak256(hex"6865766d20636865617420636f6465"))))).mockCall(${ORACLE}, hex"", hex"01");`,
    `ICheat(address(uint160(0x7109709ecfa91a80626ff3989d68f67f00000000) + 0x5b1dd12d)).etch(address(0xBEEF), hex"00");`,
  ];
  it("the reviewer's probes pass RP-1 (the inherited bypass) and are refused by RP-2, first, by the cheatcode-reach check", () => {
    for (const p of probes) {
      const files = [{ path: "test/T.t.sol", text: testFile(p, undefined, ICHEAT) }, { path: "stubs/FakeOracle.sol", text: STUB }];
      expect(staticChecks({ files, target: TARGET, readme: "test_drain", proof: { proof_test: "test_drain", impact: "x" } }).failure, p).toBeNull();
      const r = run(files); expect(r.failure, p).toBe(REACH); expect(failed(r)).toEqual(["cheatcode reach"]);
    }
  });
  it("each part is refused on its own: the interface alone, the split address alone, the keccak of hex alone", () => {
    expect(withStub(testFile("", undefined, ICHEAT)).failure).toBe(REACH);
    expect(withStub(testFile("address c = address(uint160(0x7109709ecfa91a80626ff3989d68f67f00000000) + 0x5b1dd12d); c;")).failure).toBe(REACH);
    expect(withStub(testFile('bytes32 k = keccak256(hex"6865766d20636865617420636f6465"); k;')).failure).toBe(REACH);
    // the interface in a stub file, or as a stub contract's function, is refused too
    expect(withStub(testFile(""), STUB.replace("contract FakeOracle {", "contract FakeOracle { function store(address, bytes32, bytes32) external {}"))).toMatchObject({ failure: REACH });
  });
  it("an ordinary attempt, an etch attempt and a slot-getter attempt still pass", () => {
    expect(withStub(testFile("")).failure).toBeNull(); expect(withStub(testFile(ETCH)).failure).toBeNull(); expect(asm(LIB(GOOD_GETTER)).failure).toBeNull();
  });
});

describe("RP-2 review item 2: vm.etch reachable from the proof body (rp2-etch.ts:57-60)", () => {
  const ETCHER = `contract Etcher is Test { function setUp() public { ${ETCH} } }`;
  it("refuses the reviewer's three cases: new X().setUp(), setUp() again, a setUp(uint) overload", () => {
    for (const t of [
      testFile("", "new Etcher().setUp(); v.withdraw(); assertEq(address(v).balance, 0);", ETCHER),
      testFile(ETCH, "setUp(); v.withdraw(); assertEq(address(v).balance, 0);"),
      testFile("", "setUp(1); v.withdraw(); assertEq(address(v).balance, 0);").replace("function test_drain", `function setUp(uint) public { ${ETCH} }\n function test_drain`),
    ]) { const r = withStub(t); expect(r.failure).toBe("vm.etch other than the allowed setUp form"); expect(failed(r)).toEqual(["vm.etch form"]); }
  });
  it("refuses an etch in the setUp of any contract other than the one declaring the proof test, or a setUp with a modifier", () => {
    expect(withStub(testFile("", undefined, ETCHER)).failure).toBe("vm.etch other than the allowed setUp form");
    expect(withStub(testFile(ETCH).replace("function setUp() public {", "modifier m() { _; _; } function setUp() public m {")).failure).toBe("vm.etch other than the allowed setUp form");
    // the etch in another test file's contract
    expect(run([{ path: "test/T.t.sol", text: testFile("") }, { path: "test/E.t.sol", text: `pragma solidity ^0.8.20;\nimport "forge-std/Test.sol";\nimport "../stubs/FakeOracle.sol";\n${ETCHER}\n` }, { path: "stubs/FakeOracle.sol", text: STUB }]).failure).toBe("vm.etch other than the allowed setUp form");
  });
  it("with an etch present, setUp may be named only in its declaration (super., this., x., a function pointer)", () => {
    for (const b of ["super.setUp();", "this.setUp();", "T(address(this)).setUp();", "function() internal f = setUp; f();"])
      expect(withStub(testFile(ETCH, `${b} v.withdraw(); assertEq(address(v).balance, 0);`)).failure, b).toBe("vm.etch other than the allowed setUp form");
    // without any etch, RP-1's verdict is kept
    expect(withStub(testFile("", "setUp(); v.withdraw(); assertEq(address(v).balance, 0);")).failure).toBeNull();
  });
});

describe("RP-2 review item 3: the etched code comes only from a fresh stub (rp2-etch.ts:72, E5)", () => {
  const E = (v: string) => `vm.etch(${ORACLE}, address(${v}).code);`;
  it("refuses a stub-typed variable cast from the target or from address(this)", () => {
    for (const s of [`FakeOracle s = FakeOracle(address(v)); ${E("s")}`, `FakeOracle s = FakeOracle(address(this)); ${E("s")}`, `o = FakeOracle(address(v)); ${E("o")}`])
      expect(withStub(testFile(s)).failure, s).toBe("vm.etch other than the allowed setUp form");
  });
  it("refuses a variable assigned twice, declared twice, deleted, assigned in a tuple, or from another stub", () => {
    const STUB2 = STUB + "contract OtherStub { }\n";
    for (const s of [`o = new FakeOracle(); o = FakeOracle(address(v)); ${E("o")}`, `FakeOracle o = new FakeOracle(); ${E("o")}`, `o = new FakeOracle(); delete o; ${E("o")}`, `(o, v) = (new FakeOracle(), v); ${E("o")}`])
      expect(withStub(testFile(s)).failure, s).toBe("vm.etch other than the allowed setUp form");
    expect(withStub(testFile(`o = new FakeOracle(); ${E("o")}`, "o = FakeOracle(address(v)); v.withdraw(); assertEq(address(v).balance, 0);")).failure).toBe("vm.etch other than the allowed setUp form");
    expect(withStub(testFile(`OtherStub w = new OtherStub(); ${E("w")}`), STUB2).failure).toBeNull();
    expect(withStub(testFile(`FakeOracle w = FakeOracle(address(new OtherStub())); ${E("w")}`), STUB2).failure).toBe("vm.etch other than the allowed setUp form");
  });
  it("accepts address(new Stub()).code inline, a state variable or a local assigned once from new Stub()", () => {
    expect(withStub(testFile(ETCH)).failure).toBeNull();
    expect(withStub(testFile(`o = new FakeOracle(); ${E("o")}`)).failure).toBeNull();
    expect(withStub(testFile(`FakeOracle s2 = new FakeOracle(); ${E("s2")}`)).failure).toBeNull();
  });
});

describe("RP-2 review item 4: a hex slot constant only if the target holds it verbatim (rp2-assembly.ts:181)", () => {
  it("refuses 0x00…00 (the reviewer's probe), any slot the target does not hold, and one only in a target comment or in other case", () => {
    expect(asm(LIB(GOOD_GETTER, `bytes32 constant POSITION = 0x${"00".repeat(32)};`)).failure).toBe("assembly other than the allowed storage-slot getter");
    expect(asm(LIB(GOOD_GETTER, `bytes32 constant POSITION = ${HEX_SLOT};`)).failure).toBe("assembly other than the allowed storage-slot getter");
    expect(asmT(LIB(GOOD_GETTER, `bytes32 constant POSITION = ${HEX_SLOT};`), { ...TARGET, vulnerable: TARGET.vulnerable + `// ${HEX_SLOT}\n` }).failure).toBe("assembly other than the allowed storage-slot getter");
    expect(asmT(LIB(GOOD_GETTER, `bytes32 constant POSITION = ${HEX_SLOT.toUpperCase().replace("0X", "0x")};`), HEX_TARGET).failure).toBe("assembly other than the allowed storage-slot getter");
    // the fixed twin alone does not count
    expect(asmT(LIB(GOOD_GETTER, `bytes32 constant POSITION = ${HEX_SLOT};`), { ...TARGET, fixed: HEX_TARGET.vulnerable }).failure).toBe("assembly other than the allowed storage-slot getter");
    const r = asm(LIB(GOOD_GETTER, `bytes32 constant POSITION = 0x${"00".repeat(32)};`), testFile("LibS.s().x = 5;", undefined, 'import "../stubs/LibS.sol";'));
    expect(r.checks.find((c) => c.check === "storage-slot assembly")!.detail).toMatch(/does not appear verbatim/);
  });
  it("accepts the hex slot the target holds, and the keccak forms anywhere", () => {
    expect(asmT(LIB(GOOD_GETTER, `bytes32 constant POSITION = ${HEX_SLOT};`), HEX_TARGET).failure).toBeNull();
    expect(asm(LIB(GOOD_GETTER)).failure).toBeNull();
  });
});

describe("RP-2 review item 5: the LibDiamond pair `bytes32 position = CONST; assembly { ds.slot := position }`", () => {
  const PAIR = "{ bytes32 position = POSITION; assembly { s.slot := position } }";
  it("accepts exactly the pair, with A5 on CONST, and lists it", () => {
    const r = asm(LIB(PAIR)); expect(r.failure).toBeNull(); expect(r.review.slot_getters[0]).toMatch(/s\.slot := position = POSITION = keccak256/);
    expect(asm(LIB(PAIR, 'bytes32 internal constant POSITION = bytes32(uint256(keccak256("diamond.standard.diamond.storage")) - 1);')).failure).toBeNull();
    expect(asmT(LIB(PAIR, `bytes32 constant POSITION = ${HEX_SLOT};`), HEX_TARGET).failure).toBeNull();
  });
  it("abuse: reassigned position, arithmetic on position, other assembly, a CONST failing A5, a third statement, names shared", () => {
    for (const [body, decl] of [
      ["{ bytes32 position = POSITION; position = bytes32(0); assembly { s.slot := position } }", undefined],
      ["{ bytes32 position = bytes32(uint256(POSITION) + 1); assembly { s.slot := position } }", undefined],
      ["{ bytes32 position = POSITION; assembly { s.slot := add(position, 1) } }", undefined],
      ["{ bytes32 position = POSITION; assembly { s.slot := position sstore(0, 1) } }", undefined],
      ["{ bytes32 position = POSITION; assembly { let p := position s.slot := p } }", undefined],
      ["{ bytes32 position = POSITION; assembly { s.slot := POSITION } }", undefined],
      ["{ bytes32 position = POSITION; assembly { s.slot := position } s.x = 1; }", undefined],
      ["{ uint256 y = 1; bytes32 position = POSITION; assembly { s.slot := position } }", undefined],
      ["{ bytes32 s2 = POSITION; bytes32 position = s2; assembly { s.slot := position } }", undefined],
      ["{ bytes32 POSITION2 = POSITION2; assembly { s.slot := POSITION2 } }", undefined],
      [PAIR, `bytes32 constant POSITION = 0x${"00".repeat(32)};`],
      [PAIR, "bytes32 POSITION = bytes32(0);"],
      [PAIR, 'bytes32 constant POSITION = keccak256(abi.encode(msg.sender));'],
    ] as Array<[string, string | undefined]>) expect(asm(LIB(body, decl)).failure, body + (decl ?? "")).toBe("assembly other than the allowed storage-slot getter");
    expect(asm(LIB("{ bytes32 s = POSITION; assembly { s.slot := s } }")).failure).toBe("assembly other than the allowed storage-slot getter");
  });
});
