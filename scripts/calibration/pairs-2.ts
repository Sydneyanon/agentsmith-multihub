/**
 * Rule agentsmith-n12-heldout/2 v1.1 builder (eval/brief/N-12/split-rule-2-v1.1.md, amendment 1). PROPOSAL for Grok's review; not run.
 *
 * Applies steps 3, 4, 6, 7 and 9 in code and prints COUNTS ONLY (no project, finding or file name):
 *   3/4  every exclusion source is read, fail-closed: a missing or unreadable source stops the build with an error, never "no
 *        exclusions". Each source's exclusion count is printed. The sealed-projects hash file must have the pinned sha256 (amendment 1).
 *   6    a pair is verified when both versions come from a local clone at the named commits and match their recorded sha256, and the
 *        fix is confirmed (fix commit, or a report with a URL); plus the step-5 fields: class reentrancy or signature-replay (alias
 *        signature), severity high/medium/critical, an allowed audit source, Solidity.
 *   7    every verified pair of an eligible project goes to held-out; at most 2 per project, ranked by sha256(RULE + ":" + pair id).
 *   9    pairs and label records are written ONLY to --heldout (outside the repository); the repository gets
 *        eval/brief/N-12/heldout-2-manifest.json: per-pair sha256 of vulnerable, fixed and label record, counts by class and projects
 *        by class, insufficient classes (< 3 pairs), notes (Grok's PASS seq for v1.1, the first candidate file's creation time), and
 *        manifest_sha256 = sha256(JSON.stringify(body)) as in /1.
 *
 *   npx tsx scripts/calibration/pairs-2.ts <candidates.json> --clones <dir> --heldout <dir> --q017-candidates <file> --grok-pass <seq>
 *     [--first-candidate-at <ISO time>]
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
export const PER_PROJECT = 2;
export const CLASSES = new Map([["reentrancy", "reentrancy"], ["signature-replay", "signature-replay"], ["signature", "signature-replay"]]);
export const SEVERITIES = new Set(["critical", "high", "medium"]);
export const SOURCES = /code4rena|code-423n4|sherlock|cantina|spearbit|openzeppelin|trailofbits|trail of bits|consensys|diligence|cyfrin|github\.com\/[^/]+\/[^/]+\/security\/advisories|GHSA-/i;
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");

export type Candidate2 = Candidate & { source_url?: string };

/** owner/repo identities named in a text: GitHub URLs and bare owner/repo tokens, lowercased (over-inclusive by design) */
export function identities(text: string): Set<string> {
  const SEG = "[A-Za-z0-9][A-Za-z0-9_.-]{0,99}"; const out = new Set<string>();
  for (const m of text.matchAll(new RegExp(`github\\.com[/:](${SEG})/(${SEG}?)(?:\\.git)?(?=[/\\s"'#?)\\]]|$)`, "g"))) out.add(`${m[1]}/${m[2]}`.toLowerCase());
  for (const m of text.matchAll(new RegExp(`(?<![\\w./:-])(${SEG})/(${SEG})(?![\\w/-])`, "g"))) out.add(`${m[1]}/${m[2]}`.replace(/\.git$/, "").toLowerCase());
  return out;
}

/** a name-token reservation matches a project when the token is a whole word of owner or repository */
export const tokenMatches = (project: string, token: string) => new RegExp(`(^|[^a-z0-9])${token.toLowerCase().replace(/[^a-z0-9]/g, "")}([^a-z0-9]|$)`).test(project);

/** rank and cap: at most PER_PROJECT verified pairs per project, by sha256(RULE:id) ascending */
export function assign<T extends { id: string; project: string }>(pairs: readonly T[]): T[] {
  const by = new Map<string, T[]>(); for (const p of pairs) by.set(p.project, [...(by.get(p.project) ?? []), p]);
  return [...by.values()].flatMap((xs) => [...xs].sort((a, b) => (sha(`${RULE}:${a.id}`) < sha(`${RULE}:${b.id}`) ? -1 : 1)).slice(0, PER_PROJECT));
}

/** step-5 field checks (the search applied them; the builder re-checks what it can) */
export function step5Problems(c: Candidate2): string[] {
  return [
    !CLASSES.has(c.class) && "class not in rule /2",
    !SEVERITIES.has((c.severity ?? "").toLowerCase()) && "severity not high/medium/critical",
    !SOURCES.test(`${c.finding_url ?? ""} ${c.source_url ?? ""} ${c.confirmation_urls ?? ""}`) && "source not an allowed audit report or advisory",
    !/\.sol$/.test(c.path ?? "") && "not Solidity",
  ].filter((x): x is string => !!x);
}

const canonical = (o: unknown) => JSON.stringify(o, Object.keys(o as object).sort());
const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  const fail = (m: string): never => { console.error(`[pairs-2] stopped: ${m}`); process.exit(2); };
  try {
    const a = process.argv.slice(2); const opt = (k: string) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : undefined; };
    const [candPath] = a; const clones = opt("--clones"), heldoutDir = opt("--heldout"), q017 = opt("--q017-candidates"), grokPass = opt("--grok-pass");
    if (!candPath || !clones || !heldoutDir || !q017 || !grokPass) fail("usage: pairs-2.ts <candidates.json> --clones <dir> --heldout <dir> --q017-candidates <file> --grok-pass <seq>");
    const ROOT = resolve(new URL("../..", import.meta.url).pathname);
    if (resolve(heldoutDir!).startsWith(`${ROOT}/`) || resolve(candPath!).startsWith(`${ROOT}/`)) fail("--heldout and the candidate file must be outside the repository");
    if (existsSync(join(ROOT, "eval/brief/N-12/heldout-2-manifest.json"))) fail("heldout-2-manifest.json exists: the slice is sealed once");
    const must = (p: string, label: string): string => { try { return readFileSync(p, "utf8"); } catch { return fail(`cannot read exclusion source ${label}`); } };

    // ---- step 3 / 4: exclusion sources, fail-closed, counts only
    const sealedTxt = must(join(ROOT, SEALED_FILE), SEALED_FILE);
    if (sha(sealedTxt) !== SEALED_PIN) fail(`${SEALED_FILE} sha256 differs from the pin`);
    const sealed = new Set((JSON.parse(sealedTxt) as { sha256: string[] }).sha256);
    const sources: Array<[string, Set<string>]> = [];
    const add = (label: string, text: string) => sources.push([label, identities(text)]);
    add("eval/library-used.json", must(join(ROOT, "eval/library-used.json"), "eval/library-used.json"));
    add("eval/exposure.json", must(join(ROOT, "eval/exposure.json"), "eval/exposure.json"));
    add("library/records/entries.json", must(join(ROOT, "library/records/entries.json"), "library/records/entries.json"));
    add("eval/brief/Q-017/dev-pairs.json", must(join(ROOT, "eval/brief/Q-017/dev-pairs.json"), "dev-pairs.json"));
    add("Q-017 candidates (outside the repository)", must(q017!, "the Q-017 candidate file"));
    add("eval/brief/Q-017/candidates-rejected.json", must(join(ROOT, "eval/brief/Q-017/candidates-rejected.json"), "candidates-rejected.json"));
    add("eval/dev-pool/pool.json", must(join(ROOT, "eval/dev-pool/pool.json"), "eval/dev-pool/pool.json"));
    add("eval/dev-pool/used.json", must(join(ROOT, "eval/dev-pool/used.json"), "eval/dev-pool/used.json"));
    const reserved = JSON.parse(must(join(ROOT, "eval/reserved-sources.json"), "eval/reserved-sources.json")) as { reservations: Array<{ kind: string; match: string[] }> };
    sources.push(["eval/reserved-sources.json (repositories)", new Set(reserved.reservations.filter((r) => r.kind === "repository").flatMap((r) => r.match.map((m) => m.toLowerCase())))]);
    const tokens = reserved.reservations.filter((r) => r.kind === "name-token").flatMap((r) => r.match);
    add("eval/blind-exclusions.json", must(join(ROOT, "eval/blind-exclusions.json"), "eval/blind-exclusions.json"));
    const huntDir = join(ROOT, "eval/hunting"); if (!existsSync(huntDir)) fail("cannot read eval/hunting");
    const walk = (d: string): string[] => readdirSync(d).flatMap((e) => { const p = join(d, e); return statSync(p).isDirectory() ? walk(p) : [p]; });
    add("eval/hunting/*", walk(huntDir).map((p) => must(p, "eval/hunting file")).join("\n"));

    // ---- candidates and step 6 verification
    const cands = JSON.parse(must(candPath!, "the /2 candidate file")) as Candidate2[];
    const firstAt = opt("--first-candidate-at") ?? statSync(candPath!).birthtime.toISOString();
    const cloneOf = new Map<string, string>();
    for (const d of readdirSync(clones!)) { try { const u = execFileSync("git", ["-C", join(clones!, d), "remote", "get-url", "origin"], { encoding: "utf8" }).trim(); cloneOf.set(projectOf({ repo_url: u }), join(clones!, d)); } catch { /* not a clone */ } }
    const show = (dir: string, commit: string, path: string) => { try { return execFileSync("git", ["-C", dir, "show", `${commit}:${path}`], { maxBuffer: 1 << 26 }); } catch { return null; } };
    const excludedBy = new Map<string, number>(); const exclusion = (project: string): string | null => {
      for (const [label, set] of sources) if (set.has(project)) return label;
      if (tokens.some((t) => tokenMatches(project, t))) return "eval/reserved-sources.json (name tokens)";
      if (sealed.has(sha(SEALED_SALT + project))) return "sealed sets (hash)";
      return null;
    };
    const rows = cands.map((c) => {
      const project = projectOf(c); const ex = exclusion(project); if (ex) excludedBy.set(ex, (excludedBy.get(ex) ?? 0) + 1);
      const dir = cloneOf.get(project); const v = dir ? show(dir, c.vulnerable_commit, c.path) : null; const f = dir ? show(dir, c.fixed_commit, c.path) : null;
      const problems = [
        ...step5Problems(c), !dir && "no clone", !v && "vulnerable version not found", !f && "fixed version not found",
        v && sha(v) !== c.vulnerable_sha256 && "vulnerable sha256 differs", f && sha(f) !== c.fixed_sha256 && "fixed sha256 differs",
        !c.fixed_commit && "no fix commit", !(c.confirmation?.includes("fix-commit") || (c.confirmation?.includes("report") && /https?:\/\//.test(c.confirmation_urls ?? ""))) && "fix not confirmed",
      ].filter((x): x is string => !!x);
      return { id: c.id, project, cls: CLASSES.get(c.class) ?? c.class, c, v, f, excluded: ex, verified: problems.length === 0, problems };
    });
    const eligible = rows.filter((r) => !r.excluded && r.verified);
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
      schema: "agentsmith-real-pairs/1/heldout-manifest", rule: RULE, rule_version: "1.1 + amendment 1", sealed: true,
      pairs: pairs.map(({ class: _c, project: _p, ...x }) => x),
      counts: { pairs: pairs.length, projects: new Set(pairs.map((p) => p.project)).size, by_class: byClass, projects_by_class: projByClass, insufficient: Object.entries(byClass).filter(([, n]) => n < 3).map(([k]) => k) },
      notes: { grok_pass_seq_v1_1: grokPass, first_candidate_file_created_at: firstAt, sealed_projects_sha256: SEALED_PIN, label: "fully held out from the detector author; the search agent shares the author's model family (custody check by Grok before H)" },
    };
    const manifest = { ...body, manifest_sha256: sha(JSON.stringify(body)) };
    const txt = `${JSON.stringify(manifest, null, 1)}\n`;
    writeFileSync(join(ROOT, "eval/brief/N-12/heldout-2-manifest.json"), txt); writeFileSync(join(heldoutDir!, "heldout-2-manifest.json"), txt);
    writeFileSync(join(heldoutDir!, "rejected.json"), JSON.stringify(rows.filter((r) => !chosen.includes(r)).map((r) => ({ id: r.id, excluded: r.excluded, problems: r.problems })), null, 1));

    for (const [label] of sources) console.log(`[pairs-2] excluded by ${label}: ${excludedBy.get(label) ?? 0}`);
    for (const label of ["eval/reserved-sources.json (name tokens)", "sealed sets (hash)"]) console.log(`[pairs-2] excluded by ${label}: ${excludedBy.get(label) ?? 0}`);
    console.log(`[pairs-2] candidates ${rows.length}; verified ${rows.filter((r) => r.verified).length}; eligible ${eligible.length}; held-out ${pairs.length} (reentrancy ${byClass.reentrancy}, signature-replay ${byClass["signature-replay"]}) from ${body.counts.projects} projects; insufficient ${body.counts.insufficient.join(", ") || "none"}`);
    console.log(`[pairs-2] manifest sha256 ${sha(txt)}; pairs written outside the repository only`);
  } catch { console.error("[pairs-2] stopped: builder error"); process.exit(1); }
}
