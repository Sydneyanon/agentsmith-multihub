import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CONDITION_VALIDATORS, conditionValidatorVersion, RULE_SHA256 } from "./index.js";

/** the rule hash of a condition validator: its rule file and common.ts, as written (line endings normalised) */
export const ruleSha256Of = (file: string): string => {
  const text = (f: string) => readFileSync(join(__dirname, f), "utf8").replace(/\r\n/g, "\n");
  return createHash("sha256").update(`${text("common.ts")}\n\u0000\n${text(file)}`, "utf8").digest("hex");
};

describe("condition validators: the version label tracks the rule code", () => {
  it("every pinned rule hash equals the sha256 of the rule file and common.ts as they are now (change the code => update the table)", () => {
    for (const v of CONDITION_VALIDATORS) expect(v.ruleSha256, `${v.file}: the rule code changed; update RULE_SHA256 (and bump ruleVersion if behaviour changed)`).toBe(ruleSha256Of(v.file));
    expect(Object.keys(RULE_SHA256).sort()).toEqual(CONDITION_VALIDATORS.map((v) => v.file).sort());
  });
  it("the recorded version carries the rule hash, and every validator has a distinct identity", () => {
    for (const v of CONDITION_VALIDATORS) expect(conditionValidatorVersion(v)).toBe(`1+r${v.ruleSha256.slice(0, 16)}`);
    expect(new Set(CONDITION_VALIDATORS.map((v) => v.id)).size).toBe(CONDITION_VALIDATORS.length);
    expect(new Set(CONDITION_VALIDATORS.map((v) => v.ruleSha256)).size).toBe(CONDITION_VALIDATORS.length);
  });
});
