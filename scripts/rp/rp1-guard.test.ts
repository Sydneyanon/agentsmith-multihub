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
