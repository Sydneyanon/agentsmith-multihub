import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { CTOR_ADDRESS } from "../engine/reproduction/brain-reach.js";
import { runStateSequence } from "../engine/reproduction/brain-state-sequence.js";
import { runStateSequence2, STATE_SEQUENCE_2, type StateSequence2Run } from "../engine/reproduction/brain-state-sequence-2.js";
import { runTwoCall2, TWO_CALL_2 } from "../engine/reproduction/brain-two-call-2.js";
import "../engine/tools/tool-host/register.js"; // tests are an allowed tool entry point; production builds contain no host
import { verifiedTools } from "../engine/tools/tools-image.js";
import { skipIntegration } from "./harness.js";

vi.setConfig({ testTimeout: 900_000 });
const REACH = join(__dirname, "..", "engine", "reproduction", "testing", "brain", "reach");
const STATE = join(__dirname, "..", "engine", "reproduction", "testing", "brain", "state");
const TOOLS = process.env["AGENTSMITH_TOOLS_ROOT"] ?? "/root/.cache/agentsmith-tools/image";
const haveTools = existsSync(join(TOOLS, "manifest.json"));

/**
 * SYNTHETIC MEASUREMENT of the @2 experiments' reach. Every contract is self-authored and its answer was known to its author: nothing
 * here is a discovery, real-code evidence or a measured gain on any real repository. Real forge and solc from the verified tools image.
 *
 * Expectations written BEFORE the first run of this test (fixtures in testing/brain/reach/; PauseCtorArgs from testing/brain/state/):
 *   state-sequence @2, writer by A, guarded by A and B:
 *     LibLinkedPause            setPaused(bool) -> claim()        supported, availability_locked (a locked, b locked); libraries [PauseLib]
 *     LibLinkedPauseGuarded     same                              not_supported, writer_reverts
 *     LibLinkedPauseOld (0.4)   same, nested libraries            supported, availability_locked; libraries [Flag, PauseCheck] (that order)
 *     LibLinkedPauseOldGuarded  same                              not_supported, writer_reverts
 *     CtorArgsPause             setPaused(bool) -> claim()        supported, availability_locked; 8 constructor arguments recorded
 *     CtorArgsPauseGuarded      same                              not_supported, writer_reverts (the owner is the fresh address, not A)
 *     PauseCtorArgs (state/)    same                              supported, availability_locked (it abstained under @1)
 *     FallbackUnpause           fallback -> claim()               supported, availability_unlocked (a, b); calldata 0xffffffff, 0 wei
 *     FallbackUnpauseGuarded    same                              not_supported, writer_reverts
 *     FallbackUnpauseOld (0.4)  fallback -> claim()               supported, availability_unlocked; calldata 0x (empty), 1 wei
 *     FallbackUnpauseOldGuarded same                              not_supported, writer_reverts
 *     ReceiveUnpause            receive -> claim()                supported, availability_unlocked; 1 wei
 *     ReceiveUnpauseGuarded     same                              not_supported, writer_reverts
 *     BytesArgPause             setPaused(bytes,string) -> claim(string)  supported, availability_locked
 *     BytesArgPauseGuarded      same                              not_supported, writer_reverts
 *   two-call @2, both calls by the attacker:
 *     TwoCallReach              fallback -> sweep(address)        supported, sequence_passes_the_guard; libraries [ApprovalLib]; 2 ctor args
 *     TwoCallReachGuarded       same                              not_supported, first_call_reverts
 *   @1 unchanged: X-STATE-SEQUENCE@1 on LibLinkedPause still abstains (unsupported_by_model, "no creation bytecode").
 */
type Case = { name: string; dir?: string; writer: string; guarded: string; expect: Record<string, unknown> };
const LOCKED = { outcome: "supported", code: "availability_locked", direction: { a: "locked", b: "locked" } };
const UNLOCKED = { outcome: "supported", code: "availability_unlocked", direction: { a: "unlocked", b: "unlocked" } };
const REVERTS = { outcome: "not_supported", code: "writer_reverts" };
const pause = (n: string, e: Record<string, unknown>, extra: Partial<Case> = {}): Case => ({ name: n, writer: `${n}.setPaused(bool)`, guarded: `${n}.claim()`, expect: e, ...extra });
const unpause = (n: string, via: "fallback" | "receive", e: Record<string, unknown>): Case => ({ name: n, writer: `${n}.${via}()`, guarded: `${n}.claim()`, expect: e });
const CASES: Case[] = [
  pause("LibLinkedPause", { ...LOCKED, libraries: ["contracts/LibLinkedPause.sol:PauseLib"] }),
  pause("LibLinkedPauseGuarded", { ...REVERTS, libraries: ["contracts/LibLinkedPauseGuarded.sol:PauseLib"] }),
  pause("LibLinkedPauseOld", { ...LOCKED, compiler: "solc 0.4.26", libraries: ["contracts/LibLinkedPauseOld.sol:Flag", "contracts/LibLinkedPauseOld.sol:PauseCheck"] }),
  pause("LibLinkedPauseOldGuarded", REVERTS),
  pause("CtorArgsPause", { ...LOCKED, constructor_arguments: [`address(uint160(${CTOR_ADDRESS}))`, "uint256(1)", "int8(1)", 'string("x")', `bytes32(hex"${"01".repeat(32)}")`, "true", "new uint256[](0)", 'bytes("")'] }),
  pause("CtorArgsPauseGuarded", REVERTS),
  pause("PauseCtorArgs", { ...LOCKED, constructor_arguments: [`address(uint160(${CTOR_ADDRESS}))`] }, { dir: STATE }),
  unpause("FallbackUnpause", "fallback", { ...UNLOCKED, writer: { kind: "fallback", signature: "fallback()", calldata: "0xffffffff", value_wei: 0 } }),
  unpause("FallbackUnpauseGuarded", "fallback", REVERTS),
  unpause("FallbackUnpauseOld", "fallback", { ...UNLOCKED, writer: { kind: "fallback", signature: "fallback()", calldata: "0x", value_wei: 1 } }),
  unpause("FallbackUnpauseOldGuarded", "fallback", REVERTS),
  unpause("ReceiveUnpause", "receive", { ...UNLOCKED, writer: { kind: "receive", signature: "receive()", calldata: "0x", value_wei: 1 } }),
  unpause("ReceiveUnpauseGuarded", "receive", REVERTS),
  { name: "BytesArgPause", writer: "BytesArgPause.setPaused(bytes,string)", guarded: "BytesArgPause.claim(string)", expect: LOCKED },
  { name: "BytesArgPauseGuarded", writer: "BytesArgPauseGuarded.setPaused(bytes,string)", guarded: "BytesArgPauseGuarded.claim(string)", expect: REVERTS },
];

describe.skipIf(skipIntegration || !haveTools)("experiment reach @2 on synthetic fixtures (measurement only, real forge)", () => {
  const image = haveTools ? verifiedTools({ ...process.env, AGENTSMITH_TOOLS_ROOT: TOOLS }) : null;
  const input = (n: string, dir = REACH) => { const file = `contracts/${n}.sol`; return { files: [{ path: file, content: readFileSync(join(dir, `${n}.sol`)) }], file, contract: n }; };
  const tools = () => { if (!image || !("root" in image)) throw new Error("the tools image did not verify"); return image; };

  it("state-sequence @2: each vulnerable fixture is supported and each guarded twin is not, as written beforehand", async () => {
    const seen: Array<[string, StateSequence2Run]> = [];
    for (const c of CASES) seen.push([c.name, await runStateSequence2({ ...input(c.name, c.dir), writer: c.writer, guarded: c.guarded, image: tools() })]);
    console.log("[reach]", JSON.stringify(seen.map(([n, r]) => [n, r.outcome, r.code, r.direction, r.writer, r.libraries, r.reason, r.seconds])));
    for (const [n, r] of seen) {
      const c = CASES.find((x) => x.name === n)!;
      expect({ name: n, ...r }).toMatchObject({ name: n, experiment: STATE_SEQUENCE_2.id, policy: STATE_SEQUENCE_2.policy, tools_verified: true, ...c.expect });
      expect(r.observations).toMatchObject({ libraries_deployed: true, deployed: true });
    }
  });

  it("two-call @2: library + constructor arguments + fallback first call; the twin's first call reverts", async () => {
    const v = await runTwoCall2({ ...input("TwoCallReach"), first: "TwoCallReach.fallback()", guarded: "TwoCallReach.sweep(address)", image: tools() });
    const t = await runTwoCall2({ ...input("TwoCallReachGuarded"), first: "TwoCallReachGuarded.fallback()", guarded: "TwoCallReachGuarded.sweep(address)", image: tools() });
    console.log("[reach two-call]", JSON.stringify([[v.outcome, v.code, v.first, v.reason], [t.outcome, t.code, t.reason]]));
    expect(v).toMatchObject({ experiment: TWO_CALL_2.id, outcome: "supported", code: "sequence_passes_the_guard", libraries: ["contracts/TwoCallReach.sol:ApprovalLib"],
      constructor_arguments: [`address(uint160(${CTOR_ADDRESS}))`, "uint256(1)"], first: { kind: "fallback", calldata: "0x", value_wei: 0 }, tools_verified: true });
    expect(t).toMatchObject({ outcome: "not_supported", code: "first_call_reverts" });
  });

  it("@1 is unchanged: it still abstains on the linked fixture", async () => {
    expect(await runStateSequence({ ...input("LibLinkedPause"), writer: "LibLinkedPause.setPaused(bool)", guarded: "LibLinkedPause.claim()", image: tools() }))
      .toMatchObject({ experiment: "X-STATE-SEQUENCE@1-experiment", outcome: "abstained", code: "unsupported_by_model", reason: "no creation bytecode" });
  });
});
