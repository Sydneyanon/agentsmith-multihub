// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { boardBody, money, resultLine, workingText, type BoardItem } from "../src/view-bounty-board.js";
import { parseHash } from "../src/router.js";

// Test fixture only (shape of GET /v1/bounties/board).
const item = (over: Partial<BoardItem>): BoardItem => ({ id: "00000000-0000-4000-8000-000000000001", project: "Fixture Finance", key: null, priority: 40, reward: 250000, status: "active",
  verification: "official_confirmed", eligibility: { tier: "eligible", engineSuitable: true }, has_repository: true, chains: [], first_seen_at: "2026-12-02T00:00:00Z", sources: ["sherlock"], working: null, ...over });

describe("Bounties: priority board", () => {
  it("lists programmes in the order given, with rank, reward and a link to the detail", () => {
    const el = boardBody({ total: 2, items: [item({ id: "00000000-0000-4000-8000-0000000000a1", project: "Top", priority: 80 }), item({ id: "00000000-0000-4000-8000-0000000000a2", project: "Next", priority: 40, reward: null })] }, new Set());
    const rows = [...el.querySelectorAll(".bb-row")];
    expect(rows.map((r) => r.querySelector(".bb-rank")!.textContent)).toEqual(["1", "2"]);
    expect(rows[0]!.querySelector(".bb-name")!.textContent).toBe("Top $250k");
    expect(rows[1]!.textContent).toContain("reward not stated");
    expect(rows[0]!.querySelector("a")!.getAttribute("href")).toBe("#/bounties/00000000-0000-4000-8000-0000000000a1");
    expect((rows[0]!.querySelector(".bb-fill") as HTMLElement).style.width).toBe("100%");
    expect(el.textContent).toContain("Nothing is being worked on");
  });

  it("highlights a programme being worked on with its current step; live only with a live lease", () => {
    const w = { run_id: "r", status: "running", repository: "x/y", step: "analyze_structure", step_status: "running", live: true, started_at: null };
    const el = boardBody({ total: 1, items: [item({ working: w })] }, new Set());
    expect(el.querySelector(".bb-row")!.classList.contains("is-working")).toBe(true);
    expect(el.textContent).toContain("Working on Fixture Finance"); expect(el.textContent).toContain("working · analysing");
    expect(workingText({ ...w, live: false })).toBe("analysing (lease expired)");
    expect(workingText({ ...w, status: "awaiting_approval" })).toBe("awaiting approval");
  });

  it("flashes programmes just added, and an import report names what it found or why nothing was added", () => {
    const el = boardBody({ total: 1, items: [item({})] }, new Set(["00000000-0000-4000-8000-000000000001"]));
    expect(el.querySelector(".bb-row")!.classList.contains("is-new")).toBe(true);
    const ok = resultLine({ importId: "i", status: "succeeded", retrieval: "HTTP 200", discovered: 2, added: 1, matched: 1, updated: 0, needsVerification: 1, items: [{ programId: "p", project: "Fixture Finance", outcome: "added" }], limitations: [] });
    expect(ok.textContent).toContain("Found 2 · 1 new · 1 already known · 1 need verification"); expect(ok.textContent).toContain("Fixture Finance (added)");
    expect(resultLine({ importId: "i", status: "failed", retrieval: "HTTP 404", discovered: 0, added: 0, matched: 0, updated: 0, needsVerification: 0, items: [], limitations: [] }).textContent).toBe("Not added: HTTP 404");
  });

  it("formats rewards and routes a programme id to its detail", () => {
    expect([money(16_000_000), money(2_500_000), money(250_000), money(500), money(null)]).toEqual(["$16M", "$2.5M", "$250k", "$500", "reward not stated"]);
    expect(parseHash("#/bounties/00000000-0000-4000-8000-000000000001")).toMatchObject({ name: "bounties", id: "00000000-0000-4000-8000-000000000001" });
  });
});

describe("where a bounty came from", () => {
  it("labels Grok's X picks, names other sources, and filters to Grok's picks", async () => {
    const { rowChips, sourceName, boardBody } = await import("../src/view-bounty-board.js");
    const mk = (id: string, sources: string[]) => item({ id, project: id, sources });
    expect(rowChips(mk("a", ["sherlock", "x-scout"])).source?.textContent).toBe("X · Grok");
    expect(rowChips(mk("b", ["hackenproof"])).source?.textContent).toBe("HackenProof");
    expect(rowChips(mk("c", [])).source).toBeUndefined();
    expect(sourceName("something-new")).toBe("something-new");
    const board = { items: [mk("a", ["x-scout"]), mk("b", ["sherlock"])], total: 2 } as never;
    const all = boardBody(board, new Set(), undefined, { grokOnly: false, toggle: () => undefined });
    expect(all.querySelectorAll(".bb-row").length).toBe(2);
    expect(all.querySelector(".bb-filter button")?.textContent).toContain("(1)");
    const only = boardBody(board, new Set(), undefined, { grokOnly: true, toggle: () => undefined });
    expect(only.querySelectorAll(".bb-row").length).toBe(1);
  });
});

