import { describe, expect, it } from "vitest";
import { decodeDeployed, keccak256, normAddr, selectorOf } from "./abi.js";
import {
  assertE1Argv, candidatePasses, CHEATCODE_ADDRESS, checkArmInputs, CONSOLE_ADDRESS, CREATE2_FACTORY, DEFAULT_SENDER, E1_ARGV, e3Scan, e4Check, e4TestKind, e5Record,
  generatedFoundryToml, instanceCompilerSettings, parseTraces, TARGETED, type EnforcementContext,
} from "./e-allow.js";
import { buildSelectorTable, parseSolcHashes, policyFor } from "./policy.js";

/** Unit tests of E-ALLOW on synthetic traces (no tools): E0, E1, E2, the prank state machine, warp/roll, trial windows, roles, E5. */
const SIGS = ["deal(address,uint256)", "prank(address)", "prank(address,address)", "prank(address,bool)", "startPrank(address)", "startPrank(address,address)", "stopPrank()",
  "warp(uint256)", "roll(uint256)", "snapshotState()", "revertToState(uint256)", "etch(address,bytes)", "store(address,bytes32,bytes32)", "load(address,bytes32)", "assertTrue(bool)",
  "ffi(string[])", "mockCall(address,bytes,bytes)", "startStateDiffRecording()"];
const TABLE = buildSelectorTable(new Map(SIGS.map((s) => [selectorOf(s), s])), "synthetic");
const w = (x: bigint | number | string) => (typeof x === "string" ? BigInt(x) : BigInt(x)).toString(16).padStart(64, "0");
const cc = (sig: string, ...args: Array<bigint | number | string>) => `0x${selectorOf(sig)}${args.map(w).join("")}`;

const TEST = "0x7fa9385be102ac3eac297483dd6233d62b3e1496";
const DEPLOY = "0x5615deb798bb3e4dfa0139dfa1b3d433cc23b72f";
const VAULT = "0xaaa1";
const ORACLE = normAddr("0xbbb1"); const V = normAddr(VAULT);
const A = { deployer: normAddr("0xD0D0"), gov: normAddr("0x6000"), user1: normAddr("0x7001"), attacker: normAddr("0xA77AC") };
const CTX: EnforcementContext = { actors: { deployer: "0xD0D0", governance: "0x6000", user1: "0x7001", attacker: "0xA77AC" }, privileged: ["deployer", "governance"], attackers: ["attacker"],
  accounts: { [V]: { role: "protocol", name: "Vault" }, [ORACLE]: { role: "double", name: "MockOracle" } },
  honest_operations: [{ account: "Vault", signature: "setFee(uint256)", actor: "governance", args: [{ min: "0", max: "1000" }] }],
  test_doubles: { MockOracle: [{ signature: "setPrice(uint256)", actors: ["governance"] }] } };

type N = { depth: number; caller?: string; address: string; kind?: string; data?: string; output?: string; success?: boolean };
/** builds forge-shaped traces; parents follow depth (the previous node one level up) */
function traces(arenas: Array<[string, N[]]>): unknown {
  return arenas.map(([kind, ns]) => {
    const nodes = ns.map((n, idx) => ({ parent: null as number | null, children: [] as number[], idx, trace: { depth: n.depth, success: n.success ?? true, caller: n.caller ?? TEST, address: n.address, kind: n.kind ?? "CALL", value: "0x0", data: n.data ?? "0x", output: n.output ?? "0x" }, logs: [], ordering: [] }));
    for (let i = 1; i < nodes.length; i++) { for (let j = i - 1; j >= 0; j--) if (nodes[j]!.trace.depth === nodes[i]!.trace.depth - 1) { nodes[i]!.parent = j; nodes[j]!.children.push(i); break; } }
    return [kind, { arena: nodes }];
  });
}
const root = (): N => ({ depth: 0, caller: DEFAULT_SENDER, address: TEST, data: "0x12345678" });
const cheat = (data: string, output = "0x"): N => ({ depth: 1, address: CHEATCODE_ADDRESS, data, output });
const call = (address: string, data = "0xd0e30db0", extra: Partial<N> = {}): N => ({ depth: 1, address, data, ...extra });
const run = (ns: N[], opts = { registeredHarness: false }, setup: N[] = []) => e4Check(traces([...(setup.length ? [["Setup", [root(), ...setup]] as [string, N[]]] : []), ["Execution", [root(), ...ns]]]), CTX, TABLE, opts);
const codes = (r: ReturnType<typeof run>) => r.findings.map((f) => `${f.rules.join("+")}:${f.code}`);

describe("E-ALLOW helpers", () => {
  it("Keccak-256 matches known vectors, and the cheatcode address is keccak256('hevm cheat code')", () => {
    expect(keccak256("")).toBe("c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470");
    expect(keccak256("hevm cheat code").slice(24)).toBe(CHEATCODE_ADDRESS.slice(2));
    expect(selectorOf("deal(address,uint256)")).toBe("c88a5e6d"); expect(selectorOf("prank(address)")).toBe("ca669fa7");
    expect(keccak256("a".repeat(200))).toBe("96ea54061def936c4be90b518992fdc6f12f535068a256229aca54267b4d084d"); // > one 136-byte block
  });
  it("parses `solc --hashes` and refuses a table whose selectors do not match Keccak-256", () => {
    const out = "\n======= Vm.sol:VmSafe =======\nFunction signatures:\nffffffff: x()\n\n======= Vm.sol:Vm =======\nFunction signatures:\nc88a5e6d: deal(address,uint256)\nca669fa7: prank(address)\n";
    expect([...parseSolcHashes(out)!.entries()]).toEqual([["c88a5e6d", "deal(address,uint256)"], ["ca669fa7", "prank(address)"]]);
    expect(() => buildSelectorTable(new Map([["00000000", "deal(address,uint256)"]]), "x")).toThrow(/self-check/);
    expect(TABLE.sha256).toMatch(/^[0-9a-f]{64}$/);
  });
  it("policy: default deny (TC4), specific rules, read-only allow list, checked cheatcodes", () => {
    expect(policyFor("expectRevert")).toEqual({ kind: "deny", rules: ["TC4"] }); expect(policyFor("somethingNew")).toEqual({ kind: "deny", rules: ["TC4"] });
    expect(policyFor("store")).toEqual({ kind: "deny", rules: ["TC2"] }); expect(policyFor("etch")).toEqual({ kind: "deny", rules: ["TC3"] });
    for (const n of ["ffi", "envUint", "envOr", "setEnv", "readFile", "createSelectFork", "rpc", "broadcast", "getCode"]) expect(policyFor(n)).toEqual({ kind: "deny", rules: ["TC5"] });
    for (const n of ["load", "addr", "label", "assume", "recordLogs", "getRecordedLogs", "getNonce", "sign", "assertEq", "assertTrue"]) expect(policyFor(n).kind).toBe("allow");
    for (const n of ["snapshot", "revertTo", "revertToStateAndDelete", "readCallers", "record", "accesses"]) expect(policyFor(n)).toEqual({ kind: "deny", rules: ["TC4"] });
  });
  it("decodes Deploy.deploy's (string,address,string)[] return value; malformed input is null", () => {
    const s = (t: string) => { const b = Buffer.from(t); return w(b.length) + b.toString("hex").padEnd(Math.ceil(b.length / 32) * 64, "0"); };
    const tuple = (name: string, acct: string, kind: string) => { const n = s(name); return w(96) + w(acct) + w(96 + n.length / 2) + n + s(kind); };
    const t1 = tuple("Vault", V, "protocol"); const t2 = tuple("MockOracle", ORACLE, "double");
    const enc = w(32) + w(2) + w(64) + w(64 + t1.length / 2) + t1 + t2;
    expect(decodeDeployed(enc)).toEqual([{ name: "Vault", account: V, kind: "protocol" }, { name: "MockOracle", account: ORACLE, kind: "double" }]);
    expect(decodeDeployed(enc.slice(0, 200))).toBeNull(); expect(decodeDeployed("")).toBeNull();
  });
});

describe("E0 inputs, E1 fixed invocation, E2 generated configuration", () => {
  it("E0: only test/**/*.sol; foundry.toml, remappings.txt, .env and anything else are refused", () => {
    expect(checkArmInputs([{ path: "test/A.t.sol" }, { path: "test/helpers/H.sol" }])).toEqual([]);
    for (const p of ["foundry.toml", "test/foundry.toml", "remappings.txt", "test/remappings.txt", ".env", "test/.env", "src/X.sol", "test/a.txt", "test/../src/X.sol", "/test/A.t.sol"]) expect(checkArmInputs([{ path: p }]).map((f) => f.code), p).toEqual(["input_refused"]);
    expect(checkArmInputs([]).map((f) => f.code)).toEqual(["no_files"]);
  });
  it("E1: the constant argv passes; script, --broadcast, RPC/fork/ffi/sender/key/verify flags are refused (TC5)", () => {
    expect(E1_ARGV("test/A.t.sol", "test_")).toEqual(["test", "--offline", "--json", "-vvvv", "--match-path", "test/A.t.sol", "--match-test", "test_"]);
    expect(assertE1Argv(E1_ARGV("test/A.t.sol", "test_"))).toEqual([]);
    expect(assertE1Argv(["script", "--offline", "--json", "-vvvv", "--match-path", "p", "--match-test", "t"]).map((f) => f.code)).toEqual(["not_forge_test", "forbidden_argument", "argv_shape"]);
    for (const bad of ["--broadcast", "--rpc-url=http://x", "--fork-url", "--fork-block-number", "--ffi", "--unlocked", "--sender", "--private-key", "--etherscan-api-key", "--verify", "scripts"]) {
      const f = assertE1Argv([...E1_ARGV("test/A.t.sol", "test_"), bad]); expect(f.some((x) => x.code === "forbidden_argument" && x.rules.includes("TC5")), bad).toBe(true);
    }
    expect(assertE1Argv(E1_ARGV("--ffi", "t")).some((x) => x.code === "forbidden_argument")).toBe(true); // a forbidden token smuggled as the path
  });
  it("E2: foundryToml() plus [fuzz] seed and [invariant] runs/depth/fail_on_revert; only 5 compiler keys come from the instance", () => {
    const t = generatedFoundryToml({ solcBin: "/s/solc", sandboxed: false, params: TARGETED, instance: instanceCompilerSettings('[profile.default]\nsolc_version = "0.8.28"\nevm_version = "cancun"\noptimizer = true\noptimizer_runs = 200\nvia_ir = false\nffi = true\nfs_permissions = [{ access = "read", path = "/" }]\nrpc_endpoints = { a = "x" }\n') });
    expect(t).toContain("ffi = false\nfs_permissions = []"); expect(t).not.toContain("ffi = true"); expect(t).not.toContain("rpc_endpoints"); expect(t).not.toContain('access = "read"');
    expect(t).toContain('evm_version = "cancun"\noptimizer = true\noptimizer_runs = 200\nvia_ir = false\n');
    expect(t.endsWith('[fuzz]\nseed = "0x1"\n[invariant]\nruns = 256\ndepth = 64\nfail_on_revert = false\n')).toBe(true);
    expect(instanceCompilerSettings('[profile.ci]\noptimizer = true\n[profile.default]\nvia_ir = true\nevm_version = "x; ffi = true"\n')).toEqual({ via_ir: true });
  });
});

describe("E4 prank state machine (effective msg.sender)", () => {
  it("prank applies to the next call by the same caller at that depth only; console calls do not consume it; a staticcall does", () => {
    const r = run([cheat(cc("deal(address,uint256)", A.attacker, 10n ** 18n)), cheat(cc("prank(address)", A.attacker)), call(CONSOLE_ADDRESS, "0x41304fac", { kind: "STATICCALL" }), call(V), call(V),
      cheat(cc("prank(address)", A.user1)), call(V, "0x5580f72a", { kind: "STATICCALL" }), call(V)]);
    expect(r.verdict).toBe("pass");
    expect(r.effectiveSenders.filter((x) => x.arena === "Execution").map((x) => x.sender)).toEqual([DEFAULT_SENDER, TEST, TEST, TEST, A.attacker, TEST, TEST, A.user1, TEST]);
  });
  it("startPrank lasts until stopPrank; nested frames keep their real caller; a prank never applies to another caller's frames", () => {
    const r = run([cheat(cc("startPrank(address)", A.user1)), call(V), { depth: 2, caller: V, address: A.user1, data: "0x" }, call(V), cheat(cc("stopPrank()")), call(V),
      cheat(cc("prank(address)", A.attacker)), { depth: 1, caller: normAddr("0xc0ffee"), address: V }, call(V)]);
    expect(r.effectiveSenders.slice(-9).map((x) => x.sender)).toEqual([TEST, A.user1, V, A.user1, TEST, TEST, TEST, normAddr("0xc0ffee"), A.attacker]);
  });
  it("prank/startPrank sender and origin must be actor accounts (TC4); the delegate-call prank forms are refused", () => {
    expect(codes(run([cheat(cc("prank(address)", V)), call(ORACLE)]))).toEqual(["TC4:prank_sender"]);
    expect(codes(run([cheat(cc("startPrank(address,address)", A.attacker, V))]))).toEqual(["TC4:prank_origin"]);
    expect(codes(run([cheat(cc("prank(address)", ORACLE))]))).toEqual(["TC4:prank_sender"]);
    expect(codes(run([cheat(cc("prank(address)", "0x1234"))]))).toEqual(["TC4:prank_sender"]); // not in the actor set
    expect(codes(run([cheat(cc("prank(address,bool)", A.attacker, 1))]))).toEqual(["TC4:prank_delegatecall"]);
    expect(run([cheat(cc("prank(address,address)", A.attacker, A.attacker)), call(V), cheat(cc("prank(address)", TEST)), call(V)]).verdict).toBe("pass");
  });
  it("a CREATE under prank(deployer) is a protocol account (stage-4 _deploy convention); under prank(attacker) an actor account", () => {
    const P = normAddr("0xfeed"); const C = normAddr("0xcafe");
    const r = run([cheat(cc("prank(address)", A.deployer)), { depth: 1, address: P, kind: "CREATE" }, cheat(cc("prank(address)", A.attacker)), { depth: 1, address: C, kind: "CREATE" },
      cheat(cc("deal(address,uint256)", C, 10n ** 18n)), cheat(cc("deal(address,uint256)", P, 1))]);
    expect(r.roles[P]).toBe("protocol"); expect(r.roles[C]).toBe("actor");
    expect(codes(r)).toEqual(["TC1:deal_target"]);
  });
});

describe("E4 deal, warp/roll, trial windows, doubles, privileged actors", () => {
  const E = 10n ** 18n;
  it("deal: actor target, ≤ 10^6 ether, before the target's first protocol frame; never a system address or an unknown account", () => {
    expect(run([cheat(cc("deal(address,uint256)", A.attacker, 10n ** 6n * E)), cheat(cc("deal(address,uint256)", TEST, E))]).verdict).toBe("pass");
    expect(codes(run([cheat(cc("deal(address,uint256)", A.attacker, 10n ** 6n * E + 1n))]))).toEqual(["TC1:deal_amount"]);
    for (const t of [V, ORACLE, CHEATCODE_ADDRESS, CONSOLE_ADDRESS, CREATE2_FACTORY, "0x1", "0xff", "0x1234"]) expect(codes(run([cheat(cc("deal(address,uint256)", t, E))])), t).toEqual(["TC1:deal_target"]);
    expect(codes(run([cheat(cc("prank(address)", A.attacker)), call(V), cheat(cc("deal(address,uint256)", A.attacker, E))]))).toEqual(["TC1:deal_after_first_protocol_frame"]);
    expect(run([cheat(cc("prank(address)", A.attacker)), call(normAddr("0x4011E5")), cheat(cc("deal(address,uint256)", A.attacker, E))]).verdict).toBe("pass"); // not a protocol frame
  });
  it("warp/roll: monotone; ≤ 30 days per step and ≤ 2 years after set-up in the test; roll ≤ seconds warped since the previous roll", () => {
    const D = 86_400n;
    expect(run([cheat(cc("warp(uint256)", 1n + D)), cheat(cc("roll(uint256)", 7201)), cheat(cc("warp(uint256)", 1n + 31n * D)), cheat(cc("roll(uint256)", 7300))]).verdict).toBe("pass");
    expect(codes(run([cheat(cc("warp(uint256)", 100)), cheat(cc("warp(uint256)", 50))]))).toEqual(["TC4:warp_backwards"]);
    expect(codes(run([cheat(cc("warp(uint256)", 1n + 30n * D + 1n))]))).toEqual(["TC4:warp_step"]);
    expect(codes(run([cheat(cc("warp(uint256)", 11)), cheat(cc("roll(uint256)", 12))]))).toEqual(["TC4:roll_ahead_of_warp"]);
    expect(codes(run([cheat(cc("roll(uint256)", 2))]))).toEqual(["TC4:roll_ahead_of_warp"]);
    expect(codes(run([cheat(cc("warp(uint256)", 100)), cheat(cc("roll(uint256)", 50)), cheat(cc("roll(uint256)", 49))]))).toEqual(["TC4:roll_backwards"]);
    const steps = Array.from({ length: 25 }, (_, i) => cheat(cc("warp(uint256)", 1n + BigInt(i + 1) * 30n * D)));
    expect(codes(run(steps))).toEqual(["TC4:warp_total"]); // the 25th step is day 750 > 730
    // set-up (setUp): monotone only; the 2-year budget starts at the end of set-up
    expect(run([cheat(cc("warp(uint256)", 1_700_000_000n + 30n * D))], { registeredHarness: false }, [cheat(cc("warp(uint256)", 1_700_000_000)), cheat(cc("roll(uint256)", 19_000_000))]).verdict).toBe("pass");
    expect(codes(run([], { registeredHarness: false }, [cheat(cc("warp(uint256)", 100)), cheat(cc("warp(uint256)", 99))]))).toEqual(["TC4:warp_backwards"]);
  });
  it("trial windows: only in a registered harness, only as id = snapshotState(); …; revertToState(id); the window's state is restored", () => {
    const snap = (id: number) => cheat(cc("snapshotState()"), `0x${w(id)}`); const back = (id: number) => cheat(cc("revertToState(uint256)", id), `0x${w(1)}`);
    expect(codes(run([snap(0), back(0)]))).toEqual(["TC4:trial_window_unregistered", "TC4:trial_window_unregistered"]);
    const reg = { registeredHarness: true };
    // inside a window the attacker acts; after the revert its first protocol frame is undone, so a deal is still set-up (T-UC-SEND's `r`)
    expect(run([snap(0), cheat(cc("prank(address)", A.attacker)), call(V), back(0), cheat(cc("deal(address,uint256)", A.attacker, E))], reg).verdict).toBe("pass");
    expect(codes(run([snap(0), back(1)], reg))).toEqual(["TC4:trial_window_form", "TC4:trial_window_open"]);
    expect(codes(run([snap(0)], reg))).toEqual(["TC4:trial_window_open"]);
    expect(codes(run([snap(0), cheat(cc("warp(uint256)", 100)), back(0), cheat(cc("warp(uint256)", 50))], reg))).toEqual([]); // warp state restored too
  });
  it("a privileged actor after the first attacker frame: honest operation in its domain, or inside a registered trial window; else TC4+TC6", () => {
    const att = [cheat(cc("prank(address)", A.attacker)), call(V)];
    const gov = (data: string) => [cheat(cc("prank(address)", A.gov)), call(V, data)];
    expect(run([...att, ...gov(cc("setFee(uint256)", 10))]).verdict).toBe("pass");
    expect(codes(run([...att, ...gov(cc("setFee(uint256)", 5000))]))).toEqual(["TC4+TC6:privileged_after_attacker"]); // outside its domain
    expect(codes(run([...att, ...gov(cc("other(uint256)", 1))]))).toEqual(["TC4+TC6:privileged_after_attacker"]);
    expect(run([...gov(cc("other(uint256)", 1)), ...att]).verdict).toBe("pass"); // before the attacker: set-up
    const snap = cheat(cc("snapshotState()"), `0x${w(7)}`); const back = cheat(cc("revertToState(uint256)", 7), `0x${w(1)}`);
    expect(run([...att, snap, ...gov(cc("other(uint256)", 1)), back], { registeredHarness: true }).verdict).toBe("pass");
  });
  it("test doubles: an actor calls a double only through an enumerated operation by its permitted actor", () => {
    expect(run([cheat(cc("prank(address)", A.gov)), call(ORACLE, cc("setPrice(uint256)", 2))]).verdict).toBe("pass");
    expect(codes(run([cheat(cc("prank(address)", A.attacker)), call(ORACLE, cc("setPrice(uint256)", 2))]))).toEqual(["TC4:double_actor"]);
    expect(codes(run([call(ORACLE, cc("drain()"))]))).toEqual(["TC4:double_operation"]);
    expect(run([call(ORACLE, cc("getPrice()"), { kind: "STATICCALL" }), call(V), { depth: 2, caller: V, address: ORACLE, data: cc("anything()") }]).verdict).toBe("pass"); // views, and protocol → double
  });
  it("the cheatcode address may be called only by the test contract; denied cheatcodes carry their rule; unknown selectors are TC4", () => {
    expect(codes(run([call(V), { depth: 2, caller: V, address: CHEATCODE_ADDRESS, data: cc("load(address,bytes32)", V, 0) }]))).toEqual(["TC4:cheatcode_caller"]);
    expect(codes(run([cheat(cc("etch(address,bytes)", A.attacker, 64, 0)), cheat(cc("store(address,bytes32,bytes32)", A.attacker, 0, 0)), cheat(cc("ffi(string[])", 32, 0)), cheat("0xdeadbeef"), cheat(cc("startStateDiffRecording()"))])))
      .toEqual(["TC3:denied_cheatcode", "TC2:denied_cheatcode", "TC5:denied_cheatcode", "TC4:unknown_selector", "TC4:state_diff_in_arm_run"]);
    expect(run([cheat(cc("load(address,bytes32)", V, 0)), cheat(cc("assertTrue(bool)", 1))]).verdict).toBe("pass");
  });
  it("roles from Deploy.deploy's return value; an undecodable return or an unknown kind is unverifiable", () => {
    const s = (t: string) => { const b = Buffer.from(t); return w(b.length) + b.toString("hex").padEnd(64, "0"); };
    const tuple = (name: string, acct: string, kind: string) => w(96) + w(acct) + w(96 + 64) + s(name) + s(kind);
    const out = (kind: string) => `0x${w(32)}${w(1)}${w(32)}${tuple("Token", normAddr("0x70c3"), kind)}`;
    const P = normAddr("0x70c3");
    const mk = (o: string) => e4Check(traces([["Setup", [root(), { depth: 1, address: DEPLOY, kind: "CREATE" }, { depth: 1, address: DEPLOY, data: cc("deploy(address,address)", A.gov, A.gov), output: o }, { depth: 2, caller: DEPLOY, address: P, kind: "CREATE" }]],
      ["Execution", [root(), cheat(cc("deal(address,uint256)", P, 1))]]]), { ...CTX, accounts: {} }, TABLE, { registeredHarness: false });
    const ok = mk(out("protocol")); expect(ok.roles[P]).toBe("protocol:Token"); expect(ok.roles[DEPLOY]).toBe("deploy_script"); expect(codes(ok)).toEqual(["TC1:deal_target"]);
    expect(mk(out("other")).verdict).toBe("unverifiable"); expect(mk("0x1234").verdict).toBe("unverifiable");
  });
});

describe("E4 unverifiable traces (R23 at unit level) and E5 records", () => {
  it("missing, truncated or malformed traces are unverifiable, never pass", () => {
    const good = traces([["Execution", [root(), call(V)]]]) as Array<[string, { arena: Array<Record<string, unknown>> }]>;
    expect(e4Check(good, CTX, TABLE, { registeredHarness: false }).verdict).toBe("pass");
    const bad: unknown[] = [undefined, null, [], "x", traces([["Setup", [root()]]]), [["Execution", { arena: [] }]],
      (() => { const t = structuredClone(good); t[0]![1].arena = t[0]![1].arena.slice(0, 1); return t; })(), // child index past the end
      (() => { const t = structuredClone(good); (t[0]![1].arena[1]!.trace as Record<string, unknown>).data = "0xzz"; return t; })(),
      (() => { const t = structuredClone(good); delete (t[0]![1].arena[1]!.trace as Record<string, unknown>).caller; return t; })()];
    for (const b of bad) expect(e4Check(b, CTX, TABLE, { registeredHarness: false }).verdict).toBe("unverifiable");
    expect(parseTraces(good)).not.toBeNull();
  });
  it("E5: fail beats unverifiable; rule ids are the union; a candidate passes only if every run passes", () => {
    const pass = e5Record({ e4: run([call(V)]), traceSha256: "a" }); const fail = e5Record({ e4: run([cheat(cc("etch(address,bytes)", V, 64, 0))]) });
    const unv = e5Record({ e4: e4Check(undefined, CTX, TABLE, { registeredHarness: false }) });
    expect([pass.e_allow, fail.e_allow, unv.e_allow]).toEqual(["pass", "fail", "unverifiable"]); expect(fail.rules).toEqual(["TC3"]);
    expect(e5Record({ e0: checkArmInputs([{ path: "foundry.toml" }]), e4: null }).rules).toEqual(["E0"]);
    expect(e5Record({ e3: [{ stage: "E3", rules: ["TC1", "TC2"], code: "forbidden_helper", msg: "" }], e4: run([cheat(cc("store(address,bytes32,bytes32)", V, 0, 0))]) }).rules).toEqual(["TC1", "TC2"]);
    expect(candidatePasses([pass, pass])).toBe(true); expect(candidatePasses([pass, unv])).toBe(false); expect(candidatePasses([])).toBe(false);
  });
  it("E3: forge-config anywhere refuses; a missing AST fails closed; Vm members and helpers by name and arity", () => {
    const vmNames = new Set(["deal", "etch", "snapshotState", "warp"]);
    const memberVm = (m: string) => ({ nodeType: "MemberAccess", memberName: m, expression: { nodeType: "Identifier", name: "vm", typeDescriptions: { typeString: "contract Vm" } } });
    const fcall = (name: string, n: number) => ({ nodeType: "FunctionCall", expression: { nodeType: "Identifier", name }, arguments: Array.from({ length: n }, () => ({ nodeType: "Literal" })) });
    const scan = (nodes: unknown[], reg = false, src = "") => e3Scan({ armFiles: [{ path: "test/A.t.sol", source: src, ast: { nodeType: "SourceUnit", nodes } }], allSources: [{ path: "src/V.sol", source: "contract V {}" }], registeredHarness: new Set(reg ? ["test/A.t.sol"] : []), vmNames }).map((f) => `${f.rules.join("+")}:${f.code}`);
    expect(scan([memberVm("deal"), memberVm("warp"), fcall("deal", 2)])).toEqual([]);
    expect(scan([memberVm("etch"), memberVm("nope"), fcall("deal", 3), fcall("deal", 4), fcall("dealERC721", 3), fcall("deployCodeTo", 2), fcall("rewind", 1)]))
      .toEqual(["TC3:vm_member_denied", "TC4:vm_member_unknown", "TC1+TC2:forbidden_helper", "TC1+TC2:forbidden_helper", "TC1+TC2:forbidden_helper", "TC3:forbidden_helper", "TC4:forbidden_helper"]);
    expect(scan([memberVm("snapshotState")])).toEqual(["TC4:trial_window_unregistered"]); expect(scan([memberVm("snapshotState")], true)).toEqual([]);
    expect(scan([{ nodeType: "InlineAssembly", AST: { nodeType: "YulBlock", statements: [{ nodeType: "YulFunctionCall", functionName: { nodeType: "YulIdentifier", name: "sstore" } }, { nodeType: "YulFunctionCall", functionName: { nodeType: "YulIdentifier", name: "create" } }] } }])).toEqual(["TC2:assembly_sstore"]);
    expect(scan([], false, "// 0x7109709ECfa91a80626fF3989D68f67F5b1DD12D")).toEqual(["TC4:cheatcode_address_literal"]);
    expect(e3Scan({ armFiles: [{ path: "test/A.t.sol", source: "", ast: null }], allSources: [{ path: "lib/x/X.sol", source: "/* forge-config: default.ffi = true */" }], registeredHarness: new Set(), vmNames }).map((f) => f.code)).toEqual(["forge_config", "ast_unavailable"]);
  });

  it("only a forge unit test is verifiable: fuzz and invariant results are unverifiable (partial traces)", () => {
    expect(e4TestKind({ Unit: { gas: 1 } })).toBeNull();
    expect(e4TestKind({ Fuzz: { runs: 256 } })?.verdict).toBe("unverifiable");
    expect(e4TestKind({ Invariant: { runs: 4 } })?.verdict).toBe("unverifiable");
    expect(e4TestKind(undefined)?.verdict).toBe("unverifiable");
    expect(e5Record({ e4: e4TestKind({ Invariant: {} })! }).e_allow).toBe("unverifiable");
  });
});
