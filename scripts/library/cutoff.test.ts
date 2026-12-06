/**
 * Decision 29 (eval/brief/TSK-DECISIONS.md, TSK 2026-12-06): study material is dated up to 2025-12-31; 2026 onwards is exam-only.
 * The library intake drops DeFiHackLabs incidents dated after STUDY_CUTOFF_YYYYMMDD, and the committed records hold none.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { LIBRARY_RECORD } from "../../apps/api/src/library/library.generated.js";
import { EXPOSED_BEFORE_CUTOFF, inStudyWindow, intake, STUDY_CUTOFF_YYYYMMDD } from "./build.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const dfhlDate = (id: string): string => /^dfhl-(\d{8})-/.exec(id)?.[1] ?? "";

describe("study cutoff (decision 29: study <= 2025-12-31, 2026+ exam-only)", () => {
  it("the cutoff is the last day of 2025", () => {
    expect(STUDY_CUTOFF_YYYYMMDD).toBe("20251231");
    expect(inStudyWindow("20251231")).toBe(true);
    expect(inStudyWindow("20160101")).toBe(true);
    expect(inStudyWindow("20260101")).toBe(false);
    expect(inStudyWindow("20261129")).toBe(false);
    expect(inStudyWindow("2025123")).toBe(false); // malformed dates are never study material
    expect(inStudyWindow("")).toBe(false);
  });

  const store = mkdtempSync(join(tmpdir(), "lib-cutoff-"));
  afterAll(() => rmSync(store, { recursive: true, force: true }));
  it("intake does not import DeFiHackLabs incidents dated after the cutoff", () => {
    mkdirSync(join(store, "sources/smartbugs-curated"), { recursive: true });
    writeFileSync(join(store, "sources/smartbugs-curated/vulnerabilities.json"), "[]");
    mkdirSync(join(store, "sources/defihacklabs/past"), { recursive: true });
    const section = (date: string, name: string) => `### ${date} ${name} - Price Manipulation\n### Lost: 1 ETH\n`;
    writeFileSync(join(store, "sources/defihacklabs/README.md"),
      `# DeFiHackLabs\n${section("20260101", "NewYear")}${section("20251231", "LastDay")}${section("20261129", "Late")}${section("20250615", "MidYear")}`);
    const r = intake(ROOT, store);
    const dfhl = r.entries.filter((e) => e.source === "defihacklabs").map((e) => e.id).sort();
    expect(dfhl).toEqual(["dfhl-20250615-midyear", "dfhl-20251231-lastday"]);
    expect(r.after_cutoff).toBe(2);
  });

  it("the committed library records hold no DeFiHackLabs incident dated after the cutoff", () => {
    const text = readFileSync(join(ROOT, "library/records/entries.json"), "utf8");
    const ids = (JSON.parse(text) as { entries: Array<{ id: string; source: string }> }).entries.filter((e) => e.source === "defihacklabs").map((e) => e.id);
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.filter((id) => !inStudyWindow(dfhlDate(id)))).toEqual([]);
    const shown = LIBRARY_RECORD.map.flatMap((r) => (r.entries as string[]).filter((id) => id.startsWith("dfhl-")));
    expect(shown.filter((id) => !inStudyWindow(dfhlDate(id)))).toEqual([]);
  });

  it("repositories exposed while the 2026 incidents were in the study library stay on the exclusion list (decisions 29, 30)", () => {
    expect([...EXPOSED_BEFORE_CUTOFF].sort()).toEqual(["anon-cbe4/anon-cbe4", "la-dao/xocolatl-contracts"]);
    const used = (JSON.parse(readFileSync(join(ROOT, "eval/library-used.json"), "utf8")) as { repositories: string[] }).repositories;
    for (const r of EXPOSED_BEFORE_CUTOFF) expect(used).toContain(r);
  });
});
