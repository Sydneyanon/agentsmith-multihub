import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

// Grok b06039ef #30: the shell page carries the build commit, so post-deploy-check proves a release by content.
const ROOT = join(__dirname, "../../..");
const dirs: string[] = [];
const build = (env: Record<string, string>) => {
  const d = mkdtempSync(join(tmpdir(), "copy-web-")); dirs.push(d);
  cpSync(join(ROOT, "apps/web/public"), join(d, "apps/web/public"), { recursive: true }); cpSync(join(ROOT, "scripts/copy-web.mjs"), join(d, "scripts/copy-web.mjs"));
  execFileSync("node", ["scripts/copy-web.mjs"], { cwd: d, env: { PATH: process.env.PATH ?? "", ...env } });
  return readFileSync(join(d, "dist/web/index.html"), "utf8");
};
afterAll(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });

describe("build commit in the shell page", () => {
  const SHA = "0123456789abcdef0123456789abcdef01234567";
  it("the source page holds the placeholder exactly once", () => {
    expect(readFileSync(join(ROOT, "apps/web/public/index.html"), "utf8").split('<meta name="agentsmith-build" content="unbuilt">').length).toBe(2);
  });
  it("copy-web writes the commit given in HUB_BUILD_COMMIT, and the rest of the page is unchanged", () => {
    const out = build({ HUB_BUILD_COMMIT: SHA });
    expect(out).toContain(`<meta name="agentsmith-build" content="${SHA}">`);
    expect(out.replace(SHA, "unbuilt")).toBe(readFileSync(join(ROOT, "apps/web/public/index.html"), "utf8"));
  });
  it("anything but a 40-hex sha, or no commit, stays unbuilt (no injection)", () => {
    for (const bad of ["", "abc", `${SHA}"><script>`, SHA.toUpperCase()]) expect(build({ HUB_BUILD_COMMIT: bad })).toContain('<meta name="agentsmith-build" content="unbuilt">');
    expect(build({})).toContain('content="unbuilt"');
  });
});
