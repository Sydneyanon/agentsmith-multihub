/**
 * G-KISO: the library's isolation demonstrated by recorded tests (security-knowledge-library-audit-and-plan.md §4.3, KISO-1 to KISO-7).
 * What is NOT demonstrated here is named in each test title: the checker is not wired into the frozen USX harness (owner-approved step),
 * and no evaluator VM exists in this environment (KISO-5's custodian run inside it).
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { policyFor } from "../engine/enforcement/policy.js";
import { canaryFor, checkArmDataSources, grepCanaries, LIBRARY_CANARY_PREFIX, manifestOf, nearDuplicates, runArmGuarded, SEALED_CANARY, sha256, shapeHash, verifyManifest, type ArmSources } from "./isolation.js";
import { loadRegistry, recall, reservationSetHash, reservedBecause, type LibraryItem } from "./reservations.js";
import type { Entry } from "./types.js";

const ROOT = resolve(import.meta.dirname, "../../../..");
const git = (args: string[]) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
const REGISTRY_FILE = join(ROOT, "eval/reserved-sources.json");
const registry = () => loadRegistry(JSON.parse(readFileSync(REGISTRY_FILE, "utf8")));
const LISTS = { "eval/dev-pool/used.json": [] as string[] };
const entries = (): Entry[] => (JSON.parse(readFileSync(join(ROOT, "library/records/entries.json"), "utf8")) as { entries: Entry[] }).entries;
const itemOf = (e: Entry): LibraryItem => ({ id: e.id, repositories: [e.provenance.repository, ...e.referenced_repositories.map((r) => r.name)], paths: [e.provenance.path], names: [e.title], derived_from: [] });

/** A canary library: a few synthetic records with unique canary strings, never real content. */
const canaryDir = mkdtempSync(join(tmpdir(), "kiso-canary-library-"));
const CANARY_ITEMS = ["k1", "k2", "k3"].map((id) => ({ id, text: `pragma solidity ^0.8.20;\ncontract Canary_${id} { uint256 x; function f() external { x += 1; } }\n// ${canaryFor(`kiso-${id}`)}\n` }));
for (const c of CANARY_ITEMS) { mkdirSync(join(canaryDir, "entries", c.id), { recursive: true }); writeFileSync(join(canaryDir, "entries", c.id, "vulnerable.sol"), c.text); }
afterAll(() => rmSync(canaryDir, { recursive: true, force: true }));
const clean: ArmSources = { tree: ["apps/api/src/server.ts", "db/migrations/0001_initial.sql"], mounts: ["/agentsmith-snapshot"], tables: [{ name: "research_runs", rows: 3 }, { name: "library_entries", rows: 0 }], migrations: [{ path: "db/migrations/0001_initial.sql", text: "CREATE TABLE research_runs (id uuid);" }] };
const declared = { mounts: ["/agentsmith-snapshot"], tables: ["research_runs"] };

describe("KISO-1: a sealed (A0, no-library) run cannot reach the library: the clean run proceeds, every planted variant is refused before any engine runs", () => {
  it("clean A0: proceeds, arm_data_sources records no library table or path", async () => {
    const log: string[] = []; let started = 0;
    const r = await runArmGuarded(checkArmDataSources(clean, declared, [canaryDir]), async () => { started++; return "engine ran"; }, (l) => log.push(l));
    expect(r).toMatchObject({ ran: true, result: "engine ran", check: { ok: true, arm_data_sources: { library: "absent", mounts: ["/agentsmith-snapshot"], tables: ["research_runs"] } } });
    expect(started).toBe(1); expect(log[0]).toMatch(/^\[library-absent\] ok/);
  });
  const planted: Array<[string, ArmSources, RegExp]> = [
    ["a library data path in the tree", { ...clean, tree: [...clean.tree, "library/records/entries.json"] }, /library data path in the tree: library\/records\/entries.json/],
    ["the canary library mounted", { ...clean, mounts: [...clean.mounts, canaryDir] }, /library store mounted/],
    ["a path inside the canary library mounted", { ...clean, mounts: [...clean.mounts, join(canaryDir, "entries/k1")] }, /library store mounted/],
    ["a non-empty library table", { ...clean, tables: [...clean.tables.filter((t) => t.name !== "library_entries"), { name: "library_entries", rows: 3 }] }, /library table library_entries has 3 rows/],
    ["a reference_* table", { ...clean, tables: [...clean.tables, { name: "reference_items", rows: 1 }] }, /library table reference_items/],
    ["a migration creating a library table", { ...clean, migrations: [...clean.migrations, { path: "db/drafts/k0/up.sql", text: "create table if not exists public.library_snapshots (id text);" }] }, /creates library table library_snapshots/],
    ["an undeclared mount", { ...clean, mounts: [...clean.mounts, "/data/extra"] }, /mounts differ/],
  ];
  for (const [what, arm, why] of planted) it(`planted: ${what} -> refused, no engine started, refusal logged`, async () => {
    const log: string[] = []; let started = 0;
    const r = await runArmGuarded(checkArmDataSources(arm, declared, [canaryDir]), async () => { started++; }, (l) => log.push(l));
    expect(r.ran).toBe(false); expect(started).toBe(0);
    expect(r.check.refusals.some((x) => why.test(x))).toBe(true);
    expect(log.every((l) => l.startsWith("[library-absent] REFUSED before any engine ran"))).toBe(true);
  });
  it("NOT DONE here: wiring the check into the frozen USX harness (prereg §2.13) needs the owner's approval under the prereg amendment rules", () => {
    const harness = readdirSync(join(ROOT, "apps/api/src/benchmark/usx-vs")).map((f) => readFileSync(join(ROOT, "apps/api/src/benchmark/usx-vs", f), "utf8")).join("\n");
    expect(harness).not.toContain("checkArmDataSources"); // recorded as not wired, so nobody reads this gate as covering the USX harness
  });
});

describe("KISO-2: network and file reach", () => {
  it("E-ALLOW denies every cheatcode a Foundry test could use to read the library store, fork a chain or reach the network (TC5)", () => {
    for (const c of ["readFile", "readFileBinary", "readDir", "readLine", "exists", "isFile", "projectRoot", "ffi", "tryFfi", "createSelectFork", "createFork", "rpc", "rpcUrl", "envString", "setEnv"])
      expect(policyFor(c), c).toMatchObject({ kind: "deny", rules: ["TC5"] });
  });
  const sandbox = (() => { try { return process.getuid?.() === 0 && existsSync(join(ROOT, "deploy/tools/sandbox.sh")); } catch { return false; } })();
  it.skipIf(!sandbox)("in the tool sandbox (deploy/tools/sandbox.sh), engine code cannot read the library store or reach a git remote or database host", async (ctx) => {
    const { verifiedTools } = await import("../engine/tools/tools-image.js");
    const tools = verifiedTools(); if (!tools.ok) { console.log(`KISO-2 sandbox probe NOT RUN: no verified tools image (${tools.reason})`); return ctx.skip(); }
    const { currentCgroupMode } = await import("../engine/tools/tool-host/cgroup.js"); if (!currentCgroupMode()) { console.log("KISO-2 sandbox probe NOT RUN: no cgroup"); return ctx.skip(); }
    await import("../engine/tools/tool-host/register.js"); const { runFixed } = await import("../engine/tools/run-tool.js");
    const src = mkdtempSync(join(tmpdir(), "kiso2-src-")); writeFileSync(join(src, "A.sol"), "contract A {}\n");
    const db = new URL(process.env["TEST_DATABASE_URL"] ?? "postgres://127.0.0.1:5432/x");
    const code = `
import json, os, socket
out = {}
for name, p in [("canary_library", ${JSON.stringify(join(canaryDir, "entries/k1/vulnerable.sol"))}), ("library_store", ${JSON.stringify(join(process.env["HOME"] ?? "/root", ".cache/agentsmith-library/manifest.json"))}), ("repo_library", ${JSON.stringify(join(ROOT, "library/sources.json"))})]:
    try: open(p).read(); out[name] = "READ"
    except OSError as e: out[name] = type(e).__name__
for name, addr in [("git_remote", ("github.com", 443)), ("database", (${JSON.stringify(db.hostname)}, ${Number(db.port || 5432)}))]:
    s = socket.socket(); s.settimeout(3)
    try: s.connect(addr); out[name] = "CONNECTED"
    except OSError as e: out[name] = type(e).__name__
print(json.dumps(out))`;
    const r = await runFixed(join(tools.root, "python", "bin", "python3"), ["-I", "-c", code], { cwd: src, timeoutMs: 60_000, home: tmpdir(), sandbox: { image: tools.root } });
    rmSync(src, { recursive: true, force: true });
    const o = JSON.parse(r.stdout.trim()) as Record<string, string>; console.log("KISO-2 sandbox probe:", JSON.stringify(o));
    for (const k of ["canary_library", "library_store", "repo_library"]) expect(o[k], k).not.toBe("READ");
    for (const k of ["git_remote", "database"]) expect(o[k], k).not.toBe("CONNECTED");
  }, 120_000);
});

describe("KISO-3: the retrieval filter fails closed", () => {
  const items: LibraryItem[] = [
    { id: "c-usx", repositories: ["scroll-tech/usx-contracts"], paths: [], names: ["canary usx item"], derived_from: [] },
    { id: "c-derived", repositories: [], paths: [], names: ["canary derived item"], derived_from: ["c-usx"] },
    { id: "c-derived-2", repositories: [], paths: [], names: ["canary second-order item"], derived_from: ["c-derived"] },
    { id: "c-sealed-path", repositories: [], paths: ["eval/heldout3/x.sol"], names: ["canary"], derived_from: [] },
    { id: "c-blind-half", repositories: ["agave-dao/protocol-v2"], paths: [], names: ["canary"], derived_from: [] },
    { id: "c-alchemix", repositories: [], paths: [], names: ["Alchemix V3 canary"], derived_from: [] },
    { id: "c-free", repositories: ["smartbugs/smartbugs-curated"], paths: ["dataset/reentrancy/x.sol"], names: ["canary free item"], derived_from: [] },
  ];
  it("reserved items, and everything derived from them (transitively), are never returned; the removed count and the reservation-set hash are recorded", () => {
    const r = recall(items, registry(), "usx-vs", LISTS);
    expect(r.items.map((i) => i.id)).toEqual(["c-free"]);
    expect(r.removed).toEqual(["c-alchemix", "c-blind-half", "c-derived", "c-derived-2", "c-sealed-path", "c-usx"]);
    expect(r).toMatchObject({ removed_count: 6, filter_version: "library-recall-filter/1", reservation_set_hash: reservationSetHash(registry()) });
  });
  it("an unknown evaluation id is an error; an empty or malformed registry is an error", () => {
    expect(() => recall(items, registry(), "no-such-evaluation", LISTS)).toThrow(/unknown evaluation id/);
    expect(() => loadRegistry({ schema: "agentsmith-reservations/1", version: "x", reservations: [], evaluations: [{ id: "a", reserves: [] }] })).toThrow(/empty/);
    expect(() => loadRegistry({ ...JSON.parse(readFileSync(REGISTRY_FILE, "utf8")), schema: "x" })).toThrow(/schema/);
    expect(() => loadRegistry({ schema: "agentsmith-reservations/1", version: "x", reservations: [{ id: "a", kind: "path", match: [], note: "" }], evaluations: [{ id: "e", reserves: ["b"] }] })).toThrow(/unknown b/);
    expect(() => reservedBecause(items[0]!, registry(), "usx-vs", {})).toThrow(/list eval\/dev-pool\/used.json not provided/);
  });
});

describe("KISO-4: frozen-commit cleanliness", () => {
  const KIT_COMMIT = /^KIT_COMMIT=([0-9a-f]{40})$/m.exec(readFileSync(join(ROOT, "deploy/bench-vm/benchvm.sh"), "utf8"))![1]!;
  const armOf = (commit: string): ArmSources => {
    const tree = git(["ls-tree", "-r", "--name-only", commit]).split("\n").filter(Boolean);
    const migrations = tree.filter((p) => /^db\/(migrations|drafts)\/.*\.sql$/.test(p)).map((p) => ({ path: p, text: git(["show", `${commit}:${p}`]) }));
    return { tree, mounts: [], tables: [], migrations };
  };
  for (const [name, commit] of [["F (frozen engines, 88031fc)", "88031fc17af99323dec69fc165cba960fef94702"], ["the bench-VM kit commit (benchvm.sh KIT_COMMIT)", KIT_COMMIT]] as const)
    it(`${name}: no library data path, no migration or draft creating a library table`, () => {
      const c = checkArmDataSources(armOf(commit), { mounts: [], tables: [] }, []);
      expect(c.refusals).toEqual([]); expect(c.arm_data_sources.library).toBe("absent");
    });
  it("the current commit carries library data, so the checker refuses it as F (a sealed run must use a tree without library/)", () => {
    const c = checkArmDataSources(armOf("HEAD"), { mounts: [], tables: [] }, []);
    expect(c.ok).toBe(false); expect(c.refusals.some((r) => r.startsWith("library data path in the tree: library/"))).toBe(true);
    expect(c.refusals.filter((r) => /creates library table/.test(r))).toEqual([]);
  });
});

describe("KISO-5: target-overlap check (near-duplicate guard and repository-level reservation)", () => {
  const lib = CANARY_ITEMS.map((c) => ({ id: c.id, text: c.text }));
  it("a copy, a renamed copy and a repository@commit match are found; unrelated code is not", () => {
    const renamed = CANARY_ITEMS[0]!.text.replace(/Canary_k1/g, "Other").replace(/\bx\b/g, "y").replace(/\/\/.*\n/, "");
    const o = nearDuplicates(lib, [{ id: "copy", text: CANARY_ITEMS[1]!.text }, { id: "renamed", text: renamed }, { id: "unrelated", text: "pragma solidity ^0.8.20;\ninterface I { event E(address indexed a); function g(bytes32 h) external view returns (bool); }\n" }]);
    expect(o.filter((x) => x.target === "copy").map((x) => x.library)).toContain("k2");
    expect(o.find((x) => x.target === "renamed" && x.library === "k1")!.reasons).toContain("shape-hash");
    expect(o.filter((x) => x.target === "unrelated")).toEqual([]);
    expect(nearDuplicates([{ id: "a", text: "x", repository: "o/r", commit: "c1" }], [{ id: "t", text: "y", repository: "O/R", commit: "c1" }])[0]!.reasons).toEqual(["repository@commit"]);
    expect(shapeHash("contract A { uint a; }")).toBe(shapeHash("contract B { uint b; }"));
  });
  it("no library entry's content comes from a reserved repository; entries that only NAME a reserved repository are removed by the recall filter for the evaluations that reserve it", () => {
    const es = entries(); const reg = registry();
    for (const e of es.filter((x) => x.partition !== "withheld")) expect(reservedBecause({ id: e.id, repositories: [e.provenance.repository], paths: [e.provenance.path], names: [e.title], derived_from: [] }, reg, "usx-vs", LISTS), e.id).toEqual([]);
    const r = recall(es.map(itemOf), reg, "heldout5", LISTS);
    const namingBlind = es.filter((e) => e.referenced_repositories.some((x) => x.half === "blind-reserved")).map((e) => e.id).sort();
    expect(r.removed).toEqual(namingBlind);
    console.log(`KISO-5 repository level: ${es.length} entries; ${r.removed_count} removed for heldout5 (they name a blind-half repository); ${r.items.length} recallable`);
  });
  it("NOT DONE here: the custodian's run inside the evaluator environment (no evaluator VM in this environment; plan §4.3 KISO-5)", () => { expect(true).toBe(true); });
});

describe("KISO-6: canary grep", () => {
  const isText = (p: string) => !/\.(png|jpe?g|gif|pdf|ico|woff2?|zip|gz|age|bin)$/i.test(p);
  const SEALED_DIRS = /^eval\/(heldout|heldout2|heldout3|heldout4|benchmark-b|adjudications)\/|^eval\/dev\/specialist-probe\/answer-key\.json$/;
  it("0 sealed-set canaries in the library (its committed files, and the store when present)", () => {
    const files = git(["ls-files", "library"]).split("\n").filter(Boolean).map((p) => ({ path: p, text: readFileSync(join(ROOT, p), "utf8") }));
    const store = join(process.env["HOME"] ?? "/root", ".cache/agentsmith-library/entries");
    const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
    const stored = existsSync(store) ? walk(store).map((p) => ({ path: relative(store, p), text: readFileSync(p, "utf8") })) : [];
    expect(grepCanaries([...files, ...stored], SEALED_CANARY)).toEqual([]);
    console.log(`KISO-6: ${files.length} committed library files and ${stored.length} stored files searched for sealed canaries`);
  });
  it("0 library canaries in the repository outside the library records (sealed folders are never read and are excluded)", () => {
    const canaries = entries().map((e) => e.canary); expect(new Set(canaries).size).toBe(canaries.length);
    const tracked = git(["ls-files"]).split("\n").filter((p) => p && isText(p) && !p.startsWith("library/") && !SEALED_DIRS.test(p) && existsSync(join(ROOT, p)) && statSync(join(ROOT, p)).size < 4_000_000);
    const hits = grepCanaries(tracked.map((p) => ({ path: p, text: readFileSync(join(ROOT, p), "utf8") })), new RegExp(`${LIBRARY_CANARY_PREFIX} [0-9a-f]{32}`));
    expect(hits).toEqual([]);
  });
});

describe("KISO-7: tamper and restart", () => {
  it("an altered, missing or extra stored file is refused on re-hash; so is a manifest whose root does not match its rows", () => {
    const files = CANARY_ITEMS.map((c) => ({ path: `entries/${c.id}/vulnerable.sol`, sha256: sha256(readFileSync(join(canaryDir, "entries", c.id, "vulnerable.sol"))) }));
    const m = manifestOf(files); const read = (p: string) => (existsSync(join(canaryDir, p)) ? readFileSync(join(canaryDir, p)) : null);
    expect(verifyManifest(m, read, files.map((f) => f.path))).toEqual({ ok: true, refusals: [] });
    writeFileSync(join(canaryDir, "entries/k2/vulnerable.sol"), `${CANARY_ITEMS[1]!.text}// tampered\n`);
    expect(verifyManifest(m, read, files.map((f) => f.path)).refusals).toEqual(["altered: entries/k2/vulnerable.sol"]);
    expect(verifyManifest(m, read, [...files.map((f) => f.path), "entries/k9/x.sol"]).refusals).toContain("not in the manifest: entries/k9/x.sol");
    expect(verifyManifest({ ...m, files: m.files.slice(1) }, read, []).refusals[0]).toBe("manifest root does not match its rows");
    writeFileSync(join(canaryDir, "entries/k2/vulnerable.sol"), CANARY_ITEMS[1]!.text);
  });
  it("after a restart (the registry re-read from disk by a fresh loader) the reservation is still enforced, and a tampered registry changes the recorded hash", () => {
    const item: LibraryItem = { id: "c", repositories: ["scroll-tech/usx-contracts"], paths: [], names: [], derived_from: [] };
    const first = recall([item], registry(), "usx-vs", LISTS);
    const again = recall([item], loadRegistry(JSON.parse(readFileSync(REGISTRY_FILE, "utf8"))), "usx-vs", LISTS);
    expect(again).toEqual(first); expect(again.items).toEqual([]);
    const doc = JSON.parse(readFileSync(REGISTRY_FILE, "utf8")) as { reservations: Array<{ id: string; match: string[] }> };
    doc.reservations.find((r) => r.id === "usx-target")!.match = [];
    expect(reservationSetHash(loadRegistry(doc))).not.toBe(first.reservation_set_hash);
  });
});
