import { describe, expect, it } from "vitest";
import { build, ExclusionError, hashProject, identities, OVERRIDES, projectOf, rowProjects, SALT, type Override } from "./rp2-exclusions.js";
import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

describe("RP-2 exclusions", () => {
  it("extracts lowercase owner/repo from a field, a URL or free text", () => {
    expect(projectOf("Foo/Bar")).toBe("foo/bar");
    expect(projectOf("https://github.com/Foo/Bar.git")).toBe("foo/bar");
    expect(projectOf("multisig-labs/gogopool (C4 2022-12-gogopool, H-05)")).toBe("multisig-labs/gogopool");
    expect(projectOf("no repository here")).toBeNull(); expect(projectOf(undefined)).toBeNull(); expect(projectOf(null)).toBeNull();
  });
  it("rejects version strings (digits and dots on both sides)", () => {
    expect(projectOf("4.7.1/4.7.2")).toBeNull();
    expect(projectOf("Library X revert issues (4.7.1/4.7.2)")).toBeNull();
    expect(projectOf("1/2")).toBeNull();
    expect(projectOf("v4.7.1/foo")).toBe("v4.7.1/foo"); // only digits-and-dots on BOTH sides is a version
    expect([...identities("see 4.7.1/4.7.2 and github.com/Foo/Bar")]).toEqual(["foo/bar"]);
  });
  it("hashes with the RP-2 salt, case-insensitively", () => {
    expect(hashProject("Foo/Bar")).toBe(createHash("sha256").update(SALT + "foo/bar").digest("hex"));
  });
  it("fails closed on a null or version-only row without an override", () => {
    expect(() => rowProjects("src", ["a/b", null], [])).toThrow(ExclusionError);
    expect(() => rowProjects("src", ["a/b", "fix in 4.7.1/4.7.2"], [])).toThrow(/row 1: no owner\/repo and no override/);
  });
  it("a committed override covers exactly its row, and only while the row text is unchanged", () => {
    const o: Override = { source: "src", row: 1, text_sha256: sha("fix in 4.7.1/4.7.2"), projects: ["x/y", "x/y-upgradeable"], why: "t" };
    const r = rowProjects("src", ["a/b", "fix in 4.7.1/4.7.2"], [o]);
    expect([...r.projects].sort()).toEqual(["a/b", "x/y", "x/y-upgradeable"]); expect(r.overridden).toBe(1);
    expect(() => rowProjects("src", ["a/b", "changed text"], [o])).toThrow(/override text hash differs/);
    expect(() => rowProjects("src", ["a/b"], [o])).toThrow(/out of range/);
    expect(() => rowProjects("src", ["a/b", "fix in 4.7.1/4.7.2"], [{ ...o, projects: ["4.7.1/4.7.2"] }])).toThrow(/not owner\/repo/);
  });
  it("the OpenZeppelin overrides name both the contracts and the upgradeable repository", () => {
    expect(OVERRIDES.length).toBeGreaterThan(0);
    for (const o of OVERRIDES) expect(o.projects).toEqual(["openzeppelin/openzeppelin-contracts", "openzeppelin/openzeppelin-contracts-upgradeable"]);
  });
  it("build() fails closed on a null row in the candidate file, and on an unreadable one", () => {
    const d = mkdtempSync(join(tmpdir(), "rp2-excl-"));
    const f = join(d, "candidates.json"); writeFileSync(f, JSON.stringify([{ project: "a/b" }, { project: null, repo_url: null }]));
    expect(() => build(f)).toThrow(/candidates\.json .*row 1: no owner\/repo and no override/);
    expect(() => build(join(d, "missing.json"))).toThrow(/cannot read/);
  });
});
