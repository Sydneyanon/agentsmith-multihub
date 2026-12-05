import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { profileSha256 } from "../../apps/api/src/research-compile-profiles.js";
import { buildTwins, type Exec, pickSolc, type RawRun, viaIrProfile } from "./rp2-build.js";
import { decide } from "./sentinel-rp1.js";

const sha = (p: string) => createHash("sha256").update(readFileSync(new URL(p, import.meta.url))).digest("hex");
const PINNED = ["0.6.12", "0.7.6", "0.8.9", "0.8.10", "0.8.20", "0.8.26"];
const STD = "Compiler run failed:\nError: Stack too deep. Try compiling with `--via-ir` (cli) or the equivalent `viaIR: true` (standard JSON) while enabling the optimizer.";
const pass = (names = ["test_drain"]): RawRun => ({ ok: true, results: names.map((n) => ({ test: `test/T.t.sol:T::${n}()`, passed: true, reason: null })) });
const failAt = (reason: string): RawRun => ({ ok: true, results: [{ test: "test/T.t.sol:T::test_drain()", passed: false, reason }] });
const compileFail = (detail: string): RawRun => ({ ok: false, failure: { code: "compile_failed", detail } });

/** a scripted mock runForgeTest: answers by (twin, profile or default); records every call in order */
function mock(answer: (twin: "vulnerable" | "fixed", via: boolean) => RawRun) {
  const calls: Array<{ twin: string; profile: string | null }> = [];
  const exec: Exec = async (twin, compile) => { calls.push({ twin, profile: compile ? profileSha256(compile.profile) : null }); return answer(twin, !!compile); };
  return { exec, calls };
}
const ctx = { targetSource: "pragma solidity ^0.8.0;\ncontract Vault {}", fixedSource: "pragma solidity ^0.8.0;\ncontract Vault { uint x; }", attemptSources: ["pragma solidity >=0.8.10;\ncontract T {}"], pinned: PINNED };

describe("RP-2 change 1: build-profile wrapper", () => {
  it("frozen evaluator and profiles are untouched", () => {
    expect(sha("../../apps/api/src/engine/tools/foundry.ts")).toBe("86b9bab55ca262789b8ae1931b608e2eba6092de7063bd5a8d5a1a5042264b35");
    expect(sha("../../apps/api/src/research-compile-profiles.ts")).toBe("118f82365326a4cb512c44b18c4e977860ba01f2e2a90a25534afac1bbd9ed8b");
  });
  it("(i) picks the highest pinned solc that the target, every attempt file and forge-std allow (numeric order, not string order)", () => {
    expect(pickSolc("pragma solidity ^0.8.0;", "", ["pragma solidity >=0.8.0 <0.8.21;"], PINNED)).toMatchObject({ ok: true, version: "0.8.20" });
    expect(pickSolc("pragma solidity ^0.8.0;", "", ["pragma solidity >=0.8.0;", "pragma solidity <=0.8.10;"], PINNED)).toMatchObject({ ok: true, version: "0.8.10" });
    expect(pickSolc("pragma solidity >=0.6.0;", "", [], PINNED)).toMatchObject({ ok: true, version: "0.8.26" });
    // forge-std's >=0.6.2 <0.9.0 binds
    expect(pickSolc("pragma solidity >=0.5.0;", "", [], ["0.5.17", "0.9.1"])).toMatchObject({ ok: false });
    expect(pickSolc("pragma solidity ^0.4.24;", "", [], PINNED)).toMatchObject({ ok: false });
    expect(pickSolc("pragma solidity ^0.8.0;", "", ["pragma solidity ^0.7.0;"], PINNED)).toMatchObject({ ok: false });
    expect(pickSolc("pragma solidity ^0.8.0; // pragma solidity 0.8.9;", "", [], PINNED)).toMatchObject({ ok: true, version: "0.8.26" });
  });
  it("(i) review (c): the fixed twin's pragma bounds the version too; no common version stays on the default path", () => {
    expect(pickSolc("pragma solidity ^0.8.0;", "pragma solidity <=0.8.10;", [], PINNED)).toMatchObject({ ok: true, version: "0.8.10" });
    expect(pickSolc("pragma solidity ^0.8.0;", "pragma solidity ^0.8.0;", [], PINNED)).toMatchObject({ ok: true, version: "0.8.26" });
    expect(pickSolc("pragma solidity ^0.8.0;", "pragma solidity ^0.7.0;", [], PINNED)).toMatchObject({ ok: false });
  });
  it("(i)+(ii) review (c): the profile's solc builds both twins; the fixed pragma never triggers or blocks the decision itself", async () => {
    const m = mock((twin, via) => (twin === "vulnerable" && !via ? compileFail(STD) : pass()));
    const r = await buildTwins(m.exec, { ...ctx, fixedSource: "pragma solidity >=0.8.0 <0.8.21;" });
    expect(r.build).toMatchObject({ mode: "via_ir", solc_pick: { ok: true, version: "0.8.20" } });
    expect(m.calls.slice(1).every((c) => c.profile === profileSha256(viaIrProfile("0.8.20")))).toBe(true);
    // no version both twins allow: stack too deep, but the default path on all four runs, and the record says why
    const n = mock((twin, via) => (twin === "vulnerable" && !via ? compileFail(STD) : pass()));
    const rn = await buildTwins(n.exec, { ...ctx, fixedSource: "pragma solidity ^0.7.0;" });
    expect(rn.build).toMatchObject({ mode: "default", solc_pick: { ok: false } }); expect(rn.build.reason).toMatch(/no via_ir profile/);
    expect(n.calls.every((c) => c.profile === null)).toBe(true);
    // a fixed pragma that matches nothing changes nothing when the vulnerable default build compiles: no pick is even made
    const d = mock(() => pass());
    expect((await buildTwins(d.exec, { ...ctx, fixedSource: "pragma solidity ^0.4.24;" })).build).toMatchObject({ mode: "default", solc_pick: null });
  });
  it("the via_ir profile is the one pre-declared second profile", () => {
    expect(viaIrProfile("0.8.20")).toEqual({ solc_version: "0.8.20", via_ir: true, optimizer_enabled: true, optimizer_runs: 200, evm_version: null, remappings: [{ context: null, prefix: "forge-std/", target: "lib/forge-std/src/", implicit: true }] });
  });
  it("(ii) no switch when the vulnerable default build compiles: RP-1's call on all four runs, profileSha256 null", async () => {
    const m = mock(() => pass());
    const r = await buildTwins(m.exec, ctx);
    expect(m.calls).toEqual([{ twin: "vulnerable", profile: null }, { twin: "vulnerable", profile: null }, { twin: "fixed", profile: null }, { twin: "fixed", profile: null }]);
    expect(r.build).toMatchObject({ mode: "default", decided_by: "vulnerable default build", runs: { vulnerable: { profileSha256: null }, fixed: { profileSha256: null } } });
  });
  it("(ii) a vulnerable stack-too-deep switches all four runs to the same via_ir profile; (iii) its sha is recorded for both twins", async () => {
    const m = mock((twin, via) => (twin === "vulnerable" && !via ? compileFail(STD) : twin === "vulnerable" ? pass() : failAt("assertion failed: 1 != 0")));
    const r = await buildTwins(m.exec, ctx);
    const want = profileSha256(viaIrProfile("0.8.26"));
    expect(m.calls).toEqual([{ twin: "vulnerable", profile: null }, { twin: "vulnerable", profile: want }, { twin: "vulnerable", profile: want }, { twin: "fixed", profile: want }, { twin: "fixed", profile: want }]);
    expect(r.build).toMatchObject({ mode: "via_ir", default_probe: { built: false, stack_too_deep: true }, solc_pick: { ok: true, version: "0.8.26" }, runs: { vulnerable: { profileSha256: want }, fixed: { profileSha256: want } } });
    expect(r.build.runs.vulnerable.profile).toEqual(viaIrProfile("0.8.26"));
    // the default probe is not one of the graded runs
    expect(r.v.every((x) => x.built)).toBe(true);
    expect(decide(["test_drain"], "test_drain", r.v, r.f).outcome).toBe("PROVEN (machine)");
  });
  it("(ii) the fixed twin never decides: it is never run before the decision, and its stack-too-deep changes nothing", async () => {
    const m = mock((twin) => (twin === "fixed" ? compileFail(STD) : pass()));
    const r = await buildTwins(m.exec, ctx);
    expect(m.calls[0]).toEqual({ twin: "vulnerable", profile: null });
    expect(m.calls.every((c) => c.profile === null)).toBe(true);
    expect(r.build.mode).toBe("default");
    expect(decide(["test_drain"], "test_drain", r.v, r.f)).toMatchObject({ outcome: "VULNERABLE-ONLY", reason: "fixed twin does not build" });
    // whatever the fixed twin would do, the first call is always the vulnerable default build, and the mode is set before any fixed run
    for (const fixed of [pass(), compileFail(STD), compileFail("other"), failAt("assertion failed: 1 != 0")]) {
      const mm = mock((twin, via) => (twin === "fixed" ? fixed : via ? pass() : compileFail(STD)));
      const rr = await buildTwins(mm.exec, ctx);
      expect(rr.build.mode).toBe("via_ir");
      const firstFixed = mm.calls.findIndex((c) => c.twin === "fixed"); expect(mm.calls.slice(firstFixed).every((c) => c.twin === "fixed" && c.profile !== null)).toBe(true);
    }
  });
  it("other vulnerable build failures do not switch; stack too deep with no pinned solc for the profile stays default and says why", async () => {
    const m = mock((twin) => (twin === "vulnerable" ? compileFail("Error (7576): Undeclared identifier.") : pass()));
    const r = await buildTwins(m.exec, ctx);
    expect(r.build.mode).toBe("default"); expect(m.calls.every((c) => c.profile === null)).toBe(true);
    expect(decide(["test_drain"], "test_drain", r.v, r.f)).toMatchObject({ outcome: "NOT PROVEN", reason: "build failed" });
    const t = mock((twin) => (twin === "vulnerable" ? { ok: false, failure: { code: "timeout", detail: "stack too deep" } } : pass()));
    expect((await buildTwins(t.exec, ctx)).build.mode).toBe("default");
    const n = mock((twin) => (twin === "vulnerable" ? compileFail(STD) : pass()));
    const rn = await buildTwins(n.exec, { ...ctx, targetSource: "pragma solidity ^0.4.24;" });
    expect(rn.build).toMatchObject({ mode: "default", solc_pick: { ok: false } }); expect(rn.build.reason).toMatch(/no via_ir profile/);
    expect(n.calls.every((c) => c.profile === null)).toBe(true);
  });
});
