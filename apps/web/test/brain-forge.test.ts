// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { forgePanel, isForge } from "../src/view-brain.js";
import { forgeView } from "../../api/src/brain/forge/forge.js";

describe("Brain tab: the Forge panel", () => {
  it("renders the live Forge record: the rule, every candidate's stage and an ungranted promotion, every lesson's derived status", () => {
    const f = JSON.parse(JSON.stringify(forgeView())) as unknown;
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
  it("says so when the release has no Forge", () => {
    expect(forgePanel(null).textContent).toContain("not available");
  });
});
