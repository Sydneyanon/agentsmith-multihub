import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { computeReadiness, type GateDefs, type SourceRef } from "../../apps/api/src/brain/readiness.js";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { assign, canonical, DEV_POOL_FILE, DEV_POOL_PIN, DEV_POOL_SALT, exclusions, fixProblems, functionText, gitShow, identities, manifestOf, MAX_EXAMINED, PER_PROJECT, preflight, step5Problems, titleHit, tokenMatches, validRevision, type Candidate2 } from "./pairs-2.js";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

describe("rule /2 builder helpers", () => {
  it("extracts owner/repo identities from URLs and bare tokens, lowercased", () => {
    const s = identities('see https://github.com/Acme/Vault.git and "acme/router" in notes; path a/b/c is not one');
    expect(s.has("acme/vault")).toBe(true); expect(s.has("acme/router")).toBe(true); expect(s.has("a/b")).toBe(false);
  });
  it("matches a name token as a whole word only", () => {
    expect(tokenMatches("scroll-tech/usx-contracts", "usx")).toBe(true);
    expect(tokenMatches("acme/usxfoo", "usx")).toBe(false);
  });
  it("keeps at most two pairs per project, by the rule's hash rank", () => {
    const xs = ["p1", "p2", "p3", "p4"].map((id) => ({ id, project: "o/r" })).concat([{ id: "q1", project: "o/s" }]);
    const out = assign(xs);
    expect(out.filter((x) => x.project === "o/r")).toHaveLength(PER_PROJECT);
    expect(out.filter((x) => x.project === "o/s")).toHaveLength(1);
    expect(assign([...xs].reverse()).map((x) => x.id).sort()).toEqual(out.map((x) => x.id).sort());
  });
});

describe("Grok b06039ef #7 B1-B8", () => {
  it("B1: the label serializer keeps nested fields, keys sorted at every level", () => {
    const rec = { id: "x", location: { function: "withdraw", contract: "Vault" }, provenance: { path: "src/Vault.sol", repository: "r" }, confirmation: { levels: ["report", "fix-commit"] } };
    const out = JSON.parse(canonical(rec));
    expect(out.location.function).toBe("withdraw"); expect(out.provenance.path).toBe("src/Vault.sol"); expect(out.confirmation.levels).toEqual(["report", "fix-commit"]);
    expect(canonical(rec)).toBe(canonical({ provenance: { repository: "r", path: "src/Vault.sol" }, confirmation: { levels: ["report", "fix-commit"] }, location: { contract: "Vault", function: "withdraw" }, id: "x" }));
    // the old serializer (array replacer) loses them: what /1 wrote
    const old = JSON.parse(JSON.stringify(rec, Object.keys(rec).sort()));
    expect(old.location).toEqual({}); expect(old.provenance).toEqual({});
  });
  it("B2: equal versions, a non-descendant fix or an unchanged labelled function is not a verified fix", () => {
    const c = { vulnerable_sha256: "a", fixed_sha256: "b", vulnerable_commit: "v", fixed_commit: "f", location: { function: "withdraw" } } as unknown as Candidate2;
    const V = Buffer.from("contract A { function withdraw() external { x = 1; } function other() {} }"), F = Buffer.from("contract A { function withdraw() external { require(ok); x = 1; } }");
    expect(fixProblems(c, V, F, () => true)).toEqual([]);
    expect(fixProblems(c, V, F, () => false)).toContain("the fix commit does not descend from the vulnerable commit");
    expect(fixProblems(c, V, V, () => true)).toContain("labelled function unchanged by the fix");
    expect(fixProblems({ ...c, fixed_sha256: "a", fixed_commit: "v" } as Candidate2, V, F, () => true)).toEqual(expect.arrayContaining(["vulnerable and fixed sha256 are equal", "vulnerable and fixed commits are equal"]));
    expect(fixProblems({ ...c, location: { function: "gone" } } as unknown as Candidate2, V, F, () => true)).toContain("labelled function not in the vulnerable version");
    expect(functionText("interface I { function f(uint a) external; } contract C { function f(uint a) { if (a) { b(); } } }", "f")).toContain("{ if (a) { b(); } }");
  });
  it("B3: the source is the finding or report URL on an allowed host and path, not any URL naming an auditor", () => {
    const ok = { class: "signature", severity: "High", finding_url: "https://github.com/code-423n4/2024-01-x-findings/issues/1", path: "src/A.sol" } as Candidate2;
    expect(step5Problems(ok)).toEqual([]);
    for (const u of ["https://audits.sherlock.xyz/contests/1", "https://github.com/sherlock-audit/2024-x-judging/issues/2", "https://github.com/acme/v/security/advisories/GHSA-aaaa-bbbb-cccc", "https://blog.openzeppelin.com/x-audit"])
      expect(step5Problems({ ...ok, finding_url: u } as Candidate2), u).toEqual([]);
    for (const u of ["https://github.com/OpenZeppelin/openzeppelin-contracts/commit/abc", "https://example.com/code4rena", "https://github.com/acme/sherlock-notes", "https://evil.example/?u=https://code4rena.com/"])
      expect(step5Problems({ ...ok, finding_url: u } as Candidate2), u).toEqual(["finding or report URL not on an allowed audit host"]);
    // a fix or confirmation URL on an audit host does not count
    expect(step5Problems({ ...ok, finding_url: "https://example.com/x", fix_url: "https://github.com/code-423n4/x", confirmation_urls: "https://code4rena.com/reports/x" } as Candidate2)).toHaveLength(1);
    expect(step5Problems({ ...ok, class: "arithmetic", severity: "Low", finding_url: "https://example.com", path: "a.vy" } as Candidate2)).toHaveLength(4);
  });
  it("B4/B5: budget, first-candidate time and an existing pairs/ directory fail closed", () => {
    expect(preflight(MAX_EXAMINED, "2026-12-06T00:00:00Z", false)).toBeNull();
    expect(preflight(MAX_EXAMINED + 1, "2026-12-06T00:00:00Z", false)).toMatch(/more than 60/);
    expect(preflight(10, undefined, false)).toMatch(/first-candidate-at/);
    expect(preflight(10, "yesterday", false)).toMatch(/first-candidate-at/);
    expect(preflight(10, "2026-12-06T00:00:00Z", true)).toMatch(/already holds pairs/);
  });
  it("B6/B7: Library titles match by owner/repo tokens; every matching source is counted", () => {
    const titles = ["Angle Protocol price manipulation", "Euler Finance donation attack", "Some Vault exploit"];
    expect(titleHit("angleprotocol/angle-transmuter", titles)).toBe(true);
    expect(titleHit("euler-xyz/euler-contracts", titles)).toBe(true);
    expect(titleHit("acme/vault", titles)).toBe(false); // generic words name no project
    const ex = exclusions("euler-xyz/euler-contracts", [["a", new Set(["euler-xyz/euler-contracts"])], ["b", new Set(["euler-xyz/euler-contracts"])], ["c", new Set()]], ["euler"],
      [["sealed sets (hash)", "salt:", new Set([sha("salt:euler-xyz/euler-contracts")])]], titles);
    expect(ex).toEqual(["a", "b", "eval/reserved-sources.json (name tokens)", "sealed sets (hash)", "library DeFiHackLabs titles (tokens)"]);
  });
  it("B8: readiness G2 accepts a manifest the builder produced, after a write and read", () => {
    const ROOT = resolve(__dirname, "../..");
    const ref = (path: string): SourceRef => ({ path, commit: "abc1234", sha256: "0".repeat(64) });
    const defs = JSON.parse(readFileSync(join(ROOT, "eval/loop/readiness-gates.json"), "utf8")) as GateDefs;
    const pairs = Array.from({ length: 10 }, (_, i) => ({ vulnerable_sha256: sha(`v${i}`), fixed_sha256: sha(`f${i}`), label_sha256: sha(`l${i}`) }));
    const m2 = JSON.parse(`${JSON.stringify(manifestOf({ schema: "made-up", rule: "agentsmith-n12-heldout/2", sealed: true, pairs, counts: { pairs: 10, projects: 6, by_class: { reentrancy: 5, "signature-replay": 5 }, projects_by_class: { reentrancy: 3, "signature-replay": 3 }, insufficient: [] }, notes: { first_candidate_at: "2026-12-06T00:00:00Z" } }), null, 1)}\n`);
    const b1 = { schema: "s", pairs: [{ vulnerable_sha256: sha("other") }], counts: { pairs: 15, projects: 7 } };
    const m1 = { ...b1, manifest_sha256: sha(JSON.stringify(b1)) };
    const g2 = computeReadiness({ defs: { ref: ref("eval/loop/readiness-gates.json"), value: defs }, heldoutManifest: { ref: ref("m1.json"), value: m1 }, heldoutManifest2: { ref: ref("m2.json"), value: m2 }, trackedSha256: new Set() }).gates.find((g) => g.id === "G2")!;
    expect(g2.status).toBe("pass");
    expect(computeReadiness({ defs: { ref: ref("eval/loop/readiness-gates.json"), value: defs }, heldoutManifest: { ref: ref("m1.json"), value: m1 }, heldoutManifest2: { ref: ref("m2.json"), value: { ...m2, counts: { ...m2.counts, pairs: 11 } } }, trackedSha256: new Set() }).gates.find((g) => g.id === "G2")!.status).toBe("fail");
  });
});

describe("amendment 2: the development-pool hash file is pinned (Grok b06039ef #19)", () => {
  it("the pin is the committed file's sha256, its count matches, and no eval/dev-pool path remains in the builder", () => {
    const ROOT = resolve(__dirname, "../..");
    const text = readFileSync(join(ROOT, DEV_POOL_FILE), "utf8"); const f = JSON.parse(text) as { salt_prefix: string; count: number; sha256: string[] };
    expect(sha(text)).toBe(DEV_POOL_PIN); expect(DEV_POOL_PIN).toBe("61e152a545f3217da6ddf888222efa91c7ffe8c77f04243a5710249ed23e91e7");
    expect(f.salt_prefix).toBe(DEV_POOL_SALT); expect(f.count).toBe(f.sha256.length); expect(f.count).toBe(40);
    expect(readFileSync(join(ROOT, "scripts/calibration/pairs-2.ts"), "utf8")).not.toContain("eval/dev-pool");
  });
});

describe("rule /1 label structure check (B1)", () => {
  it("counts non-empty keys and shows what the old serializer kept", async () => {
    const { keyCounts } = await import("./label-check-1.js");
    const rec = { id: "x", location: { contract: "C", function: "f", lines: [1, 2] }, provenance: { path: "a.sol", repository: "r", fixed_commit: "c" }, confirmation: { levels: ["report"], finding: "u" } };
    const fresh = keyCounts([JSON.parse(canonical(rec))]); const old = keyCounts([JSON.parse(JSON.stringify(rec, Object.keys(rec).sort()))]);
    expect(Object.values(fresh).every((n) => n === 1)).toBe(true);
    expect(Object.values(old).every((n) => n === 0)).toBe(true);
  });
});

describe("rule /2 label check (Grok #24 step 10)", () => {
  it("FULL only when every label is in the manifest, complete, and its function is present and changed; counts only", async () => {
    const { labelCounts } = await import("./label-check-2.js");
    const V = "contract A { function withdraw() external { x = 1; } }", F = "contract A { function withdraw() external { require(ok); x = 1; } }";
    const rec = (fn: string) => canonical({ id: "x", location: { contract: "A", function: fn, lines: [1, 1] }, provenance: { path: "a.sol", repository: "r", fixed_commit: "c" }, confirmation: { levels: ["report"], finding: "u" } });
    const pair = (label: string, v = V, f = F) => ({ label, vulnerable: v, fixed: f });
    const man = (p: { label: string; vulnerable: string; fixed: string }) => ({ vulnerable_sha256: sha(p.vulnerable), fixed_sha256: sha(p.fixed), label_sha256: sha(p.label) });
    const good = pair(rec("withdraw"));
    expect(labelCounts([good], [man(good)]).full).toBe(true);
    const unchanged = pair(rec("withdraw"), V, V); expect(labelCounts([unchanged], [man(unchanged)]).full).toBe(false);
    const missing = pair(rec("gone")); expect(labelCounts([missing], [man(missing)]).full).toBe(false);
    const old = pair(JSON.stringify(JSON.parse(rec("withdraw")), ["id", "location", "provenance", "confirmation"])); // the /1 serializer: nested keys dropped
    expect(labelCounts([old], [man(old)]).full).toBe(false);
    expect(labelCounts([good], [man(pair(rec("other")))]).full).toBe(false); // not the manifest's label
    expect(labelCounts([], []).full).toBe(false);
    const g2 = pair(rec("withdraw"), V.replace("x = 1", "x = 2"), F.replace("x = 1", "x = 2")), g3 = pair(rec("withdraw"), V.replace("x = 1", "x = 3"), F.replace("x = 1", "x = 3"));
    expect(labelCounts([good, g2, g3], [man(good), man(g2), man(g3)]).full).toBe(true);
    expect(labelCounts([good, good, good], [man(good), man(g2), man(g3)]).full).toBe(false); // Grok #28.2: three copies of one pair are not FULL
    expect(labelCounts([good, good], [man(good), man(good)]).full).toBe(false); // a repeated manifest entry is not a set of distinct pairs
    const out = labelCounts([good], [man(good)]).lines.map(([k]) => k).join(" ");
    expect(out).not.toMatch(/withdraw|a\.sol|report/); // labels of counts only, never a value
  });
});


describe("rule /2 builder: git show input (Grok b06039ef #39)", () => {
  it("refuses an empty or malformed commit or path before git runs", () => {
    expect(validRevision("", "")).toBe(false);
    expect(validRevision("", "src/A.sol")).toBe(false);
    expect(validRevision("abc1234", "")).toBe(false);
    expect(validRevision(undefined, "src/A.sol")).toBe(false);
    expect(validRevision("abc1234", "-x")).toBe(false);
    expect(validRevision("abc1234", "/etc/passwd")).toBe(false);
    expect(validRevision("HEAD", "src/A.sol")).toBe(false);
    expect(validRevision("abc1234:x", "src/A.sol")).toBe(false);
    expect(validRevision("abc1234", "src/A.sol")).toBe(true);
    expect(gitShow(".", "", "")).toBeNull();
  });
  it("reads a real file at a real commit and returns null for a missing path", () => {
    const head = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
    expect(gitShow(".", head, "package.json")?.length).toBeGreaterThan(0);
    expect(gitShow(".", head, "no/such/file.sol")).toBeNull();
  });
});
