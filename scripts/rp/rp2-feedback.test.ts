import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderTemplate, retryFeedback, TEMPLATES } from "./rp2-feedback.js";
import { SENTINEL_CHECK_NAMES } from "./sentinel-rp2.js";
import { decide, type Run } from "./sentinel-rp1.js";

const LEAKS = ["0xe6cc", "0xd0c8", "e6cc9f1a", "src/fixed/Vault.sol", "/srv/rp2/pairs/c-17/fixed.sol", "reentrancy in withdraw()", "Vault.withdraw", "1000000000000000000", "fixed.sol"];
const reason = "assertion failed: 0xe6cc9f1a00000000000000000000000000000000 != 0xd0c8000000000000000000000000000000000000 at /srv/rp2/pairs/c-17/fixed.sol src/fixed/Vault.sol label: reentrancy in withdraw() Vault.withdraw 1000000000000000000";
const sentinelJson = (outcome: string, failing: string) => ({
  outcome, reason,
  checks: [
    { check: "no target copy", result: "pass", detail: reason },
    { check: "vulnerable builds", result: "pass", detail: reason },
    { check: failing, result: "fail", detail: `fails: ${reason}` },
  ],
  runs: { fixed: [{ results: [{ name: "test_drain", passed: false, reason }] }] }, label: "reentrancy in withdraw()", path: "src/fixed/Vault.sol",
});

describe("RP-2 change 4: closed retry feedback", () => {
  it("the templates are the prereg's F1-F5 verbatim", () => {
    const prereg = readFileSync(new URL("../../eval/brief/RP-2/prereg.md", import.meta.url), "utf8");
    for (const [id, t] of Object.entries(TEMPLATES)) expect(prereg, id).toContain(`| ${id} | \`${t}\` |`);
  });
  it("leak test: a reason with fixed-run values, a fixed path and label text never reaches the feedback", () => {
    for (const [outcome, failing, id] of [["DIFFERENTIAL REPRODUCTION", "fails at assertion", "F2"], ["VULNERABLE-ONLY", "fixed builds", "F1"]] as const) {
      const fb = retryFeedback(sentinelJson(outcome, failing));
      expect(fb).not.toBeNull();
      expect(fb!.template).toBe(id);
      expect(fb!.text).toBe(TEMPLATES[id].replace("<check name>", failing));
      for (const l of LEAKS) expect(fb!.text, l).not.toContain(l);
      // exactly one template and one check name
      expect(Object.values(TEMPLATES).filter((t) => fb!.text === t.replace("<check name>", fb!.check))).toHaveLength(1);
      expect(SENTINEL_CHECK_NAMES as readonly string[]).toContain(fb!.check);
    }
  });
  it("end to end from decide(): a DIFFERENTIAL with forge's fixed-run values in the reason", () => {
    const ok: Run = { built: true, code: null, setUpFailed: false, results: [{ name: "test_drain", passed: true, reason: null }] };
    const fx: Run = { built: true, code: null, setUpFailed: false, results: [{ name: "test_drain", passed: false, reason: `EvmError: Revert ${reason}` }] };
    const d = decide(["test_drain"], "test_drain", [ok, ok], [fx, fx]);
    expect(d.outcome).toBe("DIFFERENTIAL REPRODUCTION"); expect(JSON.stringify(d.checks)).toContain("0xe6cc");
    const fb = retryFeedback({ outcome: d.outcome, checks: d.checks });
    expect(fb!.text).toBe("fixed twin reverts or mismatches expectRevert; no assertion of impact failed (check: fails at assertion)");
    for (const l of LEAKS) expect(fb!.text).not.toContain(l);
  });
  it("a check name off the list, carrying values, or polluted, gives no feedback", () => {
    expect(retryFeedback(sentinelJson("DIFFERENTIAL REPRODUCTION", "fails at assertion 0xe6cc"))).toBeNull();
    expect(retryFeedback(sentinelJson("DIFFERENTIAL REPRODUCTION", "fails at assertion\n"))).toBeNull();
    expect(retryFeedback(sentinelJson("DIFFERENTIAL REPRODUCTION", reason))).toBeNull();
    expect(renderTemplate("assertion failed: 0xe6cc != 0xd0c8")).toBeNull();
    expect(renderTemplate("cheatcodes")).toBeNull();
  });
  it("only DIFFERENTIAL and VULNERABLE-ONLY retry, with the matching template; anything inconsistent gives none", () => {
    expect(retryFeedback(sentinelJson("NOT PROVEN", "proof fails on fixed"))).toBeNull();
    expect(retryFeedback(sentinelJson("PROVEN (machine)", "fails at assertion"))).toBeNull();
    expect(retryFeedback(sentinelJson("DIFFERENTIAL REPRODUCTION", "fixed builds"))).toBeNull();
    expect(retryFeedback(sentinelJson("VULNERABLE-ONLY", "fails at assertion"))).toBeNull();
    const two = sentinelJson("DIFFERENTIAL REPRODUCTION", "fails at assertion"); two.checks.push({ check: "fixed builds", result: "fail", detail: "" });
    expect(retryFeedback(two)).toBeNull();
    expect(retryFeedback({ outcome: 7, checks: [] })).toBeNull();
  });
  it("F3-F5 render for their check names (used only if the retry gate is widened)", () => {
    expect(renderTemplate("proof fails on fixed")!.template).toBe("F3");
    expect(renderTemplate("others pass on fixed")!.template).toBe("F4");
    expect(renderTemplate("vulnerable passes")!.text).toBe("the vulnerable twin did not pass the proof test (check: vulnerable passes)");
  });
});
