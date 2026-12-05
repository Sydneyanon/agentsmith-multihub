/**
 * Rule agentsmith-n12-heldout/2 v1.1 builder (eval/brief/N-12/split-rule-2-v1.1.md, amendments 1 and 2). Revision 2 after Grok
 * b06039ef #7 (B1-B8) and TSK decision 19. PROPOSAL for Grok's review; not run.
 *
 * Applies steps 3, 4, 6, 7, 8 and 9 in code and prints COUNTS ONLY (no project, finding or file name):
 *   3/4  every exclusion source is read, fail-closed: a missing or unreadable source stops the build, never "no exclusions". The two
 *        hash files must have their pinned sha256 (sealed sets: amendment 1; the development pool: amendment 2, TSK #19). The
 *        development pool itself is never read: only its salted-hash file. Each candidate is counted under EVERY source that matches it (B7). The 919 DeFiHackLabs entries are also
 *        matched by title tokens (B6, over-inclusive).
 *   6    a pair is verified when both versions come from a local clone at the named commits and match their recorded sha256, the fix is
 *        confirmed (fix commit, or a report with a URL), the two versions differ, the fixed commit descends from the vulnerable one and
 *        the labelled function's text differs between them (B2); plus the step-5 fields: class reentrancy or signature-replay (alias
 *        signature), severity high/medium/critical, the finding or report URL on an allowed audit host and path (B3), Solidity.
 *   7    every verified pair of an eligible project goes to held-out; at most 2 per project, ranked by sha256(RULE + ":" + pair id).
 *   8    the search budget: at most 60 examined candidates (fail closed above), --first-candidate-at required (B4).
 *   9    pairs and label records (recursively key-sorted, B1) are written ONLY to --heldout (outside the repository; refused if it already
 *        holds pairs/, B5); the repository gets eval/brief/N-12/heldout-2-manifest.json (manifestOf, the same self-hash readiness G2
 *        recomputes, B8).
 *
 *   npx tsx scripts/calibration/pairs-2.ts <candidates.json> --clones <dir> --heldout <dir> --q017-candidates <file> --grok-pass <seq>
 *     --first-candidate-at <ISO time>
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { projectOf, type Candidate } from "./pairs.js";

export const RULE = "agentsmith-n12-heldout/2";
export const SEALED_FILE = "eval/brief/N-12/sealed-projects-sha256.json";
export const SEALED_PIN = "a841e7bf0a1a2c8bcf917257f1dfc21154a04bda7601631da96a2ba8c6620b54";
export const SEALED_SALT = "agentsmith-n12-sealed:";
/** TSK #19: the development pool as salted hashes (scripts/sealed/dev-pool-hashes.ts); pinned in amendment 2 after its one run */
export const DEV_POOL_FILE = "eval/brief/N-12/dev-pool-projects-sha256.json";
export const DEV_POOL_PIN = "61e152a545f3217da6ddf888222efa91c7ffe8c77f04243a5710249ed23e91e7"; // amendment 2 (Grok b06039ef #19 custody PASS); empty = the builder refuses
export const DEV_POOL_SALT = "agentsmith-n12-devpool:";
export const PER_PROJECT = 2;
/** a file at a commit, or null. An empty or malformed commit or path is refused before git runs (Grok b06039ef #39: two empty candidates
 *  reached `git show :`); git's own stderr is not passed through. */
export const validRevision = (commit: unknown, path: unknown): boolean =>
  typeof commit === "string" && /^[0-9a-f]{7,64}$/i.test(commit) && typeof path === "string" && path.length > 0 && !path.startsWith("-") && !path.startsWith("/") && !path.includes(":");
export function gitShow(dir: string, commit: string, path: string): Buffer | null {
  if (!validRevision(commit, path)) return null;
  try { return execFileSync("git", ["-C", dir, "show", `${commit}:${path}`], { maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "ignore"] }); } catch { return null; }
}
export const MAX_EXAMINED = 60;
export const WINDOW_HOURS = 4;
export const CLASSES = new Map([["reentrancy", "reentrancy"], ["signature-replay", "signature-replay"], ["signature", "signature-replay"]]);
export const SEVERITIES = new Set(["critical", "high", "medium"]);
/** B3: allowed audit hosts and paths, anchored at the start of the finding or report URL */
export const SOURCE_URL = /^https?:\/\/(?:www\.)?(?:code4rena\.com\/|github\.com\/code-423n4\/|audits\.sherlock\.xyz\/|github\.com\/sherlock-audit\/|cantina\.xyz\/|github\.com\/spearbit\/|blog\.openzeppelin\.com\/|github\.com\/trailofbits\/publications\/|diligence\.consensys\.io\/|consensys\.io\/diligence\/|github\.com\/Cyfrin\/audit-reports\/|github\.com\/[^/]+\/[^/]+\/security\/advisories\/GHSA-|github\.com\/advisories\/GHSA-)/i;
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");

export type Candidate2 = Candidate & { source_url?: string };

/** B1: JSON with object keys sorted at EVERY level (an array replacer would drop every nested key not named at the top) */
export function canonical(o: unknown): string {
  const sort = (v: unknown): unknown => Array.isArray(v) ? v.map(sort) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, sort((v as Record<string, unknown>)[k])])) : v;
  return JSON.stringify(sort(o));
}

/** B8: the manifest and its self-hash, exactly as readiness G2 recomputes it (sha256 of JSON.stringify of the body, manifest_sha256 last) */
export function manifestOf<B extends object>(body: B): B & { manifest_sha256: string } { return { ...body, manifest_sha256: sha(JSON.stringify(body)) }; }

/** owner/repo identities named in a text: GitHub URLs and bare owner/repo tokens, lowercased (over-inclusive by design) */
export function identities(text: string): Set<string> {
  const SEG = "[A-Za-z0-9][A-Za-z0-9_.-]{0,99}"; const out = new Set<string>();
  for (const m of text.matchAll(new RegExp(`github\\.com[/:](${SEG})/(${SEG}?)(?:\\.git)?(?=[/\\s"'#?)\\]]|$)`, "g"))) out.add(`${m[1]}/${m[2]}`.toLowerCase());
  for (const m of text.matchAll(new RegExp(`(?<![\\w./:-])(${SEG})/(${SEG})(?![\\w/-])`, "g"))) out.add(`${m[1]}/${m[2]}`.replace(/\.git$/, "").toLowerCase());
  return out;
}

/** a name-token reservation matches a project when the token is a whole word of owner or repository */
export const tokenMatches = (project: string, token: string) => new RegExp(`(^|[^a-z0-9])${token.toLowerCase().replace(/[^a-z0-9]/g, "")}([^a-z0-9]|$)`).test(project);

/** B6: generic words that name no project; every other owner or repository token (whole, and its parts of 4+ letters) is matched */
export const TITLE_STOP = new Set(["contracts", "contract", "core", "protocol", "protocols", "smart", "solidity", "audit", "audits", "main", "token", "tokens", "vault", "vaults", "finance", "defi", "labs", "network", "lending", "swap", "exchange", "bridge", "staking", "governance", "monorepo", "public", "periphery", "v1", "v2", "v3", "v4", "src", "evm", "chain", "markets", "market", "money", "dao", "xyz", "io", "app"]);
export function titleTokens(project: string): string[] {
  const [owner = "", repo = ""] = project.toLowerCase().split("/");
  const whole = [owner, repo].map((t) => t.replace(/[^a-z0-9]+/g, " ").trim()).filter((t) => t && !TITLE_STOP.has(t));
  const parts = [owner, repo].flatMap((t) => t.split(/[^a-z0-9]+/)).filter((t) => t.length >= 4 && !TITLE_STOP.has(t));
  return [...new Set([...whole, ...parts])];
}
export function titleHit(project: string, titles: readonly string[]): boolean {
  const toks = titleTokens(project); if (!toks.length) return false;
  const res = toks.map((t) => new RegExp(`(^|[^a-z0-9])${t.replace(/ /g, "[^a-z0-9]*")}([^a-z0-9]|$)`));
  return titles.some((ti) => { const s = ti.toLowerCase(); return res.some((r) => r.test(s)); });
}

/** rank and cap: at most PER_PROJECT verified pairs per project, by sha256(RULE:id) ascending */
export function assign<T extends { id: string; project: string }>(pairs: readonly T[]): T[] {
  const by = new Map<string, T[]>(); for (const p of pairs) by.set(p.project, [...(by.get(p.project) ?? []), p]);
  return [...by.values()].flatMap((xs) => [...xs].sort((a, b) => (sha(`${RULE}:${a.id}`) < sha(`${RULE}:${b.id}`) ? -1 : 1)).slice(0, PER_PROJECT));
}

/** step-5 field checks (the search applied them; the builder re-checks what it can). B3: the source is the finding or report URL only. */
export function step5Problems(c: Candidate2): string[] {
  return [
    !CLASSES.has(c.class) && "class not in rule /2",
    !SEVERITIES.has((c.severity ?? "").toLowerCase()) && "severity not high/medium/critical",
    ![c.finding_url, c.source_url].some((u) => typeof u === "string" && SOURCE_URL.test(u.trim())) && "finding or report URL not on an allowed audit host",
    !/\.sol$/.test(c.path ?? "") && "not Solidity",
  ].filter((x): x is string => !!x);
}

/** the text of every function with this name (overloads joined), by brace matching; "" when absent */
export function functionText(src: string, name: string): string {
  if (!/^[A-Za-z_]\w*$/.test(name)) return "";
  const out: string[] = []; const re = new RegExp(`function\\s+${name}\\s*\\(`, "g");
  for (const m of src.matchAll(re)) {
    const open = src.indexOf("{", m.index!); const semi = src.indexOf(";", m.index!);
    if (open < 0 || (semi >= 0 && semi < open)) { out.push(src.slice(m.index!, semi + 1)); continue; }
    let depth = 0; let end = src.length;
    for (let i = open; i < src.length; i++) { if (src[i] === "{") depth++; else if (src[i] === "}" && --depth === 0) { end = i + 1; break; } }
    out.push(src.slice(m.index!, end));
  }
  return out.join("\n");
}

/** B2: the fix is real at the labelled function. `isAncestor(a, b)` answers git merge-base --is-ancestor a b. */
export function fixProblems(c: Candidate2, v: Buffer | null, f: Buffer | null, isAncestor: (a: string, b: string) => boolean): string[] {
  if (!v || !f) return [];
  const fn = (c.location as { function?: string } | undefined)?.function ?? "";
  const tv = functionText(v.toString("utf8"), fn), tf = functionText(f.toString("utf8"), fn);
  return [
    c.vulnerable_sha256 === c.fixed_sha256 && "vulnerable and fixed sha256 are equal",
    c.vulnerable_commit === c.fixed_commit && "vulnerable and fixed commits are equal",
    c.vulnerable_commit !== c.fixed_commit && !isAncestor(c.vulnerable_commit, c.fixed_commit) && "the fix commit does not descend from the vulnerable commit",
    !fn && "no labelled function",
    fn && !tv && "labelled function not in the vulnerable version",
    fn && tv && tv === tf && "labelled function unchanged by the fix",
  ].filter((x): x is string => !!x);
}

/** B4: the step-8 budget, and B5: a held-out directory that already holds pairs */
export function preflight(examined: number, firstAt: string | undefined, heldoutHasPairs: boolean): string | null {
  if (examined > MAX_EXAMINED) return `more than ${MAX_EXAMINED} examined candidates`;
  if (!firstAt || Number.isNaN(Date.parse(firstAt))) return "--first-candidate-at is required (an ISO time)";
  if (heldoutHasPairs) return "--heldout already holds pairs/";
  return null;
}

/** B7: every source that matches a project (a candidate counts under each) */
export function exclusions(project: string, sources: ReadonlyArray<readonly [string, ReadonlySet<string>]>, tokens: readonly string[], hashSets: ReadonlyArray<readonly [string, string, ReadonlySet<string>]>, dhlTitles: readonly string[]): string[] {
  return [
    ...sources.filter(([, set]) => set.has(project)).map(([label]) => label),
    ...(tokens.some((t) => tokenMatches(project, t)) ? ["eval/reserved-sources.json (name tokens)"] : []),
    ...hashSets.filter(([, salt, set]) => set.has(sha(salt + project))).map(([label]) => label),
    ...(titleHit(project, dhlTitles) ? ["library DeFiHackLabs titles (tokens)"] : []),
  ];
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  const fail = (m: string): never => { console.error(`[pairs-2] stopped: ${m}`); process.exit(2); };
  try {
    const a = process.argv.slice(2); const opt = (k: string) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : undefined; };
    const [candPath] = a; const clones = opt("--clones"), heldoutDir = opt("--heldout"), q017 = opt("--q017-candidates"), grokPass = opt("--grok-pass");
    if (!candPath || !clones || !heldoutDir || !q017 || !grokPass) fail("usage: pairs-2.ts <candidates.json> --clones <dir> --heldout <dir> --q017-candidates <file> --grok-pass <seq> --first-candidate-at <ISO>");
    const ROOT = resolve(new URL("../..", import.meta.url).pathname);
    if (resolve(heldoutDir!).startsWith(`${ROOT}/`) || resolve(candPath!).startsWith(`${ROOT}/`)) fail("--heldout and the candidate file must be outside the repository");
    if (existsSync(join(ROOT, "eval/brief/N-12/heldout-2-manifest.json"))) fail("heldout-2-manifest.json exists: the slice is sealed once");
    if (!DEV_POOL_PIN) fail("the development-pool hash file is not pinned (amendment 2)");
    const must = (p: string, label: string): string => { try { return readFileSync(p, "utf8"); } catch { return fail(`cannot read exclusion source ${label}`); } };

    // ---- step 3 / 4: exclusion sources, fail-closed, counts only
    const pinned = (file: string, pin: string, label: string) => { const t = must(join(ROOT, file), file); if (sha(t) !== pin) fail(`${label} sha256 differs from the pin`); const j = JSON.parse(t) as { sha256: string[]; count: number }; if (!Array.isArray(j.sha256) || j.sha256.length !== j.count || j.count === 0) fail(`${label} is malformed`); return new Set(j.sha256); };
    const hashSets = [["sealed sets (hash)", SEALED_SALT, pinned(SEALED_FILE, SEALED_PIN, "sealed-projects")], ["development pool (hash, TSK #19)", DEV_POOL_SALT, pinned(DEV_POOL_FILE, DEV_POOL_PIN, "dev-pool-projects")]] as const;
    const sources: Array<[string, Set<string>]> = [];
    const add = (label: string, text: string) => sources.push([label, identities(text)]);
    add("eval/library-used.json", must(join(ROOT, "eval/library-used.json"), "eval/library-used.json"));
    add("eval/exposure.json", must(join(ROOT, "eval/exposure.json"), "eval/exposure.json"));
    const entriesTxt = must(join(ROOT, "library/records/entries.json"), "library/records/entries.json");
    add("library/records/entries.json", entriesTxt);
    const dhlTitles = (JSON.parse(entriesTxt) as { entries: Array<{ source: string; title: string }> }).entries.filter((e) => e.source === "defihacklabs").map((e) => e.title);
    if (dhlTitles.length === 0) fail("no DeFiHackLabs titles in library/records/entries.json");
    add("eval/brief/Q-017/dev-pairs.json", must(join(ROOT, "eval/brief/Q-017/dev-pairs.json"), "dev-pairs.json"));
    add("Q-017 candidates (outside the repository)", must(q017!, "the Q-017 candidate file"));
    add("eval/brief/Q-017/candidates-rejected.json", must(join(ROOT, "eval/brief/Q-017/candidates-rejected.json"), "candidates-rejected.json"));
    const reserved = JSON.parse(must(join(ROOT, "eval/reserved-sources.json"), "eval/reserved-sources.json")) as { reservations: Array<{ kind: string; match: string[] }> };
    sources.push(["eval/reserved-sources.json (repositories)", new Set(reserved.reservations.filter((r) => r.kind === "repository").flatMap((r) => r.match.map((m) => m.toLowerCase())))]);
    const tokens = reserved.reservations.filter((r) => r.kind === "name-token").flatMap((r) => r.match);
    add("eval/blind-exclusions.json", must(join(ROOT, "eval/blind-exclusions.json"), "eval/blind-exclusions.json"));
    const huntDir = join(ROOT, "eval/hunting"); if (!existsSync(huntDir)) fail("cannot read eval/hunting");
    const walk = (d: string): string[] => readdirSync(d).flatMap((e) => { const p = join(d, e); return statSync(p).isDirectory() ? walk(p) : [p]; });
    add("eval/hunting/*", walk(huntDir).map((p) => must(p, "eval/hunting file")).join("\n"));

    // ---- candidates, budget (step 8) and step 6 verification
    const cands = JSON.parse(must(candPath!, "the /2 candidate file")) as Candidate2[];
    const firstAt = opt("--first-candidate-at");
    const pre = preflight(cands.length, firstAt, existsSync(join(heldoutDir!, "pairs"))); if (pre) fail(pre);
    const cloneOf = new Map<string, string>();
    for (const d of readdirSync(clones!)) { try { const u = execFileSync("git", ["-C", join(clones!, d), "remote", "get-url", "origin"], { encoding: "utf8" }).trim(); cloneOf.set(projectOf({ repo_url: u }), join(clones!, d)); } catch { /* not a clone */ } }
    const show = gitShow;
    const ancestor = (dir: string) => (x: string, y: string) => { try { execFileSync("git", ["-C", dir, "merge-base", "--is-ancestor", x, y]); return true; } catch { return false; } };
    const excludedBy = new Map<string, number>();
    const rows = cands.map((c) => {
      const project = projectOf(c); const ex = exclusions(project, sources, tokens, hashSets, dhlTitles); for (const l of ex) excludedBy.set(l, (excludedBy.get(l) ?? 0) + 1);
      const dir = cloneOf.get(project); const v = dir ? show(dir, c.vulnerable_commit, c.path) : null; const f = dir ? show(dir, c.fixed_commit, c.path) : null;
      const problems = [
        ...step5Problems(c), !dir && "no clone", !v && "vulnerable version not found", !f && "fixed version not found",
        v && sha(v) !== c.vulnerable_sha256 && "vulnerable sha256 differs", f && sha(f) !== c.fixed_sha256 && "fixed sha256 differs",
        !c.fixed_commit && "no fix commit", !(c.confirmation?.includes("fix-commit") || (c.confirmation?.includes("report") && /https?:\/\//.test(c.confirmation_urls ?? ""))) && "fix not confirmed",
        ...(dir ? fixProblems(c, v, f, ancestor(dir)) : []),
      ].filter((x): x is string => !!x);
      return { id: c.id, project, cls: CLASSES.get(c.class) ?? c.class, c, v, f, excluded: ex, verified: problems.length === 0, problems };
    });
    const eligible = rows.filter((r) => r.excluded.length === 0 && r.verified);
    const chosen = assign(eligible);

    // ---- step 9: seal outside the repository; manifest in the repository
    mkdirSync(heldoutDir!, { recursive: true });
    const pairs = chosen.map((r) => {
      const dir = join(heldoutDir!, "pairs", r.id); mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "vulnerable.sol"), r.v!); writeFileSync(join(dir, "fixed.sol"), r.f!);
      const label = canonical({ id: r.id, project: r.project, class: r.cls, title: r.c.title, severity: r.c.severity, location: r.c.location,
        provenance: { repository: r.c.repo_url, path: r.c.path, vulnerable_commit: r.c.vulnerable_commit, fixed_commit: r.c.fixed_commit, licence: r.c.licence, pragma: r.c.pragma, retrieved: r.c.retrieved },
        confirmation: { levels: r.c.confirmation, finding: r.c.finding_url, fix: r.c.fix_url, urls: r.c.confirmation_urls }, vulnerable_sha256: r.c.vulnerable_sha256, fixed_sha256: r.c.fixed_sha256 });
      writeFileSync(join(dir, "label.json"), label);
      return { vulnerable_sha256: sha(r.v!), fixed_sha256: sha(r.f!), label_sha256: sha(label), class: r.cls, project: r.project };
    }).sort((x, y) => (x.label_sha256 < y.label_sha256 ? -1 : 1));
    const byClass: Record<string, number> = {}; const projByClass: Record<string, number> = {};
    for (const c of ["reentrancy", "signature-replay"]) { const xs = pairs.filter((p) => p.class === c); byClass[c] = xs.length; projByClass[c] = new Set(xs.map((p) => p.project)).size; }
    const body = {
      schema: "agentsmith-real-pairs/1/heldout-manifest", rule: RULE, rule_version: "1.1 + amendments 1 and 2", sealed: true,
      pairs: pairs.map(({ class: _c, project: _p, ...x }) => x),
      counts: { pairs: pairs.length, projects: new Set(pairs.map((p) => p.project)).size, by_class: byClass, projects_by_class: projByClass, insufficient: Object.entries(byClass).filter(([, n]) => n < 3).map(([k]) => k) },
      notes: { grok_pass_seq_v1_1: grokPass, first_candidate_at: firstAt, built_at: new Date().toISOString(), budget: { examined: cands.length, max_examined: MAX_EXAMINED, window_hours: WINDOW_HOURS },
        sealed_projects_sha256: SEALED_PIN, dev_pool_projects_sha256: DEV_POOL_PIN,
        library_titles: "DeFiHackLabs entries name incidents by title; projects are matched against them by owner and repository tokens (over-inclusive, generic words skipped)",
        label: "fully held out from the detector author; the search agent shares the author's model family (custody check by Grok before H)" },
    };
    const manifest = manifestOf(body);
    const txt = `${JSON.stringify(manifest, null, 1)}\n`;
    writeFileSync(join(ROOT, "eval/brief/N-12/heldout-2-manifest.json"), txt); writeFileSync(join(heldoutDir!, "heldout-2-manifest.json"), txt);
    writeFileSync(join(heldoutDir!, "rejected.json"), JSON.stringify(rows.filter((r) => !chosen.includes(r)).map((r) => ({ id: r.id, excluded: r.excluded, problems: r.problems })), null, 1));

    const labels = [...sources.map(([l]) => l), "eval/reserved-sources.json (name tokens)", ...hashSets.map(([l]) => l), "library DeFiHackLabs titles (tokens)"];
    for (const label of labels) console.log(`[pairs-2] matched by ${label} (all matches; a candidate may count under several): ${excludedBy.get(label) ?? 0}`);
    console.log(`[pairs-2] candidates ${rows.length}; excluded ${rows.filter((r) => r.excluded.length).length}; verified ${rows.filter((r) => r.verified).length}; eligible ${eligible.length}; held-out ${pairs.length} (reentrancy ${byClass.reentrancy}, signature-replay ${byClass["signature-replay"]}) from ${body.counts.projects} projects; insufficient ${body.counts.insufficient.join(", ") || "none"}`);
    console.log(`[pairs-2] manifest sha256 ${sha(txt)}; pairs written outside the repository only`);
  } catch { console.error("[pairs-2] stopped: builder error"); process.exit(1); }
}
