import { describe, expect, it } from "vitest";
import { assertResearchAllowed, readResearchMode, ResearchModeError } from "./research-mode.js";

/** A fake connection answering the two queries readResearchMode makes. */
const db = (installed: boolean | Error, row?: { mode: string } | Error) => ({
  query: async (sql: string) => {
    if (/to_regclass/.test(sql)) { if (installed instanceof Error) throw installed; return { rows: [{ ok: installed }] }; }
    if (row instanceof Error) throw row;
    return { rows: row ? [{ ...row, changed_by: "owner", changed_at: new Date(0) }] : [] };
  },
}) as never;

describe("research mode (migration 0050): fails closed", () => {
  it("only an explicit research_enabled row allows research", async () => {
    expect((await readResearchMode(db(true, { mode: "research_enabled" }))).mode).toBe("research_enabled");
    await expect(assertResearchAllowed(db(true, { mode: "research_enabled" }), "x")).resolves.toMatchObject({ mode: "research_enabled" });
  });
  it.each([
    ["the table is missing", db(false)],
    ["the row is missing", db(true)],
    ["the value is unknown", db(true, { mode: "RESEARCH_ENABLED" })],
    ["the mode is collection_only", db(true, { mode: "collection_only" })],
    ["the catalogue query fails", db(new Error("connection reset"))],
    ["the row cannot be read", db(true, new Error("permission denied for table research_mode"))],
  ])("collection_only when %s", async (_why, d) => {
    expect((await readResearchMode(d)).mode).toBe("collection_only");
    await expect(assertResearchAllowed(d, "starting a run")).rejects.toBeInstanceOf(ResearchModeError);
    await expect(assertResearchAllowed(d, "starting a run")).rejects.toMatchObject({ code: "research_collection_only" });
  });
});
