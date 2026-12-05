import { describe, expect, it } from "vitest";
import { toolsImageId } from "./tools-image.js";

const m = (name: string, sha256: string) => ({ name, version: "1", sha256, kind: "file" as const, checksum_source: "published" });
describe("toolsImageId", () => {
  it("is the same for the same verified artifacts in any order, and changes when an artifact or the lock changes", () => {
    const a = toolsImageId({ lockSha256: "l", manifest: [m("solc-0.8.28", "a"), m("slither", "b")] });
    expect(toolsImageId({ lockSha256: "l", manifest: [m("slither", "b"), m("solc-0.8.28", "a")] })).toBe(a);
    expect(toolsImageId({ lockSha256: "l", manifest: [m("slither", "c"), m("solc-0.8.28", "a")] })).not.toBe(a);
    expect(toolsImageId({ lockSha256: "k", manifest: [m("slither", "b"), m("solc-0.8.28", "a")] })).not.toBe(a);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });
});
