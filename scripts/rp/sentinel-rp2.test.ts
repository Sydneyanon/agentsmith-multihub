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

describe("RP-2 Sentinel: RP-1 is reused unchanged", () => {
  it("sentinel-rp1.ts is the reviewed candidate, byte for byte", () => {
    expect(createHash("sha256").update(readFileSync(new URL("./sentinel-rp1.ts", import.meta.url))).digest("hex")).toBe("741ea5ce66a6c657ee074d00bf1d3fafeba67fe677ff764a6c854a2f74834f5a");
  });
  it("an attempt without the new forms gets RP-1's verdict and checks", () => {
    const files = [{ path: "test/T.t.sol", text: testFile("") }, { path: "stubs/FakeOracle.sol", text: STUB }];
    const r1 = staticChecks({ files, target: TARGET, readme: "test_drain: impact", proof: { proof_test: "test_drain", impact: "drains the vault" } });
    const r2 = run(files);
    expect(r2.failure).toBe(r1.failure); expect(r2.failure).toBeNull();
    expect(r2.checks.slice(2)).toEqual(r1.checks); expect(r2.review.stubs).toEqual(r1.review.stubs);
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
      const r = asm(LIB(GOOD_GETTER, decl));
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
    for (const s of [`${ETCH} bytes memory c = address(v).code;`, `${ETCH} assertGt(address(v).code.length, 0);`, `bytes memory c = type(FakeOracle).runtimeCode; vm.etch(${ORACLE}, c);`, `bytes memory c = type(FakeOracle).creationCode;`, `${ETCH} vm.etch(${ORACLE}, hex"00");`]) {
      const r = withStub(testFile(s)); expect(r.failure, s).not.toBeNull();
    }
    expect(withStub(testFile(ETCH, "v.withdraw(); assertEq(address(v).code.length, 0);")).failure).toBe("forbidden cheatcode or form");
    expect(withStub(testFile(`vm.etch(${ORACLE}, type(FakeOracle).runtimeCode);`)).failure).toMatch(/vm\.etch/);
    expect(withStub(testFile(`vm.etch(${ORACLE}, address(new FakeOracle()).code.length > 0 ? hex"00" : hex"01");`)).failure).toMatch(/vm\.etch/);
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
