import { describe, expect, it } from "vitest";
import { caseFolderRefusal } from "./rp1-guard.js";

describe("rp1-try case-folder guard", () => {
  const base = ["label.json", "target/src/Vault.sol", "files/README.md", "files/proof.json", "files/test/Vault.t.sol"];
  it("accepts a normal case folder, including libraries whose names start with Fixed", () => {
    expect(caseFolderRefusal(base)).toBeNull();
    expect(caseFolderRefusal([...base, "files/src/libraries/FixedPoint128.sol", "files/lib/FixedPointMathLib.sol", "target/src/fixedRate.sol"])).toBeNull();
  });
  it("refuses a fixed file anywhere, a directory named fixed, and anything unexpected at the top level", () => {
    expect(caseFolderRefusal([...base, "fixed.sol"])).toMatch(/top level: fixed\.sol/);
    expect(caseFolderRefusal([...base, "files/fixed.sol"])).toMatch(/fixed file .*files\/fixed\.sol/);
    expect(caseFolderRefusal([...base, "target/FIXED.sol"])).toMatch(/fixed file/);
    expect(caseFolderRefusal([...base, "files/fixed/Vault.sol"])).toMatch(/fixed file/);
    expect(caseFolderRefusal([...base, "vulnerable.sol"])).toMatch(/top level/);
  });
});

describe("rp1-try fixed-hash guard and compiler preview (Grok fe077795 #7 §3, §5)", () => {
  it("refuses a file whose sha256 is a recorded fixed-file hash, under any name", async () => {
    const { fixedHashRefusal } = await import("./rp1-guard.js");
    expect(fixedHashRefusal([{ path: "files/src/Lib.sol", sha256: "AB".repeat(32) }], ["ab".repeat(32)])).toMatch(/files\/src\/Lib\.sol/);
    expect(fixedHashRefusal([{ path: "files/src/Lib.sol", sha256: "cd".repeat(32) }], ["ab".repeat(32)])).toBeNull();
  });
  it("finds the pinned solc versions that satisfy a pragma; ^0.4.9 against 0.8.x only is no preview", async () => {
    const { pragmaRange, satisfying } = await import("./rp1-guard.js");
    const pinned = ["0.8.19", "0.8.20", "0.8.26"];
    expect(pragmaRange("// x\npragma solidity ^0.4.9;\ncontract A {}")).toBe("^0.4.9");
    expect(satisfying("^0.4.9", pinned)).toEqual([]);
    expect(satisfying("^0.8.20", pinned)).toEqual(["0.8.20", "0.8.26"]);
    expect(satisfying(">=0.8.0 <0.8.20", pinned)).toEqual(["0.8.19"]);
    expect(satisfying(">= 0.6.0 < 0.9.0", pinned)).toEqual(pinned);
    expect(satisfying("0.8.19 || ^0.4.24", pinned)).toEqual(["0.8.19"]);
    expect(satisfying("~0.8.19", ["0.8.19", "0.8.30", "0.9.0"])).toEqual(["0.8.19", "0.8.30"]);
    const { commonVersions } = await import("./rp1-guard.js");
    const image = ["0.4.11", "0.4.26", "0.6.12", "0.8.13", "0.8.20"];
    expect(commonVersions(["^0.4.9", "^0.8.13", ">=0.6.2 <0.9.0"], image)).toEqual([]); // case 6: 0.4 target, 0.8 test, forge-std
    expect(commonVersions(["^0.4.9", ">=0.6.2 <0.9.0"], image)).toEqual([]); // a 0.4 test still cannot import forge-std
    expect(commonVersions(["^0.8.0", "^0.8.13", ">=0.6.2 <0.9.0", null], image)).toEqual(["0.8.13", "0.8.20"]);
  });
});

describe("rp1-try fails closed without cases.json (Grok fe077795 #10 §2)", () => {
  it("missing, unreadable, empty or hash-less cases.json gives null; a good one gives the hashes", async () => {
    const { recordedFixedShas } = await import("./rp1-guard.js");
    const { mkdtempSync, writeFileSync } = await import("node:fs"); const { join } = await import("node:path"); const { tmpdir } = await import("node:os");
    const d = mkdtempSync(join(tmpdir(), "rp1g-")); const w = (n: string, t: string) => { writeFileSync(join(d, n), t); return join(d, n); };
    expect(recordedFixedShas(join(d, "none.json"))).toBeNull();
    expect(recordedFixedShas(w("bad.json", "{"))).toBeNull();
    expect(recordedFixedShas(w("empty.json", '{"cases":[]}'))).toBeNull();
    expect(recordedFixedShas(w("nohash.json", '{"cases":[{"id":"x"}]}'))).toBeNull();
    expect(recordedFixedShas(w("ok.json", JSON.stringify({ cases: [{ fixed_sha256: "ab".repeat(32) }] })))).toEqual(["ab".repeat(32)]);
  });
});
