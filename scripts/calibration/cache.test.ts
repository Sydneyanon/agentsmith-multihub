import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { cacheKey, engineFingerprint, ENGINE_ROOTS, importClosure, inputSha256, openCache, type KeyParts } from "./cache.js";

const ROOT = resolve(__dirname, "../..");
const base: KeyParts = {
  engine: "slither", engine_version: "slither@0.11.3", code_sha256: "a".repeat(64),
  tools: [{ name: "slither", version: "0.11.3", sha256: "b".repeat(64) }, { name: "solc", version: "0.4.26", sha256: "c".repeat(64) }],
  config: { detectors: "all" }, input_sha256: inputSha256([{ path: "contracts/x.sol", sha256: "d".repeat(64) }]),
};

/** a throwaway repository: an engine root importing a rules module and a package */
function fakeRepo(rules = "export const RULES = 1;\n", pkgVersion = "1.0.0") {
  const dir = mkdtempSync(join(tmpdir(), "calib-cache-"));
  mkdirSync(join(dir, "eng"), { recursive: true }); mkdirSync(join(dir, "scripts/brain-cycle"), { recursive: true });
  writeFileSync(join(dir, "eng/root.ts"), 'import { RULES } from "./rules.js";\nimport { z } from "zod";\nexport const run = () => [RULES, z];\n');
  writeFileSync(join(dir, "eng/rules.ts"), rules);
  writeFileSync(join(dir, "eng/unused.ts"), "export const NOT_REACHED = 1;\n");
  writeFileSync(join(dir, "package-lock.json"), JSON.stringify({ packages: { "node_modules/zod": { version: pkgVersion } } }));
  return dir;
}

describe("calibration cache keys (CLAUDE-BRIEF N-14)", () => {
  it("changes when any one part changes: engine id, engine version, code, a tool version, a tool hash, the config, the input", () => {
    const k = cacheKey(base);
    const variants: Array<[string, KeyParts]> = [
      ["engine id", { ...base, engine: "structural" }],
      ["engine version", { ...base, engine_version: "slither@0.11.4" }],
      ["engine code", { ...base, code_sha256: "e".repeat(64) }],
      ["tool version", { ...base, tools: [base.tools[0]!, { ...base.tools[1]!, version: "0.4.25" }] }],
      ["tool hash", { ...base, tools: [{ ...base.tools[0]!, sha256: "f".repeat(64) }, base.tools[1]!] }],
      ["tool added", { ...base, tools: [...base.tools, { name: "forge", version: "1.5.1", sha256: "0".repeat(64) }] }],
      ["config", { ...base, config: { detectors: "reentrancy-eth" } }],
      ["input file content", { ...base, input_sha256: inputSha256([{ path: "contracts/x.sol", sha256: "9".repeat(64) }]) }],
      ["input extra (Foundry leads)", { ...base, input_sha256: inputSha256([{ path: "contracts/x.sol", sha256: "d".repeat(64) }], [{ lead: "reentrancy" }]) }],
    ];
    const keys = new Set([k]);
    for (const [what, p] of variants) { const v = cacheKey(p); expect(v, what).not.toBe(k); keys.add(v); }
    expect(keys.size).toBe(variants.length + 1);
    // and nothing else moves it: the tool order is not part of the identity
    expect(cacheKey({ ...base, tools: [...base.tools].reverse() })).toBe(k);
  });

  it("the engine's code hash covers every file it imports, and the package versions, but not files it does not import", () => {
    const a = fakeRepo(); const fa = engineFingerprint(a, "x", ["eng/root.ts"]);
    expect(fa.files.map((f) => f.path)).toEqual(["eng/root.ts", "eng/rules.ts"]);
    expect(fa.packages).toEqual({ zod: "1.0.0" });
    expect(engineFingerprint(fakeRepo("export const RULES = 2;\n"), "x", ["eng/root.ts"]).code_sha256, "a rule file one import away").not.toBe(fa.code_sha256);
    expect(engineFingerprint(fakeRepo(undefined, "1.0.1"), "x", ["eng/root.ts"]).code_sha256, "a package version").not.toBe(fa.code_sha256);
    const c = fakeRepo(); writeFileSync(join(c, "eng/unused.ts"), "export const NOT_REACHED = 2;\n");
    expect(engineFingerprint(c, "x", ["eng/root.ts"]).code_sha256, "a file outside the closure").toBe(fa.code_sha256);
  });

  it("resolves every import of the real engines (no file of an engine is silently left out of its hash)", () => {
    for (const [engine, roots] of Object.entries(ENGINE_ROOTS)) {
      const c = importClosure(ROOT, roots);
      expect(c.unresolved, engine).toEqual([]);
      expect(c.files.length, engine).toBeGreaterThan(roots.length - 1);
      for (const r of roots) expect(c.files, engine).toContain(r);
    }
  });

  it("an empty directory is a cold cache; a stored value is read back only under its own key", () => {
    const dir = mkdtempSync(join(tmpdir(), "calib-store-"));
    const cache = openCache(dir); const k = cacheKey(base);
    expect(cache.get(k)).toBeUndefined();
    cache.put(k, base, { ok: true });
    expect(cache.get<{ ok: boolean }>(k)).toEqual({ ok: true });
    expect(cache.get(cacheKey({ ...base, code_sha256: "e".repeat(64) }))).toBeUndefined();
    expect(cache.stats).toEqual({ hits: 1, misses: 2 });
    expect(readdirSync(dir)).toEqual([`${k}.json`]);
  });
});
