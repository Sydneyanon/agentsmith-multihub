/**
 * Project-side repository lookup. For a programme that has no verified repository and whose platform page AgentSmith may not read
 * (Immunefi, Cantina) or that has no platform at all (a project paying directly), the repository is found from the PROJECT's side:
 *
 *  1. The official link is itself a file in a GitHub repository (github.com/<owner>/<repo>/.../SECURITY.md): that repository.
 *  2. GitHub code search for the bounty page's own address (e.g. "immunefi.com/bug-bounty/<slug>"): a project that runs a bounty
 *     links it from its SECURITY.md or README. A repository whose own security or readme file links the bounty page, is not a fork,
 *     is not an audit firm's, and shares a name with the project is recorded as `official_documentation` (the project's own document
 *     names the programme). A hit that fails any of those is recorded `inferred_unverified`: stored, never researched automatically.
 *  3. A code link the X scout sent with an entry that has no official link: `inferred_unverified`.
 *
 * Nothing is fetched from the bounty platform. Every call is to the GitHub API. No model calls. Each mapping keeps its evidence
 * (which file linked what). Transient GitHub failures record nothing and are retried on the next pass.
 */
import type { Pool } from "pg";
import { AcquisitionError } from "../acquisition/errors.js";
import type { CodeSearchHit, RepositoryIdentity } from "../acquisition/github-source.js";
import { canonicalFromUrl, nameKey } from "./canonical.js";
import { classifyEligibility } from "./eligibility.js";
import { AUDITOR_OWNERS } from "./enrich-extract.js";
import { ENRICHABLE_PLATFORMS, todaysSlice } from "./enrich.js";
import { githubRepoFromUrl } from "./repo-resolve.js";
import type { Resolution } from "./resolve.js";

export type ProjectRepoDeps = {
  github: { getRepository(owner: string, repo: string): Promise<RepositoryIdentity>; searchCode(query: string, perPage?: number): Promise<CodeSearchHit[]> };
  now?: () => Date;
  /** pause between code searches (GitHub allows about 10 a minute); injected so tests do not wait */
  pause?: () => Promise<void>;
};
export type ProjectRepoResult = {
  programmeId: string; project: string | null; needle: string | null;
  outcome: "mapped" | "candidates_only" | "nothing_found" | "skipped" | "deferred";
  confirmed: string[]; inferred: string[]; error: string | null;
};

/** Files where a project states its own security policy or describes itself. A link elsewhere (a list, a blog post, a test) proves nothing. */
const OWN_DOC = /(^|\/)(security|readme|bug[-_ ]?bounty|bounty)(\.[a-z]+)?$|^\.github\/security(\.[a-z]+)?$|(^|\/)docs?\/[^/]*(security|bounty)[^/]*$/i;
const MAX_PER_PROGRAMME = 8;
/** the code link on the programme's newest X-scout entry (x-feed.ts stores it on the observation), if any */
const X_CODE = `(SELECT o.fields->'xEntry'->>'codeUrl' FROM bounty_observations o WHERE o.program_id = p.id AND o.source_key = 'x-scout' AND o.fields ? 'xEntry' ORDER BY o.last_observed_at DESC, o.id LIMIT 1) AS x_code`;

/** The text to search GitHub for: the bounty page's address without scheme, "www.", query, fragment or a trailing "/information" etc. */
export function bountyNeedle(officialUrl: string | null): string | null {
  if (!officialUrl) return null;
  let u: URL; try { u = new URL(officialUrl); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  if (host === "github.com" || host === "x.com" || host === "twitter.com") return null;
  const c = canonicalFromUrl(officialUrl);
  let path = u.pathname.replace(/\/+$/, "");
  if (c?.platform === "immunefi") path = path.replace(/\/(information|scope|resources)$/i, "");
  // a bare site address ("example.org") is linked from everywhere: only a page address is specific enough to search for
  if (path.split("/").filter(Boolean).length < 1 || path.length < 6) return null;
  return `${host}${path}`.toLowerCase();
}

const tokens = (s: string): string[] => nameKey(s).split("-").filter((t) => t.length >= 4);
/** Does the repository's owner or name share a word (4+ letters) with the project's name or the bounty page's slug? */
export function nameMatches(repository: string, project: string | null, needle: string | null): boolean {
  const repoKey = repository.toLowerCase().replace(/[^a-z0-9]+/g, "");
  const words = new Set([...tokens(project ?? ""), ...tokens((needle ?? "").split("/").pop() ?? "")]);
  return [...words].some((w) => repoKey.includes(w));
}

type Fields = { source_url: string; evidence: string; verification_status: "official_documentation" | "inferred_unverified"; confidence: "high" | "medium" | "low"; id: RepositoryIdentity; note: string; now: Date };
/** Never downgrades: a mapping already confirmed (by the official page, by the owner) is left as it is. */
async function record(pool: Pool, programmeId: string, repository: string, f: Fields): Promise<void> {
  await pool.query(
    `INSERT INTO bounty_repository_mappings (bounty_program_id, repository, source_url, evidence, discovery_method, verification_status, confidence, default_branch, repository_github_id, note, discovered_at, last_checked_at, last_seen_at)
       VALUES ($1,$2,$3,$4,'followed_doc',$5,$6,$7,$8,$9,$10,$10,$10)
     ON CONFLICT (bounty_program_id, repository) DO UPDATE SET
       source_url = EXCLUDED.source_url, evidence = EXCLUDED.evidence, discovery_method = EXCLUDED.discovery_method, verification_status = EXCLUDED.verification_status,
       confidence = EXCLUDED.confidence, default_branch = EXCLUDED.default_branch, repository_github_id = EXCLUDED.repository_github_id, note = EXCLUDED.note,
       last_checked_at = EXCLUDED.last_checked_at, last_seen_at = EXCLUDED.last_seen_at
     WHERE bounty_repository_mappings.verification_status NOT IN ('officially_confirmed','official_documentation') OR EXCLUDED.verification_status = 'official_documentation'`,
    [programmeId, repository, f.source_url.slice(0, 2000), f.evidence.slice(0, 500), f.verification_status, f.confidence, f.id.defaultBranch, f.id.repositoryId, f.note.slice(0, 500), f.now]);
}

const transient = (e: unknown) => !(e instanceof AcquisitionError && e.code === "repository_not_found");

/** Look up one programme's repositories from the project's side and store what was found. */
export async function findProjectRepositories(pool: Pool, deps: ProjectRepoDeps, programmeId: string): Promise<ProjectRepoResult> {
  const now = (deps.now ?? (() => new Date()))();
  const row = (await pool.query<{ project_name: string | null; resolved: Resolution["resolved"]; x_code: string | null }>(`SELECT p.project_name, p.resolved, ${X_CODE} FROM bounty_programs p WHERE p.id = $1 AND p.merged_into IS NULL`, [programmeId])).rows[0];
  const r = (row?.resolved ?? {}) as Record<string, { value?: unknown; source?: string } | undefined>;
  const officialUrl = typeof r.officialUrl?.value === "string" ? r.officialUrl.value : null;
  const project = row?.project_name ?? null;
  const needle = bountyNeedle(officialUrl);
  const out: ProjectRepoResult = { programmeId, project, needle, outcome: "skipped", confirmed: [], inferred: [], error: null };
  if (!row) return out;
  const seen = new Set<string>();
  const take = async (repository: string, confirmed: boolean, evidence: string, note: string, source: string): Promise<void> => {
    const key = repository.toLowerCase();
    if (seen.has(key) || seen.size >= MAX_PER_PROGRAMME) return;
    const [owner, repo] = repository.split("/") as [string, string];
    let id: RepositoryIdentity;
    try { id = await deps.github.getRepository(owner, repo); } catch (e) { if (transient(e)) throw e; return; }
    seen.add(key);
    const name = id.fullName.toLowerCase(); // mappings are keyed by the lower-case name everywhere (repo-resolve.ts)
    const ok = confirmed && !id.fork && !AUDITOR_OWNERS.has(owner.toLowerCase());
    await record(pool, programmeId, name, { source_url: source, evidence, verification_status: ok ? "official_documentation" : "inferred_unverified",
      confidence: ok ? (id.archived ? "medium" : "high") : "low", id, note: ok ? note : `${note}; not confirmed${id.fork ? " (a fork)" : ""}`, now });
    (ok ? out.confirmed : out.inferred).push(name);
  };
  try {
    // 1. the official link is a file in the project's own repository
    const own = officialUrl ? githubRepoFromUrl(officialUrl) : null;
    if (own && officialUrl) await take(own, true, `official link: ${officialUrl}`, "the programme's official link is a file in this repository", officialUrl);
    // 2. repositories whose own security / readme file links the bounty page
    if (needle) {
      const hits = await deps.github.searchCode(`"${needle}"`, 50);
      const byRepo = new Map<string, CodeSearchHit[]>();
      for (const h of hits) byRepo.set(h.repository, [...(byRepo.get(h.repository) ?? []), h]);
      for (const [repository, files] of byRepo) {
        const doc = files.find((f) => OWN_DOC.test(f.path));
        const named = nameMatches(repository, project, needle);
        const confirmed = !!doc && named && !files[0]!.fork;
        const why = !doc ? "the link is not in a security or readme file" : !named ? "the repository's name does not match the project" : "";
        await take(repository, confirmed, `${(doc ?? files[0]!).path} links ${needle}`, confirmed ? "the repository's own document links the programme's page" : `links the programme's page, but ${why || "it is a fork"}`,
          `https://github.com/${repository}/blob/HEAD/${(doc ?? files[0]!).path}`);
      }
    }
    // 3. a code link the scout sent with an entry that has no official link
    const scoutRepo = row.x_code ? githubRepoFromUrl(row.x_code) : null;
    if (scoutRepo && row.x_code) await take(scoutRepo, false, `code link sent by the X scout: ${row.x_code}`, "the X scout's code link", row.x_code);
  } catch (e) {
    return { ...out, outcome: out.confirmed.length ? "mapped" : "deferred", error: (e as Error).message.slice(0, 300) };
  }
  const searched = !!needle || (!!officialUrl && !!githubRepoFromUrl(officialUrl)) || !!row.x_code;
  out.outcome = out.confirmed.length ? "mapped" : out.inferred.length ? "candidates_only" : searched ? "nothing_found" : "skipped";
  return out;
}

/**
 * Which programmes a project-side pass looks at: not merged, no verified repository, NOT on a platform whose page the official-page
 * enrichment already reads, smart-contract scoped (eligible or waiting only for verification), highest reward first.
 */
export function rankProjectSideCandidates(rows: Array<{ id: string; resolved: unknown; verification: string | null; x_code?: string | null }>): string[] {
  const scored = rows.flatMap((row) => {
    const resolved = (row.resolved ?? {}) as Resolution["resolved"];
    const tier = classifyEligibility({ resolved, verification: row.verification ?? "unverified" } as Resolution).tier;
    if (tier !== "eligible" && tier !== "needs_verification") return [];
    const f = resolved as Record<string, { value?: unknown }>;
    const url = typeof f.officialUrl?.value === "string" ? f.officialUrl.value : null;
    const platform = canonicalFromUrl(url)?.platform;
    if (platform && ENRICHABLE_PLATFORMS.has(platform)) return [];
    if (!bountyNeedle(url) && !(url && githubRepoFromUrl(url)) && !row.x_code) return [];
    return [{ id: row.id, reward: Number(f.maxReward?.value ?? 0) || 0 }];
  });
  scored.sort((a, b) => b.reward - a.reward || a.id.localeCompare(b.id));
  return scored.map((s) => s.id);
}

/** One project-side pass over at most `maxProgrammes` programmes: today's window of the ranked list (todaysSlice), so the whole list is covered. */
export async function findRepositoriesForProgrammes(pool: Pool, deps: ProjectRepoDeps, opts: { maxProgrammes?: number } = {}): Promise<{ attempted: number; mapped: number; confirmed_repositories: number; results: ProjectRepoResult[] }> {
  const all = (await pool.query<{ id: string; resolved: unknown; verification: string | null; x_code: string | null }>(
    `SELECT p.id, p.resolved, p.verification, ${X_CODE} FROM bounty_programs p
      WHERE p.merged_into IS NULL
        AND NOT EXISTS (SELECT 1 FROM bounty_repository_mappings m WHERE m.bounty_program_id = p.id AND m.verification_status IN ('officially_confirmed','official_documentation'))`)).rows;
  const ids = todaysSlice(rankProjectSideCandidates(all), opts.maxProgrammes ?? 25, (deps.now ?? (() => new Date()))());
  const results: ProjectRepoResult[] = []; let mapped = 0, repos = 0;
  for (const [i, id] of ids.entries()) {
    if (i > 0) await (deps.pause ?? (() => new Promise<void>((res) => setTimeout(res, 7000))))();
    const r = await findProjectRepositories(pool, deps, id);
    results.push(r);
    if (r.outcome === "mapped") { mapped += 1; repos += r.confirmed.length; }
  }
  return { attempted: ids.length, mapped, confirmed_repositories: repos, results };
}
