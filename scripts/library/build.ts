/**
 * Library phase 1: intake and study (deterministic, no AI, no chain, no exploit execution). Used by `npm run brain:cycle`
 * (scripts/brain-cycle.ts). Lives under scripts/ so the production build never contains it.
 *
 * Intake reads read-only clones pinned in library/sources.json and the authored synthetic pairs in library/synthetic, writes each
 * entry's content to the store (AGENTSMITH_LIBRARY_DIR, outside the repository tree) with a canary line, and returns entry records that
 * hold provenance and hashes only. Study runs the structural analyzer (and Slither with a verified tools image, else NOT RUN) on every
 * stored vulnerable and fixed version. DeFiHackLabs PoCs are references: never compiled, never run.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { computeStructuralAnalysis } from "../../apps/api/src/analysis/solidity/pipeline.js";
import { SLITHER_VERSION } from "../../apps/api/src/engine/capabilities.js";
import type { VerifiedTools } from "../../apps/api/src/engine/tools/tools-image.js";
import { CLASS_RULES_VERSION, dfhlClass, outcomeOf, repositoryHalf, SMARTBUGS_CLASS } from "../../apps/api/src/library/classes.js";
import { canaryFor, manifestOf, sha256, type Manifest } from "../../apps/api/src/library/isolation.js";
import { loadRegistry, reservedBecause } from "../../apps/api/src/library/reservations.js";
import { ENTRY_SCHEMA, type Engine, type Entry, type Part, type ReferencedRepository, type StudyRecord, type Tier } from "../../apps/api/src/library/types.js";
import { lessonId } from "../../apps/api/src/library/understanding.js";

export const STRUCTURAL_LABEL = "solidity-structural-specialists@1 (computeStructuralAnalysis)";
export const SLITHER_LABEL = `slither@${SLITHER_VERSION}`;
/**
 * Study/exam data line (eval/brief/TSK-DECISIONS.md decision 29, TSK 2026-12-06; removal approved in decision 30): study material is
 * everything dated up to 2025-12-31; 2026 onwards is exam-only. DeFiHackLabs incidents dated after this day (YYYYMMDD, the README
 * heading's date) are not imported into the study library. Anything in a sealed exam set stays out whatever its date (handled by
 * the reservation registry, not here).
 */
export const STUDY_CUTOFF_YYYYMMDD = "20251231";
/** true when an incident dated `yyyymmdd` may be study material (on or before STUDY_CUTOFF_YYYYMMDD); a malformed date is not */
export const inStudyWindow = (yyyymmdd: string): boolean => /^\d{8}$/.test(yyyymmdd) && yyyymmdd <= STUDY_CUTOFF_YYYYMMDD;
/**
 * Repositories referenced only by DeFiHackLabs incidents dated after the study cutoff, which were in the study library from
 * 2026-12-03 until the cutoff removed them on 2026-12-06 (decisions 29 and 30). They stay exposed: brain-cycle merges them into
 * eval/library-used.json so blind and fair-exam selectors keep excluding them. Anything that was ever study material stays excluded.
 */
export const EXPOSED_BEFORE_CUTOFF: readonly string[] = ["anon-cbe4/anon-cbe4", "la-dao/xocolatl-contracts"];
export const libraryStore = (): string => process.env.AGENTSMITH_LIBRARY_DIR?.trim() || join(homedir(), ".cache", "agentsmith-library");

export interface SourcePin { id: string; repository: string; url: string; commit: string; licence: string; approval: string; earlier_exposure: string }
export interface FixReview { poc: string; repository: string; commit: string; verdict: string; evidence: string; decision: string }
export interface SourcesDoc { retrieved: string; sources: SourcePin[]; fix_review: FixReview[]; reference_only: Array<{ repository: string; commit: string; poc: string; why: string }>; verified_source_fetch: { result: string } }
export const readSources = (root: string): SourcesDoc => JSON.parse(readFileSync(join(root, "library/sources.json"), "utf8")) as SourcesDoc;

const git = (cwd: string, args: string[]): string => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
/** Read-only clones at the pinned commits. Offline, a missing or mismatched clone is an error (never a silent skip). */
export function ensureSources(doc: SourcesDoc, store: string, offline: boolean, log: (s: string) => void): void {
  for (const s of doc.sources) {
    const dir = join(store, "sources", s.id);
    if (!existsSync(join(dir, ".git"))) {
      if (offline) throw new Error(`library source ${s.id} is not in the store (${dir}); run without --offline to clone ${s.url} @ ${s.commit}`);
      mkdirSync(join(store, "sources"), { recursive: true }); log(`[brain:cycle] cloning ${s.url} (read-only) into the library store`);
      execFileSync("git", ["clone", "-q", s.url, dir], { stdio: "inherit" });
    }
    if (git(dir, ["rev-parse", "HEAD"]) !== s.commit) {
      if (offline) throw new Error(`library source ${s.id} is not at its pin ${s.commit}`);
      git(dir, ["fetch", "-q", "origin"]); git(dir, ["checkout", "-q", "--detach", s.commit]);
    }
    if (git(dir, ["status", "--porcelain"]) !== "") throw new Error(`library source ${s.id} has local changes; the clone must be read-only`);
  }
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "x";
const repoOfUrl = (u: string): string | null => { const m = /github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/.exec(u); return m ? `${m[1]}/${m[2]!.replace(/\.git$/, "")}`.toLowerCase() : null; };
const referenced = (name: string, commit: string | null, cited: string): ReferencedRepository => ({ name, half: repositoryHalf(sha256(name)), commit, cited_in: cited });
const absent = (note: string): Part => ({ status: "absent", tier: null, where: null, sha256: null, note });

/** Writes one stored file with its canary line; returns its part. */
function put(store: string, files: Array<{ path: string; sha256: string }>, rel: string, text: string, tier: Tier, canary: string): Part {
  const body = `${text.replace(/\s*$/, "")}\n${rel.endsWith(".sol") ? "//" : "<!--"} ${canary}${rel.endsWith(".sol") ? "" : " -->"}\n`;
  const full = join(store, rel); mkdirSync(join(full, ".."), { recursive: true }); writeFileSync(full, body);
  const h = sha256(body); files.push({ path: rel, sha256: h });
  return { status: "present", tier, where: rel, sha256: h, note: null };
}

export interface Intake { entries: Entry[]; manifest: Manifest; counts: Record<string, number>; after_cutoff: number }

export function intake(root: string, store: string): Intake {
  const doc = readSources(root); const files: Array<{ path: string; sha256: string }> = []; const entries: Entry[] = [];
  const registry = loadRegistry(JSON.parse(readFileSync(join(root, "eval/reserved-sources.json"), "utf8")));
  const lists = { "eval/dev-pool/used.json": ((JSON.parse(readFileSync(join(root, "eval/dev-pool/used.json"), "utf8")) as { used?: Array<{ repository?: string }> }).used ?? []).map((u) => u.repository ?? "") };
  /** content-bearing reservations: an entry whose content source is reserved, or whose names hit a reserved token, is withheld */
  const partitionOf = (contentRepo: string, names: string[]): "library" | "withheld" =>
    reservedBecause({ id: "x", repositories: [contentRepo], paths: [], names, derived_from: [] }, registry, "usx-vs", lists).length ? "withheld" : "library";
  const pin = (id: string) => doc.sources.find((s) => s.id === id)!;

  // ---------------------------------------------------------------- SmartBugs-curated: vulnerable code (T3 labels), no fix exists
  const sb = pin("smartbugs-curated"); const sbDir = join(store, "sources", sb.id);
  const vulns = JSON.parse(readFileSync(join(sbDir, "vulnerabilities.json"), "utf8")) as Array<{ name: string; path: string; source?: string; vulnerabilities: Array<{ category: string; lines: number[] }> }>;
  for (const v of vulns) {
    const cat = v.vulnerabilities[0]!.category; const id = `sb-${slug(cat)}-${slug(v.name.replace(/\.sol$/, ""))}`; const canary = canaryFor(id);
    const refRepo = repoOfUrl(v.source ?? ""); const lines = v.vulnerabilities.flatMap((x) => x.lines);
    const e: Entry = {
      schema: ENTRY_SCHEMA, id, source: "smartbugs-curated", title: `SmartBugs-curated ${v.path}`, class: SMARTBUGS_CLASS[cat] ?? "other", class_rule: `${CLASS_RULES_VERSION}: SmartBugs category ${cat}`,
      labels: [{ label: "vulnerable", tier: "T3" }],
      provenance: { repository: sb.repository, url: `${sb.url}/blob/${sb.commit}/${v.path}`, licence: sb.licence, commit: sb.commit, path: v.path, retrieved: doc.retrieved },
      exposure: `public dataset; ${sb.earlier_exposure}; library since 2026-12-03 (permanently no longer unseen evaluation material); may be in model training data`,
      exposure_level: "public", confirmation: { level: "dataset", evidence: null, by: null, note: "label from SmartBugs-curated vulnerabilities.json only; no report, fix commit or PoC from another source" },
      partition: partitionOf(sb.repository, [v.path]), referenced_repositories: refRepo ? [referenced(refRepo, null, `${v.path} (vulnerabilities.json source)`)] : [],
      parts: {
        vulnerable_code: put(store, files, `entries/${id}/vulnerable.sol`, readFileSync(join(sbDir, v.path), "utf8"), "T3", canary),
        explanation: put(store, files, `entries/${id}/explanation.md`, `# ${v.path}\n\nSmartBugs-curated label (vulnerabilities.json): DASP category \`${cat}\` at line(s) ${lines.join(", ")}.\nOriginal source named by the dataset: ${v.source ?? "none"}.\nThe dataset gives no root-cause text, exploit, test or fix.`, "T3", canary),
        reproduction: absent("SmartBugs-curated has no exploit or test for this contract"),
        fixed_code: absent("no fixed version exists in the dataset; none is fabricated"), why_fix_works: absent("no fix"),
        engines: [], lesson: lessonId(SMARTBUGS_CLASS[cat] ?? "other"),
      },
      pair: { status: "no-pair", note: "vulnerable version only (no fixed version in SmartBugs-curated)" }, canary,
    };
    entries.push(e);
  }

  // ---------------------------------------------------------------- DeFiHackLabs: explanation + PoC reference; vulnerable source mostly unobtainable
  const dh = pin("defihacklabs"); const dhDir = join(store, "sources", dh.id);
  const readmes = ["README.md", ...readdirSync(join(dhDir, "past")).sort().map((y) => `past/${y}/README.md`)].filter((p) => existsSync(join(dhDir, p)));
  const seen = new Map<string, number>(); let afterCutoff = 0;
  for (const rm of readmes) {
    const text = readFileSync(join(dhDir, rm), "utf8"); const sections = text.split(/\n(?=### \d{8})/).filter((s) => /^### \d{8}/.test(s));
    for (const sec of sections) {
      const head = sec.split("\n")[0]!; const m = /^### (\d{8})[\s-]+(.+?)\s*-{1,3}\s*(.+)$/.exec(head);
      const date = head.slice(4, 12);
      if (!inStudyWindow(date)) { afterCutoff++; continue; } // decision 29: dated after the study cutoff, exam-only
      const name = m ? m[2]!.trim() : head.slice(13).trim(); const what = m ? m[3]!.trim() : "";
      const base = `dfhl-${date}-${slug(name)}`; const n = (seen.get(base) ?? 0) + 1; seen.set(base, n); const id = n === 1 ? base : `${base}-${n}`; const canary = canaryFor(id);
      const poc = /src\/test\/[^\s)\]"'`]+\.sol/.exec(sec)?.[0] ?? null; const lost = /^#{3,4} Lost:\s*(.*)$/m.exec(sec)?.[1]?.trim() ?? "not stated";
      const pocText = poc && existsSync(join(dhDir, poc)) ? readFileSync(join(dhDir, poc), "utf8") : "";
      const vulnLines = [...pocText.matchAll(/^\s*\/\/\s*Vulnerable Contract(?: Code)?\s*:?\s*(.+)$/gim)].map((x) => x[1]!.trim()).filter(Boolean);
      const repos = new Map<string, ReferencedRepository>();
      for (const u of pocText.match(/https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+[^\s)"'`]*/g) ?? []) {
        const r = repoOfUrl(u); if (!r || r === dh.repository) continue;
        const c = /\/(?:blob|tree|commit)\/([0-9a-f]{7,40})/.exec(u)?.[1] ?? null; if (!repos.has(r) || (c && !repos.get(r)!.commit)) repos.set(r, referenced(r, c, poc!));
      }
      const review = poc ? doc.fix_review.find((f) => f.poc === poc) : undefined; const refOnly = poc ? doc.reference_only.find((f) => f.poc === poc) : undefined;
      const cls = dfhlClass(what || name);
      const e: Entry = {
        schema: ENTRY_SCHEMA, id, source: "defihacklabs", title: `${date} ${name}`, class: cls, class_rule: `${CLASS_RULES_VERSION}: keyword rule on the incident title (T3, unchecked)`,
        labels: [{ label: "vulnerable", tier: "T3" }],
        provenance: { repository: dh.repository, url: `${dh.url}/blob/${dh.commit}/${rm}`, licence: dh.licence, commit: dh.commit, path: rm, retrieved: doc.retrieved },
        exposure: "public incident with a public PoC; first recorded exposure 2026-12-03 (library); very likely in model training data",
        exposure_level: "public", confirmation: { level: "dataset", evidence: null, by: null, note: "class from a keyword rule on the DeFiHackLabs title; its PoC comes from the same source as the label, so it does not confirm it" },
        partition: partitionOf(dh.repository, [name, what]), referenced_repositories: [...repos.values()].sort((a, b) => a.name.localeCompare(b.name)),
        parts: {
          vulnerable_code: absent(refOnly ? `source pinned at ${refOnly.repository}@${refOnly.commit.slice(0, 7)} but not imported: ${refOnly.why}` : `the PoC cites on-chain address(es)${vulnLines.length ? ` (${vulnLines.slice(0, 3).join("; ").slice(0, 300)})` : ""}; verified source not fetched: ${doc.verified_source_fetch.result.split(";")[0]}`),
          explanation: put(store, files, `entries/${id}/explanation.md`, `# ${date} ${name}\n\nSource: DeFiHackLabs @ ${dh.commit} (${rm}), Apache-2.0; the project states it is for educational purposes only.\n\n${what}\n\nLost: ${lost}\n\nProof of concept (reference only; never executed here): ${poc ? `${dh.url}/blob/${dh.commit}/${poc}` : "none named"}\n${vulnLines.length ? `Vulnerable contract as cited by the PoC: ${vulnLines.join("; ")}\n` : ""}`, "T3", canary),
          reproduction: poc ? { status: "reference", tier: "T3", where: `${dh.url}/blob/${dh.commit}/${poc}`, sha256: pocText ? sha256(pocText) : null, note: "a Foundry PoC that forks a chain over RPC: never executed (owner rule; E-ALLOW TC5 forbids chain-fork cheatcodes; no paid or archive RPC)" } : absent("no PoC path in the README entry"),
          fixed_code: absent(review ? `${review.verdict}: ${review.repository}@${review.commit.slice(0, 7)}; ${review.decision}` : "no fix commit or fixed deployed source is referenced; none is fabricated"),
          why_fix_works: absent(review?.verdict === "fix" ? "fix withheld (see fixed_code)" : "no fix"),
          engines: [], lesson: lessonId(cls),
        },
        pair: review?.verdict === "fix" ? { status: "withheld", note: review.decision } : { status: "no-pair", note: review ? `${review.verdict}: ${review.evidence}` : "no vulnerable source and no fix in this environment" }, canary,
      };
      entries.push(e);
    }
  }

  // ---------------------------------------------------------------- synthetic twin pairs (tier S), authored in library/synthetic
  const synRoot = join(root, "library/synthetic");
  for (const d of readdirSync(synRoot).sort()) {
    const meta = JSON.parse(readFileSync(join(synRoot, d, "pair.json"), "utf8")) as { class: string; explanation: string; why_fix_works: string; authored: string };
    const id = `syn-${d}`; const canary = canaryFor(id);
    entries.push({
      schema: ENTRY_SCHEMA, id, source: "synthetic", title: `Synthetic twin pair ${d}`, class: meta.class, class_rule: `${CLASS_RULES_VERSION}: authored label`,
      labels: [{ label: "vulnerable", tier: "S" }, { label: "fixed", tier: "S" }],
      provenance: { repository: "agentsmith-multihub (authored)", url: `library/synthetic/${d}`, licence: "MIT (authored for this repository)", commit: "this repository", path: `library/synthetic/${d}`, retrieved: meta.authored },
      exposure: "authored by the development side (same model family as the builder); SYNTHETIC: never evidence on real code",
      exposure_level: "authored", confirmation: { level: "none", evidence: null, by: null, note: "authored twin pair; nothing outside confirms it" }, partition: "synthetic", referenced_repositories: [],
      parts: {
        vulnerable_code: put(store, files, `entries/${id}/vulnerable.sol`, readFileSync(join(synRoot, d, "vulnerable.sol"), "utf8"), "S", canary),
        explanation: put(store, files, `entries/${id}/explanation.md`, meta.explanation, "S", canary),
        reproduction: absent("no exploit authored for synthetic pairs"),
        fixed_code: put(store, files, `entries/${id}/fixed.sol`, readFileSync(join(synRoot, d, "fixed.sol"), "utf8"), "S", canary),
        why_fix_works: put(store, files, `entries/${id}/why-fix-works.md`, meta.why_fix_works, "S", canary),
        engines: [], lesson: lessonId(meta.class),
      },
      pair: { status: "pair", note: "synthetic twin pair (tier S): counts in catch rates, never toward the minimum of real pairs" }, canary,
    });
  }
  const manifest = manifestOf(files);
  writeFileSync(join(store, "manifest.json"), `${JSON.stringify(manifest, null, 1)}\n`);
  const counts: Record<string, number> = {};
  for (const e of entries) { const k = `${e.source}/${e.labels.map((l) => l.tier).join("+")}`; counts[k] = (counts[k] ?? 0) + 1; }
  return { entries, manifest, counts, after_cutoff: afterCutoff };
}

// ------------------------------------------------------------------------------------------------ study
export type SlitherRun = (files: Array<{ path: string; content: Buffer }>) => Promise<{ status: string; raised: string[] }>;
export function slitherRunner(image: VerifiedTools): SlitherRun {
  return async (files) => {
    const { runSlither } = await import("../../apps/api/src/engine/tools/slither.js");
    const r = await runSlither({ files, image, slitherBin: image.slitherBin, solcBin: "", timeoutMs: 300_000 });
    if (!r.ok) return { status: `abstained: ${r.failure.code}`, raised: [] };
    const bad = (r.compilations ?? []).filter((c) => c.outcome !== "compiled");
    if (bad.length) return { status: `abstained: ${bad.map((c) => c.outcome).join(", ")}`, raised: [] };
    return { status: "ran", raised: [...new Set(r.detections.map((d) => d.bugClass).filter((c): c is string => !!c))].sort() };
  };
}
export function structuralRaised(path: string, text: string): { status: string; raised: string[] } {
  try { return { status: "ran", raised: [...new Set(computeStructuralAnalysis([{ path, text }]).findings.map((f) => f.class))].sort() }; }
  catch (e) { return { status: `abstained: crashed (${(e as Error).message.slice(0, 120)})`, raised: [] }; }
}

/** Runs every engine on every stored vulnerable and fixed version. Slither results are cached by content hash and tools-image digest. */
export async function study(entries: Entry[], store: string, slither: { run: SlitherRun; key: string } | { notRun: string }, log: (s: string) => void): Promise<StudyRecord[]> {
  const cacheFile = join(store, "study-cache.json");
  const cache = existsSync(cacheFile) ? (JSON.parse(readFileSync(cacheFile, "utf8")) as Record<string, { status: string; raised: string[] }>) : {};
  const out: StudyRecord[] = []; let ran = 0;
  for (const e of entries) {
    const ids: string[] = [];
    for (const version of ["vulnerable", "fixed"] as const) {
      const part = version === "vulnerable" ? e.parts.vulnerable_code : e.parts.fixed_code;
      if (part.status !== "present" || !part.where?.endsWith(".sol")) continue;
      const text = readFileSync(join(store, part.where), "utf8"); const path = `contracts/${part.where.split("/").slice(-2).join("_")}`;
      const rec = (engine: Engine, label: string, r: { status: string; raised: string[] }): StudyRecord => ({ id: `${e.id}/${version}/${engine}`, entry: e.id, version, engine, engine_version: label, status: r.status, raised: r.raised,
        outcome: r.status === "ran" ? outcomeOf(engine, e.class, version, r.raised) : null });
      out.push(rec("structural", STRUCTURAL_LABEL, structuralRaised(path, text))); ids.push(`${e.id}/${version}/structural`);
      if ("notRun" in slither) out.push(rec("slither", SLITHER_LABEL, { status: slither.notRun, raised: [] }));
      else {
        const k = `${slither.key}:${sha256(text)}`;
        if (!cache[k]) { cache[k] = await slither.run([{ path, content: Buffer.from(text, "utf8") }]); ran++; if (ran % 20 === 0) { log(`[brain:cycle] slither: ${ran} new runs`); writeFileSync(cacheFile, JSON.stringify(cache)); } }
        out.push(rec("slither", SLITHER_LABEL, cache[k]!));
      }
      ids.push(`${e.id}/${version}/slither`);
    }
    e.parts.engines = ids;
  }
  writeFileSync(cacheFile, JSON.stringify(cache));
  if (ran) log(`[brain:cycle] slither: ${ran} new runs (others from the cache)`);
  return out;
}
/** the cache key names the pinned tools lock (its sha256), not a machine path */
export const imageKey = (image: VerifiedTools): string => `${SLITHER_LABEL}:lock-${image.lockSha256.slice(0, 16)}`;
