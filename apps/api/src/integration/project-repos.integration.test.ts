import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AcquisitionError } from "../acquisition/errors.js";
import type { CodeSearchHit, RepositoryIdentity } from "../acquisition/github-source.js";
import { verifiedRepositoriesFor } from "../bounties/enrich.js";
import { findProjectRepositories, findRepositoriesForProgrammes } from "../bounties/project-repos.js";
import { migratedTestDatabase, skipIntegration, type TestDatabase } from "./harness.js";

// Project-side repository lookup over real Postgres. GitHub is a fake: no network. Nothing is ever fetched from a bounty platform.
const field = (value: unknown) => ({ value, source: "community-board", authority: 5, observedAt: "2026-12-01T00:00:00Z", conflicts: [] });
const resolved = (name: string, url: string | null, reward = 250_000) => JSON.stringify({ projectName: field(name), officialUrl: field(url), otherUrls: field([]), maxReward: field(reward), assetTypes: field(["Smart contract"]), chains: field(["Ethereum"]) });
type Fake = { hits?: Record<string, CodeSearchHit[]>; forks?: Set<string>; missing?: Set<string>; failSearch?: boolean; searches: string[] };
const github = (f: Fake) => ({
  async getRepository(owner: string, repo: string): Promise<RepositoryIdentity> {
    const k = `${owner}/${repo}`;
    if (f.missing?.has(k)) throw new AcquisitionError("repository_not_found", "nf", false);
    return { repositoryId: 7, fullName: k, defaultBranch: "main", archived: false, fork: f.forks?.has(k) ?? false };
  },
  async searchCode(query: string): Promise<CodeSearchHit[]> {
    f.searches.push(query);
    if (f.failSearch) throw new AcquisitionError("upstream_http", "GitHub rate limit reached", true);
    return f.hits?.[query] ?? [];
  },
});
const hit = (repository: string, path: string, fork = false): CodeSearchHit => ({ repository, path, fork });

describe.skipIf(skipIntegration)("project-side repository lookup", () => {
  let db: TestDatabase;
  const owner = () => db.ownerPool ?? db.pool;
  const prog = async (key: string, name: string, url: string | null, reward?: number) => (await owner().query(
    `INSERT INTO bounty_programs (canonical_key, project_name, name_key, resolved, status, verification) VALUES ($1,$2,$3,$4::jsonb,'active','official_confirmed') RETURNING id`,
    [key, name, name.toLowerCase(), resolved(name, url, reward)])).rows[0].id as string;
  const mappings = async (id: string) => (await owner().query("SELECT repository, verification_status, confidence, discovery_method, evidence, source_url, note FROM bounty_repository_mappings WHERE bounty_program_id=$1 ORDER BY repository", [id])).rows;
  const pause = async () => undefined;
  beforeEach(async () => { db = await migratedTestDatabase(); });
  afterEach(async () => { await db?.drop(); });

  it("an Immunefi programme: the project's own SECURITY.md links the bounty page -> confirmed; a list, a fork and an audit firm are not", async () => {
    const id = await prog("immunefi:sparklend", "SparkLend", "https://immunefi.com/bug-bounty/sparklend/information");
    const f: Fake = { searches: [], forks: new Set(["copycat/sparklend-fork"]), hits: { '"immunefi.com/bug-bounty/sparklend"': [
      hit("sparkdotfi/sparklend-v1-core", "SECURITY.md"), hit("sparkdotfi/sparklend-v1-core", "test/Foo.t.sol"),
      hit("someone/awesome-bug-bounties", "README.md"), hit("copycat/sparklend-fork", "SECURITY.md", true),
      hit("sparkdotfi/sparklend-advanced", "src/Notes.sol"), hit("spearbit/sparklend-audit", "README.md"),
    ] } };
    const r = await findProjectRepositories(db.pool, { github: github(f), pause }, id);
    expect(f.searches).toEqual(['"immunefi.com/bug-bounty/sparklend"']);
    expect(r).toMatchObject({ outcome: "mapped", confirmed: ["sparkdotfi/sparklend-v1-core"] });
    expect(r.inferred.sort()).toEqual(["copycat/sparklend-fork", "someone/awesome-bug-bounties", "sparkdotfi/sparklend-advanced", "spearbit/sparklend-audit"]);
    const m = await mappings(id);
    expect(m.find((x) => x.repository === "sparkdotfi/sparklend-v1-core")).toMatchObject({ verification_status: "official_documentation", confidence: "high", discovery_method: "followed_doc",
      evidence: "SECURITY.md links immunefi.com/bug-bounty/sparklend", source_url: "https://github.com/sparkdotfi/sparklend-v1-core/blob/HEAD/SECURITY.md" });
    for (const x of m.filter((x) => x.repository !== "sparkdotfi/sparklend-v1-core")) expect(x, x.repository).toMatchObject({ verification_status: "inferred_unverified", confidence: "low" });
    // only the confirmed repository may enter research automatically
    expect(await verifiedRepositoriesFor(db.pool, id)).toEqual(["sparkdotfi/sparklend-v1-core"]);
  });

  it("an official link that is a file in a GitHub repository maps that repository, with no search", async () => {
    const id = await prog("x:squads", "Squads", "https://github.com/Squads-Protocol/v4/blob/HEAD/SECURITY.md");
    const f: Fake = { searches: [] };
    const r = await findProjectRepositories(db.pool, { github: github(f), pause }, id);
    expect(r).toMatchObject({ outcome: "mapped", confirmed: ["squads-protocol/v4"], needle: null });
    expect(f.searches).toEqual([]);
    expect((await mappings(id))[0]).toMatchObject({ verification_status: "official_documentation", note: "the programme's official link is a file in this repository" });
  });

  it("nothing found records nothing; a GitHub failure records nothing and says deferred; a vanished repository is skipped", async () => {
    const a = await prog("immunefi:alpha", "Alpha", "https://immunefi.com/bug-bounty/alpha/information");
    expect((await findProjectRepositories(db.pool, { github: github({ searches: [] }), pause }, a)).outcome).toBe("nothing_found");
    const d = await findProjectRepositories(db.pool, { github: github({ searches: [], failSearch: true }), pause }, a);
    expect(d.outcome).toBe("deferred"); expect(d.error).toContain("rate limit");
    const gone = await findProjectRepositories(db.pool, { github: github({ searches: [], missing: new Set(["alphadao/alpha-core"]), hits: { '"immunefi.com/bug-bounty/alpha"': [hit("alphadao/alpha-core", "SECURITY.md")] } }), pause }, a);
    expect(gone.outcome).toBe("nothing_found");
    expect(await mappings(a)).toEqual([]);
  });

  it("never downgrades a repository that is already confirmed", async () => {
    const id = await prog("immunefi:beta", "Beta", "https://immunefi.com/bug-bounty/beta/information");
    await owner().query(`INSERT INTO bounty_repository_mappings (bounty_program_id, repository, source_url, evidence, discovery_method, verification_status, confidence) VALUES ($1,'betadao/random-name','https://example.org','owner','manual','officially_confirmed','high')`, [id]);
    await findProjectRepositories(db.pool, { github: github({ searches: [], hits: { '"immunefi.com/bug-bounty/beta"': [hit("betadao/random-name", "src/x.sol")] } }), pause }, id);
    expect((await mappings(id))[0]).toMatchObject({ repository: "betadao/random-name", verification_status: "officially_confirmed", discovery_method: "manual" });
  });

  it("a pass takes unmapped Immunefi / Cantina / own-page programmes by reward, skips Sherlock and already mapped ones, and stops at the limit", async () => {
    const big = await prog("immunefi:big", "Bigproto", "https://immunefi.com/bug-bounty/bigproto/information", 900_000);
    await prog("immunefi:small", "Smallproto", "https://immunefi.com/bug-bounty/smallproto/information", 10_000);
    await prog("sherlock:5", "Sher", "https://audits.sherlock.xyz/bug-bounties/5", 950_000);
    const done = await prog("immunefi:done", "Doneproto", "https://immunefi.com/bug-bounty/doneproto/information", 990_000);
    await owner().query(`INSERT INTO bounty_repository_mappings (bounty_program_id, repository, source_url, evidence, discovery_method, verification_status, confidence) VALUES ($1,'done/doneproto','https://example.org','e','manual','officially_confirmed','high')`, [done]);
    const f: Fake = { searches: [], hits: { '"immunefi.com/bug-bounty/bigproto"': [hit("bigproto/bigproto-contracts", "README.md")] } };
    const r = await findRepositoriesForProgrammes(db.pool, { github: github(f), pause, now: () => new Date(0) }, { maxProgrammes: 1 });
    expect(r).toMatchObject({ attempted: 1, mapped: 1, confirmed_repositories: 1 });
    expect(f.searches).toEqual(['"immunefi.com/bug-bounty/bigproto"']);
    expect(await verifiedRepositoriesFor(db.pool, big)).toEqual(["bigproto/bigproto-contracts"]);
  });
});
