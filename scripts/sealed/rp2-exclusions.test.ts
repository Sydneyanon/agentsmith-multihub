import { describe, expect, it } from "vitest";
import { hashProject, projectOf, SALT } from "./rp2-exclusions.js";
import { createHash } from "node:crypto";

describe("RP-2 exclusions", () => {
  it("extracts lowercase owner/repo from a field, a URL or free text", () => {
    expect(projectOf("Foo/Bar")).toBe("foo/bar");
    expect(projectOf("https://github.com/Foo/Bar.git")).toBe("foo/bar");
    expect(projectOf("multisig-labs/gogopool (C4 2022-12-gogopool, H-05)")).toBe("multisig-labs/gogopool");
    expect(projectOf("no repository here")).toBeNull(); expect(projectOf(undefined)).toBeNull();
  });
  it("hashes with the RP-2 salt, case-insensitively", () => {
    expect(hashProject("Foo/Bar")).toBe(createHash("sha256").update(SALT + "foo/bar").digest("hex"));
  });
});
