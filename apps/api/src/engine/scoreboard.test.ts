import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { scoreboardView } from "../engine-status.js";
import { SCOREBOARD, SCOREBOARD_META } from "./scoreboard.generated.js";

// The served scoreboard is exactly the committed file: same bytes (sha256) and same content; the headline is metric 1.
const root = join(import.meta.dirname, "../../../..");
describe("GET /v1/engine/scoreboard serves the committed Phase 1 scoreboard", () => {
  it("the generated module matches eval/brief/P1-scoreboard/scoreboard.json byte for byte", () => {
    const raw = readFileSync(join(root, SCOREBOARD_META.path));
    expect(createHash("sha256").update(raw).digest("hex")).toBe(SCOREBOARD_META.sha256);
    expect(JSON.parse(raw.toString("utf8"))).toEqual(SCOREBOARD);
  });
  it("the headline is 4 of 31 real past bugs caught, dev only, never held-out", () => {
    const v = scoreboardView();
    expect(v.headline).toMatchObject({ caught: 4, of: 31, label: "real past bugs caught" });
    expect([v.data_kind, v.heldout, v.q004_index_sha256, v.commit]).toEqual(["dev", false, "2fc9e3f3c8be8a804f72e28eb3fc1b6e65179a045f0b34d24e0405ec35b6d945", "99e82c5040e31b02364e5f28375a342370fdf319"]);
  });
});
