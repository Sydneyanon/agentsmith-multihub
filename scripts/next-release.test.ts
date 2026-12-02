import { execFileSync, spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** The next release's migration list (deploy/next-release.json) and the image build's selection from it (scripts/hub-image.sh plan). */
const plan = JSON.parse(readFileSync("deploy/next-release.json", "utf8")) as { migrations: string[] };
const release = JSON.parse(readFileSync("deploy/release.json", "utf8")) as { candidate: { migrations: string[] } };
const files = readdirSync("db/migrations").filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort();

describe("next release migrations", () => {
  it("ship everything the current candidate ships; 0008 stays out; every listed migration exists; the 2026-11-29 release's 0017 and 0049 are recorded with their rollbacks", () => {
    expect(plan.migrations).not.toContain("0008");
    for (const m of release.candidate.migrations) expect(plan.migrations).toContain(m);
    for (const m of plan.migrations) expect(files.some((f) => f.startsWith(`${m}_`))).toBe(true);
    // release 5c12ebe (2026-11-29, deploy/release.json) applied 0017 and 0049 to production: both are in the candidate and have rollbacks
    for (const m of ["0017", "0049"]) { expect(release.candidate.migrations).toContain(m); expect(plan.migrations).toContain(m); }
    expect(readdirSync("db/rollbacks")).toEqual(expect.arrayContaining(["0017_bounty_project_announced.rollback.sql", "0049_council.rollback.sql"]));
  });
  it("the image build selects exactly that list from the committed tree (hub-image.sh plan), and refuses a plan mixed with the variables", () => {
    const head = execFileSync("git", ["ls-tree", "--name-only", "HEAD", "db/migrations/"], { encoding: "utf8" });
    const committed = files.filter((f) => head.includes(f));
    const out = execFileSync("bash", ["scripts/hub-image.sh", "plan"], { encoding: "utf8", env: { ...process.env, HUB_RELEASE_PLAN: "deploy/next-release.json", HUB_RELEASE_LAST_MIGRATION: "", HUB_RELEASE_EXTRA_MIGRATIONS: "" } });
    const shipped = /shipped: (.*)/.exec(out)![1]!.split(" ");
    expect(shipped).toEqual(committed.filter((f) => plan.migrations.includes(f.slice(0, 4))));
    if (committed.some((f) => f.startsWith("0017_"))) expect(shipped).toContain("0017_bounty_project_announced.sql");
    expect(out).toMatch(/excluded: 0008_discovery\.sql/);
    const mixed = spawnSync("bash", ["scripts/hub-image.sh", "plan"], { encoding: "utf8", env: { ...process.env, HUB_RELEASE_PLAN: "deploy/next-release.json", HUB_RELEASE_LAST_MIGRATION: "0007" } });
    expect(mixed.status).toBe(1); expect(mixed.stdout).toMatch(/not both/);
    const none = spawnSync("bash", ["scripts/hub-image.sh", "plan"], { encoding: "utf8", env: { ...process.env, HUB_RELEASE_PLAN: "", HUB_RELEASE_LAST_MIGRATION: "", HUB_RELEASE_EXTRA_MIGRATIONS: "" } });
    expect(none.status).toBe(1); expect(none.stderr).toMatch(/set HUB_RELEASE_LAST_MIGRATION/);
  });
});
