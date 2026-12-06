import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { repositoryHalf } from "./classes.js";
import { sha256, verifyManifest, type Manifest } from "./isolation.js";
import { LIBRARY_RECORD } from "./library.generated.js";
import { libraryProposals, libraryWeaknesses } from "./proposals.js";
import type { Entry, StudyRecord } from "./types.js";
import { libraryLessons, understandingMap } from "./understanding.js";
import { libraryView } from "./view.js";
import { EXPOSED_BEFORE_CUTOFF } from "../../../../scripts/library/build.js";

const ROOT = resolve(import.meta.dirname, "../../../..");
const read = <T>(p: string): T => JSON.parse(readFileSync(join(ROOT, p), "utf8")) as T;
const entries = read<{ entries: Entry[] }>("library/records/entries.json").entries;
const study = read<{ records: StudyRecord[] }>("library/records/study.json").records;
const SEALED = /^eval\/(heldout\d*|blind|benchmark-b|dev-pool|usx-vs|adjudications)(\/|$)/;

describe("library records: derived, never asserted", () => {
  it("the map, lessons, weaknesses and proposals in the generated record are exactly what the rules produce from the committed entries and study", () => {
    const map = understandingMap(entries, study, []);
    expect(LIBRARY_RECORD.map).toEqual(map.map(({ entries: es, ...r }) => ({ ...r, entries: es.slice(0, 40), entries_total: es.length })));
    expect(LIBRARY_RECORD.lessons).toEqual(libraryLessons(map));
    expect(LIBRARY_RECORD.weaknesses).toEqual(libraryWeaknesses(map));
    expect(LIBRARY_RECORD.proposals).toEqual(libraryProposals(map));
    expect(read<{ rows: unknown }>("library/records/map.json").rows).toEqual(map);
  });
  it("every study record's outcome follows from what the engine raised; every entry's engine links resolve", () => {
    const ids = new Set(study.map((s) => s.id));
    for (const e of entries) for (const id of e.parts.engines) expect(ids.has(id), id).toBe(true);
    for (const s of study) if (s.status !== "ran") expect(s.outcome, s.id).toBeNull();
  });
  it("the web panel's snapshot (apps/web/test/fixtures/library.json) is exactly the record the API serves now", () => {
    expect(read("apps/web/test/fixtures/library.json")).toEqual(JSON.parse(JSON.stringify(libraryView())));
  });
});

describe("library entries: seven parts, tiers, provenance, partitions", () => {
  it("every entry has complete provenance, a class, a partition, a lesson link and all seven parts", () => {
    for (const e of entries) {
      expect(e.provenance.repository && e.provenance.url && e.provenance.licence && e.provenance.commit && e.provenance.retrieved, e.id).toBeTruthy();
      expect(["library", "synthetic", "withheld"]).toContain(e.partition);
      expect(e.parts.lesson).toBe(`LL-${e.class}`);
      for (const k of ["vulnerable_code", "explanation", "reproduction", "fixed_code", "why_fix_works"] as const) {
        const p = e.parts[k]; expect(["present", "reference", "absent"]).toContain(p.status);
        if (p.status === "absent") expect(p.note, `${e.id} ${k}`).toBeTruthy(); else expect(p.tier, `${e.id} ${k}`).toBeTruthy();
      }
    }
  });
  it("tier S appears only in the synthetic partition, and synthetic entries carry only tier S", () => {
    for (const e of entries) { const s = e.labels.some((l) => l.tier === "S"); expect(s, e.id).toBe(e.partition === "synthetic"); if (s) expect(e.labels.every((l) => l.tier === "S")).toBe(true); }
  });
  it("no fix is fabricated: a pair exists only where both code parts are present; DeFiHackLabs PoCs are references, never executed", () => {
    for (const e of entries) {
      if (e.pair.status === "pair") { expect(e.parts.vulnerable_code.status).toBe("present"); expect(e.parts.fixed_code.status).toBe("present"); expect(e.labels.map((l) => l.label)).toEqual(["vulnerable", "fixed"]); }
      else expect(e.labels.some((l) => l.label === "fixed"), e.id).toBe(false);
      if (e.source === "defihacklabs") { expect(["reference", "absent"]).toContain(e.parts.reproduction.status); if (e.parts.reproduction.status === "reference") expect(e.parts.reproduction.note).toMatch(/never executed/); }
    }
  });
  it("nothing in the library lives in, or points into, a sealed, held-out or development-pool folder", () => {
    for (const e of entries) for (const p of [e.provenance.path, e.parts.vulnerable_code.where, e.parts.fixed_code.where]) if (p) expect(SEALED.test(p), `${e.id}: ${p}`).toBe(false);
    for (const d of ["eval/dev-pool", "eval/heldout5"]) if (existsSync(join(ROOT, d))) for (const f of readdirSync(join(ROOT, d))) expect(f).not.toMatch(/library/i);
  });
  it("referenced repositories carry the POOL.md half computed from their name", () => {
    for (const e of entries) for (const r of e.referenced_repositories) expect(r.half, r.name).toBe(repositoryHalf(sha256(r.name)));
  });
});

describe("eval/library-used.json: every repository the library references, names only", () => {
  const used = read<{ schema: string; repositories: string[] }>("eval/library-used.json");
  it("lists every referenced repository, every source repository and every reviewed fix or reference-only repository, and those exposed before the study cutoff, sorted and lowercase", () => {
    const src = read<{ sources: Array<{ repository: string }>; fix_review: Array<{ repository: string }>; reference_only: Array<{ repository: string }> }>("library/sources.json");
    const want = [...new Set([...src.sources, ...src.fix_review, ...src.reference_only].map((x) => x.repository).concat(entries.flatMap((e) => e.referenced_repositories.map((r) => r.name)), EXPOSED_BEFORE_CUTOFF))].sort(); // + repositories exposed before the 2026 cutoff (decisions 29, 30)
    expect(used.repositories).toEqual(want);
    for (const r of used.repositories) expect(r).toMatch(/^[a-z0-9_.-]+\/[a-z0-9_.-]+$/);
  });
  it("holds names only (no content, no results)", () => { expect(Object.keys(used).sort()).toEqual(["note", "repositories", "schema"]); });
});

const STORE = process.env["AGENTSMITH_LIBRARY_DIR"]?.trim() || join(process.env["HOME"] ?? "/root", ".cache/agentsmith-library");
describe.skipIf(!existsSync(join(STORE, "manifest.json")))("the library store (outside the repository): content matches the committed manifest", () => {
  it("every stored file re-hashes to its manifest row, and the committed manifest is the store's", () => {
    const m = JSON.parse(readFileSync(join(STORE, "manifest.json"), "utf8")) as Manifest;
    const committed = read<{ root: string; files: Manifest["files"] }>("library/records/store-manifest.json");
    expect(committed.root).toBe(m.root);
    const r = verifyManifest(m, (p) => (existsSync(join(STORE, p)) ? readFileSync(join(STORE, p)) : null), []);
    expect(r).toEqual({ ok: true, refusals: [] });
    for (const e of entries) for (const p of [e.parts.vulnerable_code, e.parts.explanation, e.parts.fixed_code, e.parts.why_fix_works]) if (p.status === "present") expect(m.files.find((f) => f.path === p.where)?.sha256, p.where!).toBe(p.sha256);
  });
});

describe("N-10 confirmation and N-12 (a) exposure level (CLAUDE-BRIEF)", () => {
  const base = { source: "smartbugs-curated", provenance: { repository: "smartbugs/smartbugs-curated", url: "", licence: "", commit: "", path: "", retrieved: "" } } as const;
  it("confirms a label only by a report, fix commit or PoC with evidence, from a source other than the labelling dataset", async () => {
    const { isConfirmed } = await import("./types.js");
    expect(isConfirmed({ ...base })).toBe(false);
    expect(isConfirmed({ ...base, confirmation: { level: "dataset", evidence: null, by: null, note: "" } })).toBe(false);
    expect(isConfirmed({ ...base, confirmation: { level: "fix-commit", evidence: null, by: "owner/project", note: "" } })).toBe(false);
    expect(isConfirmed({ ...base, confirmation: { level: "poc", evidence: "u", by: "smartbugs/smartbugs-curated", note: "" } })).toBe(false);
    expect(isConfirmed({ ...base, confirmation: { level: "fix-commit", evidence: "https://github.com/o/p/commit/abc", by: "o/p", note: "" } })).toBe(true);
    expect(isConfirmed({ ...base, confirmation: { level: "report", evidence: "https://code4rena.com/reports/x", by: "code4rena", note: "" } })).toBe(true);
  });
  it("every built entry carries an exposure level and a confirmation; public sets are public, synthetic is authored, and nothing is confirmed yet", async () => {
    const { readFileSync } = await import("node:fs"); const { isConfirmed } = await import("./types.js");
    const entries = (JSON.parse(readFileSync(new URL("../../../../library/records/entries.json", import.meta.url), "utf8")) as { entries: Array<import("./types.js").Entry> }).entries;
    expect(entries.length).toBeGreaterThan(0);
    for (const e of entries) {
      expect(e.exposure_level, e.id).toBe(e.source === "synthetic" ? "authored" : "public");
      expect(e.confirmation?.level, e.id).toBe(e.source === "synthetic" ? "none" : "dataset");
      expect(isConfirmed(e), e.id).toBe(false);
    }
  });
});
