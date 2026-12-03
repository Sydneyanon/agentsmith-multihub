// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { brainBody, forgePanel, isForge, type Brain, type Forge } from "../src/view-brain.js";

describe("Brain tab: the Forge panel", () => {
  it("renders the live Forge record: the rule, every candidate's stage and an ungranted promotion, every lesson's derived status", () => {
    const f = JSON.parse(readFileSync(join(import.meta.dirname, "fixtures/forge.json"), "utf8")) as unknown; // kept equal to the API record by forge.test.ts
    expect(isForge(f)).toBe(true);
    const t = forgePanel(f as Parameters<typeof forgePanel>[0]).textContent ?? "";
    expect(t).toContain("it never promotes");
    expect(t).toContain("QUALIFIED ON SYNTHETIC TWINS");
    expect(t).toContain("incumbent 9/11, candidate 11/11, regressions 0");
    expect(t).toContain("Promotion: not granted");
    expect(t).toContain("0 shown to help on real code");
    expect(t).toMatch(/L1 fix qualified on synthetic twins/);
    expect(t).not.toMatch(/PROMOTED(?! )/);
  });
  it("on the page, the Forge sits in \"How it's getting better\": plain lines up front, the full panel behind the records", () => {
    const f = JSON.parse(readFileSync(join(import.meta.dirname, "fixtures/forge.json"), "utf8")) as Forge;
    const b = JSON.parse(readFileSync(join(import.meta.dirname, "fixtures/brain.json"), "utf8")) as Brain;
    HTMLCanvasElement.prototype.getContext = (() => null) as never; // jsdom has no canvas
    const better = brainBody(b, null, { engines: null, autopilot: null, forge: f }).querySelector("#bn-better")!;
    expect(better.querySelector(".bn-better")!.textContent).toContain("11 lessons learned from its own mistakes");
    expect(better.querySelector(".bn-gate")!.textContent).toBe("Nothing promoted yet: the owner, an independent reviewer and a blind test must all agree first.");
    expect(better.querySelector("details .bn-forge")!.textContent).toContain("Promotion: not granted");
  });
  it("says so when the release has no Forge", () => {
    expect(forgePanel(null).textContent).toContain("not available");
  });
});
