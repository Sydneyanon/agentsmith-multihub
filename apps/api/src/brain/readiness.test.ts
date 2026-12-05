import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { computeReadiness, libraryDetection, readinessView, statusOf, type GateDefs, type ReadinessInputs, type SourceRef } from "./readiness.js";

const ROOT = resolve(__dirname, "../../../..");
const ref = (path: string): SourceRef => ({ path, commit: "abc1234", sha256: "0".repeat(64) });
const defs = (): GateDefs => JSON.parse(readFileSync(join(ROOT, "eval/loop/readiness-gates.json"), "utf8")) as GateDefs;
const base = (over: Partial<ReadinessInputs> = {}): ReadinessInputs => ({ defs: { ref: ref("eval/loop/readiness-gates.json"), value: defs() }, ...over });

describe("readiness status rule", () => {
  it("threshold not set beats everything; one failing threshold fails the gate; otherwise a missing source or an unmeasured threshold is in progress", () => {
    expect(statusOf([{ rule: "r", set_by: null, holds: true, reading: "" }], true)).toBe("threshold not set");
    expect(statusOf([{ rule: "r", set_by: "TSK", holds: true, reading: "" }], false)).toBe("in progress");
    expect(statusOf([{ rule: "r", set_by: "TSK", holds: false, reading: "" }, { rule: "s", set_by: "TSK", holds: null, reading: "" }], true)).toBe("fail");
    expect(statusOf([{ rule: "r", set_by: "TSK", holds: true, reading: "" }, { rule: "s", set_by: "TSK", holds: null, reading: "" }], true)).toBe("in progress");
    expect(statusOf([{ rule: "r", set_by: "TSK", holds: false, reading: "" }, { rule: "s", set_by: "TSK", holds: true, reading: "" }], true)).toBe("fail");
    expect(statusOf([{ rule: "r", set_by: "TSK", holds: true, reading: "" }], true)).toBe("pass");
  });

  it("with no sources at all, nothing passes: every gate is in progress", () => {
    const r = computeReadiness(base());
    expect(r.passed).toBe(0); expect(r.total).toBe(8);
    expect(new Set(r.gates.map((g) => g.status))).toEqual(new Set(["in progress"]));
  });

  it("G3 reads only a run record of the verified active image, and matches the listed non-blocking files by id", () => {
    const lock = { ...ref("deploy/tools/tools.lock.json"), sha256: "f".repeat(64) };
    const listed = [["sb-access-control-parity-wallet-bug-1|vulnerable", "no_pinned_solc"], ["sb-reentrancy-reentrancy-bonus|vulnerable", "slither_crashed"],
      ["sb-reentrancy-reentrancy-cross-function|vulnerable", "slither_crashed"], ["sb-unchecked-low-level-calls-0x89c1b3807d4c67df034fffb62f3509561218d30b|vulnerable", "slither_crashed"]] as const;
    const row = (id: string, reason: string | null) => ({ set: "smartbugs", id, analysed: reason === null, reason });
    const run = (o: { lockSha?: string; image?: string | undefined; rows?: ReturnType<typeof row>[]; rate?: number }) => ({ ref: ref("eval/brief/Q-018/x.json"),
      value: { tools_lock_sha256: o.lockSha ?? lock.sha256, ...(o.image === undefined ? {} : { image_id: o.image }), rows: o.rows ?? [...listed.map(([id, r]) => row(id, r)), row("sb-ok|vulnerable", null)],
        summary: { recovered: { files: 466, not_analysed: 86, failure_rate: o.rate ?? 0.185 } } } });
    const g3 = (cov: ReturnType<typeof run>[]) => computeReadiness(base({ toolsLock: lock, coverage: cov })).gates.find((g) => g.id === "G3")!;
    expect(g3([run({ image: undefined })]).status).toBe("in progress"); // the lock matches by value, but no image_id: not a run on the active image
    expect(g3([run({ lockSha: "e".repeat(64), image: "i" })]).status).toBe("in progress");
    expect(g3([run({ image: "i" })]).status).toBe("pass");
    // the same count of crashes, but a different file: never accepted by count
    const swapped = [...listed.slice(0, 3).map(([id, r]) => row(id, r)), row("sb-other|vulnerable", "slither_crashed"), row(listed[3][0], null)];
    expect(g3([run({ image: "i", rows: swapped })]).status).toBe("fail");
    expect(g3([run({ image: "i", rate: 0.26 })]).status).toBe("fail");
  });

  it("G5 fails now: a measured false-alarm rate over 5% fails the gate even while precision is unmeasured", () => {
    const rates = { ref: ref("eval/brief/N-13/rates.json"), value: { rates: { mutation: { structural: { analysed: 132, flagged: 3, rate: 0.023, kind: "claimed-class" }, slither: { analysed: 129, flagged: 56, rate: 0.434, kind: "claimed-class" } } } } };
    expect(computeReadiness(base({ rates })).gates.find((g) => g.id === "G5")!.status).toBe("fail");
    rates.value.rates.mutation.slither.rate = 0.04;
    expect(computeReadiness(base({ rates })).gates.find((g) => g.id === "G5")!.status).toBe("in progress");
  });

  it("G2 fails when a sealed file's hash is found in the repository tree", () => {
    const body = { schema: "s", pairs: [{ id: "p", vulnerable_sha256: "a".repeat(64) }], counts: { pairs: 15, projects: 7 } };
    const { createHash } = require("node:crypto") as typeof import("node:crypto");
    const m = { ...body, manifest_sha256: createHash("sha256").update(JSON.stringify(body)).digest("hex") };
    const g2 = (tree: string[]) => computeReadiness(base({ heldoutManifest: { ref: ref("m.json"), value: m }, trackedSha256: new Set(tree) })).gates.find((g) => g.id === "G2")!;
    // G2 v2: with slice /1 sound and no slice /2 yet, the gate is in progress; the v1 reading is kept in the note
    expect(g2([]).status).toBe("in progress"); expect(g2([]).note).toContain("Reading under v1 (/1 only): pass");
    expect(g2(["a".repeat(64)]).status).toBe("fail");
    expect(computeReadiness(base({ heldoutManifest: { ref: ref("m.json"), value: { ...m, manifest_sha256: "0" } }, trackedSha256: new Set() })).gates.find((g) => g.id === "G2")!.status).toBe("fail");
    // slice /2: passes only with >= 5 pairs per class from >= 3 projects and no hash shared with /1
    const mk2 = (byClass: Record<string, number>, proj: Record<string, number>, h: string) => { const b2 = { schema: "s2", pairs: [{ id: "q", fixed_sha256: h }], counts: { pairs: 10, projects: 6, by_class: byClass, projects_by_class: proj } }; return { ...b2, manifest_sha256: createHash("sha256").update(JSON.stringify(b2)).digest("hex") }; };
    const both = (m2: ReturnType<typeof mk2>) => computeReadiness(base({ heldoutManifest: { ref: ref("m.json"), value: m }, heldoutManifest2: { ref: ref("m2.json"), value: m2 }, trackedSha256: new Set() })).gates.find((g) => g.id === "G2")!.status;
    expect(both(mk2({ reentrancy: 5, "signature-replay": 5 }, { reentrancy: 3, "signature-replay": 3 }, "b".repeat(64)))).toBe("pass");
    expect(both(mk2({ reentrancy: 5, "signature-replay": 2 }, { reentrancy: 3, "signature-replay": 2 }, "b".repeat(64)))).toBe("fail");
    expect(both(mk2({ reentrancy: 5, "signature-replay": 5 }, { reentrancy: 3, "signature-replay": 3 }, "a".repeat(64)))).toBe("fail");
    expect(both(mk2({ reentrancy: 5, signature: 5 }, { reentrancy: 3, signature: 3 }, "b".repeat(64)))).toBe("pass"); // the alias counts
  });
});

describe("library detection (B5, Grok 15 D)", () => {
  it("is read from eval/brief/B5/honest-matrix.json as the file states it: union headline, per class, engines by engine, misses by reason", () => {
    const v = JSON.parse(readFileSync(join(ROOT, "eval/brief/B5/honest-matrix.json"), "utf8"));
    const ld = computeReadiness(base({ honestMatrix: { ref: ref("eval/brief/B5/honest-matrix.json"), value: v } })).library_detection!;
    expect(ld).toEqual(libraryDetection({ ref: ref("eval/brief/B5/honest-matrix.json"), value: v }));
    expect([ld.hit, ld.of, ld.file, ld.line_window]).toEqual([v.headline.detected_line_strict_class_strict, v.headline.of, v.per_engine.union.file, v.line_window]);
    expect(ld.by_class.reduce((a, c) => a + c.hit, 0)).toBe(ld.hit); expect(ld.by_class.reduce((a, c) => a + c.of, 0)).toBe(ld.of);
    for (const c of ld.by_class) expect([c.hit, c.of]).toEqual([v.by_class[c.class].union_line_strict_strict_class, v.by_class[c.class].entries]);
    expect(ld.engines.map((e) => e.engine)).toEqual(["structural", "slither", "union"]);
    expect(ld.missed.by_reason.reduce((a, r) => a + r.n, 0)).toBe(ld.missed.total); expect(ld.missed.total).toBe(ld.of - ld.hit);
    expect(computeReadiness(base()).library_detection).toBeUndefined();
  });
});

describe("the committed readiness record", () => {
  it("matches a fresh reading of the committed files (npx tsx scripts/readiness.ts)", async () => {
    const { render, GENERATED } = await import("../../../../scripts/readiness.js");
    expect(readFileSync(join(ROOT, GENERATED), "utf8")).toBe(render());
  }, 60_000);

  it("names a source commit for every gate it measures, and G4, G6 and G8 stay in progress with no source", () => {
    const r = readinessView();
    expect(r.total).toBe(8); expect(r.passed).toBe(r.gates.filter((g) => g.status === "pass").length);
    for (const g of r.gates) for (const s of g.source) expect(s.commit, `${g.id} ${s.path}`).toMatch(/^[0-9a-f]{7,}$/);
    for (const id of ["G4", "G6", "G8"]) expect(r.gates.find((g) => g.id === id)!.status).toBe("in progress");
    expect(r.library_detection?.source.path).toBe("eval/brief/B5/honest-matrix.json"); expect(r.library_detection!.source.commit).toMatch(/^[0-9a-f]{7,}$/);
  });
});
