import { describe, expect, it } from "vitest";
import { HELDOUT_TARGET, projectOf, rankKey, split } from "./pairs.js";

describe("real pairs split by agentsmith-n12-heldout/1 (CLAUDE-BRIEF Q-017, N-12)", () => {
  it("splits by whole project in sha256 rank order, counts only verified pairs, seals at 15 and leaves ineligible projects in development", () => {
    expect(projectOf({ repo_url: "https://github.com/Owner/Repo.git" })).toBe("owner/repo");
    const projects = Array.from({ length: 12 }, (_, i) => `o/p${i}`); const ranked = [...projects].sort((a, b) => (rankKey(a) < rankKey(b) ? -1 : 1));
    const pairs = projects.flatMap((p) => [{ project: p, verified: true }, { project: p, verified: true }, { project: p, verified: false }]);
    const inel = new Set([ranked[0]!]);
    const { heldout, sealed } = split(pairs, inel);
    expect(sealed).toBe(true); expect(heldout).not.toContain(ranked[0]);
    expect(heldout).toEqual(ranked.slice(1, 1 + Math.ceil(HELDOUT_TARGET / 2)));   // 2 verified per project: 8 projects reach 16 >= 15
    expect(split(pairs.slice(0, 6), new Set()).sealed).toBe(false);
  });
});
