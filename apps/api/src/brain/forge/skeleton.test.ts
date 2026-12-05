import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { proposals } from "./forge.js";
import { realMisses } from "./sources.js";
import { barFrom, draftSkeleton, MECHANISMS, renderPrereg } from "./skeleton.js";

const ROOT = resolve(new URL("../../../../..", import.meta.url).pathname);
const raw = readFileSync(join(ROOT, "eval/brief/N-13/rates.json"));
const bar = barFrom(raw.toString("utf8"), `eval/brief/N-13/rates.json (sha256 ${createHash("sha256").update(raw).digest("hex").slice(0, 16)}…)`);
const ps = proposals(); const rm = realMisses();
const sk = (id: string) => draftSkeleton(ps.find((p) => p.id === id)!, rm.misses, bar);

describe("Forge candidate skeletons (Grok, 0bd36050 #2.3, #6)", () => {
  it("drafts only from PR3 proposals", () => {
    expect(() => draftSkeleton(ps.find((p) => p.id === "P-OVERLAP")!, rm.misses, bar)).toThrow(/PR3/);
  });
  it("reentrancy: extend-existing in Structural only, with the precision bound, the APEX bar and Structural's no-regression", () => {
    const s = sk("P-CAP-solidity-reentrancy");
    expect(s.id).toBe("SK-reentrancy-1"); expect(s.engine_change.kind).toBe("extend-existing");
    expect(s.incumbent).toMatch(/^structural reentrancy detection/); expect(s.incumbent).toMatch(/slither .*third-party .*not extended/);
    expect(s.design_inputs.map((d) => d.id)).toEqual(["angle-transmuter-redeemer-reentrancy", "angle-transmuter-swapper-reentrancy", "oz-erc1155supply-reentrancy", "renft-create-erc1155-reentrancy"]);
    expect(s.pass_rule.join("\n")).toMatch(/Class precision P at least 50%/);
    expect(s.pass_rule.join("\n")).toMatch(/APEX on the same controls \(6\/128 = 4\.7%\)/);
    expect(s.pass_rule.filter((r) => r.startsWith("No regression for"))).toEqual(["No regression for structural: its claimed-class false alarms on the controls stay at 3/132 = 2.3% or below."]);
  });
  it("signature: new engine, scored against the library class signature-replay, two mechanisms", () => {
    const s = sk("P-CAP-solidity-signature");
    expect(s.engine_change.kind).toBe("new-engine"); expect(s.incumbent).toBeNull(); expect(s.library_class).toBe("signature-replay");
    expect(s.mechanisms.map((m) => m.id)).toEqual(["M-SIG-REPLAY", "M-SIG-MALLEABLE"]);
    expect(s.design_inputs).toHaveLength(5);
    expect(s.pass_rule.some((r) => r.startsWith("No regression for"))).toBe(false);
  });
  it("every mechanism has a vulnerable, a fixed and a look-alike fixture; every fixture is committed with the recorded sha256", () => {
    for (const [cap, ms] of Object.entries(MECHANISMS)) for (const m of ms) {
      expect(new Set(m.fixtures.map((f) => f.role)), `${cap} ${m.id}`).toEqual(new Set(["vulnerable", "fixed", "look-alike"]));
      for (const f of m.fixtures) expect(f.expect).toBe(f.role === "vulnerable" ? "fires" : "silent");
    }
    for (const id of ["SK-reentrancy-1", "SK-signature-1"]) {
      const fx = JSON.parse(readFileSync(join(ROOT, "eval/brief", id, "fixtures.json"), "utf8")) as { fixtures: Array<{ file: string; sha256: string }> };
      for (const f of fx.fixtures) {
        const p = join(ROOT, "eval/brief", id, "fixtures", f.file); expect(existsSync(p), p).toBe(true);
        expect(createHash("sha256").update(readFileSync(p)).digest("hex"), f.file).toBe(f.sha256);
      }
    }
  });
  it("the committed DRAFT preregs are what the Forge drafts on this commit", () => {
    for (const [pid, id] of [["P-CAP-solidity-reentrancy", "SK-reentrancy-1"], ["P-CAP-solidity-signature", "SK-signature-1"]] as const)
      expect(readFileSync(join(ROOT, "eval/brief", id, "prereg.md"), "utf8")).toBe(renderPrereg(sk(pid)));
  });
});
