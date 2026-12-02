import { describe, expect, it } from "vitest";
import { isSafeRemapping, parseSlitherJson, slitherMechanism } from "./slither.js";

/**
 * Protections in the Slither wrapper that the mutation spec `scripts/mutations/slither-wrapper.json` found untested (2026-12-02):
 * absolute remapping paths, malformed detector output, and the external call as the root cause of a mechanism.
 */
describe("Slither wrapper: remappings, output parsing and mechanism root cause", () => {
  it("refuses a remapping whose prefix, target or context is an absolute path", () => {
    expect(isSafeRemapping("@oz/=lib/openzeppelin/")).toBe(true);
    expect(isSafeRemapping("src:@oz/=lib/openzeppelin/")).toBe(true);
    expect(isSafeRemapping("/etc/=lib/x/")).toBe(false);
    expect(isSafeRemapping("@oz/=/etc/passwd")).toBe(false);
    expect(isSafeRemapping("/abs:@oz/=lib/x/")).toBe(false);
  });

  it("refuses a detector result without a check name or an element list, instead of reporting fewer findings", () => {
    const ok = JSON.stringify({ success: true, results: { detectors: [{ check: "reentrancy-eth", impact: "High", confidence: "Medium", description: "d", elements: [] }] } });
    expect("detections" in parseSlitherJson(ok)).toBe(true);
    const noCheck = JSON.stringify({ success: true, results: { detectors: [{ impact: "High", elements: [] }] } });
    const noElements = JSON.stringify({ success: true, results: { detectors: [{ check: "reentrancy-eth", impact: "High" }] } });
    for (const raw of [noCheck, noElements]) expect(parseSlitherJson(raw)).toMatchObject({ code: "output_invalid" });
  });

  it("takes the external call as the root cause when Slither labels one, and records the state it writes", () => {
    const el = (line: number, role?: string, variable?: string) => ({ type: "node", name: "n", contract: "Vault", file: "src/Vault.sol", lines: [line], ...(role ? { role } : {}), ...(variable ? { variable } : {}) });
    const d = { elements: [el(10), el(12, "external_calls"), el(14, "variables_written", "balances"), el(20, "external_calls_sending_eth")] };
    expect(slitherMechanism(d as never, "src/Vault.sol")).toEqual({ mechanism_lines: [12, 20], written: ["balances"] });
    // without a labelled external call, every unlabelled statement is the root cause
    expect(slitherMechanism({ elements: [el(10), el(11), el(14, "variables_written", "x")] } as never, "src/Vault.sol").mechanism_lines).toEqual([10, 11]);
  });
});
