import { describe, expect, it } from "vitest";
import { verifiedTools } from "../apps/api/src/engine/tools/tools-image.js";
import { runPairs } from "./fuzz-rules-e2e.js";

/**
 * RULES-1 end-to-end: every rule BREAKS on its vulnerable fixture and HOLDS on its fixed one, with Medusa and Echidna, from the
 * verified fuzz image in the C4 sandbox. Slow (tens of minutes for all 23 pairs), so it runs only when asked:
 *   RULES_E2E=1 AGENTSMITH_TOOLS_ROOT=/root/.cache/agentsmith-tools/image-fuzz npx vitest run scripts/fuzz-rules-e2e.test.ts
 * RULES_E2E_RULES=R01,R11 narrows it. Needs root (the sandbox) and an image whose lock has the fuzzers.
 */
const img = verifiedTools();
const canRun = process.env.RULES_E2E === "1" && img.ok && !!img.fuzzers?.medusa && !!img.fuzzers?.echidna && process.getuid?.() === 0;

describe.skipIf(!canRun)("RULES-1 fixtures end to end (Medusa + Echidna, sandboxed)", () => {
  it("each rule breaks on the vulnerable fixture and holds on the fixed one, for both tools", async () => {
    const doc = await runPairs({ rules: process.env.RULES_E2E_RULES?.split(","), log: () => {} });
    const bad = doc.rows.filter((r) => !r.ok).map((r) => `${r.rule} ${r.side} ${r.contract} ${r.run?.tool ?? "-"}: expected ${r.expected}, got ${r.run?.verdict ?? "not applicable"} ${r.run?.error ?? ""}`);
    expect(bad).toEqual([]);
    expect(doc.rows.filter((r) => r.run?.verdict === "broken").every((r) => r.run!.counterexample.length > 0)).toBe(true);
  }, 4 * 60 * 60 * 1000);
});
