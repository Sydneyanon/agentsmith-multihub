import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { slitherFindings, structuralFindings } from "./run.js";

const ROOT = resolve(__dirname, "../..");
const STORE = process.env.AGENTSMITH_LIBRARY_DIR?.trim() || join(homedir(), ".cache", "agentsmith-library");

describe("calibration runner (CLAUDE-BRIEF Q-021, N-14)", () => {
  it("keeps every finding's location: Structural's line, Slither's function and the lines of all its elements", () => {
    expect(structuralFindings(JSON.stringify({ findings: [{ class: "reentrancy", contract: "Bank", function: "withdraw", file: "a.sol", line: 12 }], problems: [] })))
      .toEqual([{ engine: "structural", class: "reentrancy", contract: "Bank", function: "withdraw", file: "a.sol", lines: [12] }]);
    expect(slitherFindings([{ check: "timestamp", bugClass: null, elements: [{ type: "function", name: "play", contract: "Lotto", file: "a.sol", lines: [20, 21, 22] }, { type: "node", name: "x", contract: "Lotto", file: "a.sol", lines: [21] }] }]))
      .toEqual([{ engine: "slither", class: null, check: "timestamp", contract: "Lotto", function: "play", file: "a.sol", lines: [20, 21, 22] }]);
  });

  it.skipIf(!existsSync(join(STORE, "manifest.json")))("a cold cache runs every engine; a warm one serves every raw run and gives identical cells", () => {
    const cache = mkdtempSync(join(tmpdir(), "calib-run-cache-")); const out1 = mkdtempSync(join(tmpdir(), "calib-run-1-")); const out2 = mkdtempSync(join(tmpdir(), "calib-run-2-"));
    const run = (out: string) => execFileSync("npx", ["tsx", "scripts/calibration/run.ts", "--out", out, "--cache", cache, "--only", "syn-access-delegatecall", "--no-tools"], { cwd: ROOT, encoding: "utf8" });
    expect(readdirSync(cache)).toEqual([]);
    run(out1); run(out2);
    const r1 = JSON.parse(readFileSync(join(out1, "run.json"), "utf8")); const r2 = JSON.parse(readFileSync(join(out2, "run.json"), "utf8"));
    // two versions x three in-process engines are cached; Slither and Foundry say not_run without the tools image
    expect(r1.cache).toEqual({ hits: 0, misses: 6 });
    expect(r2.cache).toEqual({ hits: 6, misses: 0 });
    const strip = (o: string) => (JSON.parse(readFileSync(join(o, "cells.json"), "utf8")).cells as Array<Record<string, unknown>>).map(({ cache: _c, ...rest }) => rest);
    expect(strip(out2)).toEqual(strip(out1));
    expect(strip(out1).filter((c) => c.engine === "slither").map((c) => c.code)).toEqual(["tools_image_unverified", "tools_image_unverified"]);
  }, 120_000);
});
