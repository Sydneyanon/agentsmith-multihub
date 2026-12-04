import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { verify, type Claim, type Prereg } from "./sentinel.js";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
type C = { entry: string; version: string; engine: string; state: string; outcome: string | null };
const ran = (entry: string, version: string, engine: string, outcome: string): C => ({ entry, version, engine, state: "ran", outcome });

/** a disposable world: 6 eval entries, 2 dev entries; the baseline finds e1,e2; the candidate also finds e3,e4 */
function world(over: { candidate?: C[]; claimed?: Partial<Claim["claimed"]>; prereg?: Partial<Prereg>; git?: "prereg-first" | "results-first" | "none"; tamper?: boolean } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "sentinel-"));
  const evals = ["e1", "e2", "e3", "e4", "e5", "e6"];
  const prereg: Prereg = { experiment: "X-1", evaluation_entries: evals, development_entries: ["d1", "d2"], min_eval_units: 5, min_gain: 1, max_fp_increase: 0, ...over.prereg };
  const baseline: C[] = evals.flatMap((e) => [ran(e, "vulnerable", "slither", e === "e1" || e === "e2" ? "detected" : "missed"), ran(e, "fixed", "slither", "quiet")]);
  const candidate: C[] = over.candidate ?? evals.flatMap((e) => [ran(e, "vulnerable", "slither", ["e1", "e2", "e3", "e4"].includes(e) ? "detected" : "missed"), ran(e, "fixed", "slither", "quiet")]);
  const files: Record<string, string> = { "prereg.json": JSON.stringify(prereg), "baseline.json": JSON.stringify({ cells: baseline }), "candidate.json": JSON.stringify({ cells: candidate }) };
  const git = over.git ?? "prereg-first";
  const g = (...a: string[]) => execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...a], { cwd: dir, stdio: "ignore" });
  if (git !== "none") g("init", "-q");
  const order = git === "results-first" ? ["baseline.json", "candidate.json", "prereg.json"] : ["prereg.json", "baseline.json", "candidate.json"];
  let t = 1_800_000_000;
  for (const f of order) { writeFileSync(join(dir, f), files[f]!); if (git !== "none") { g("add", f); execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", f], { cwd: dir, stdio: "ignore", env: { ...process.env, GIT_COMMITTER_DATE: `${t} +0000`, GIT_AUTHOR_DATE: `${t} +0000` } }); t += 60; } }
  const claim: Claim = {
    schema: "agentsmith-sentinel-claim/1", experiment: "X-1", engines: ["slither"],
    prereg: { path: "prereg.json", sha256: sha(files["prereg.json"]!) }, baseline_cells: { path: "baseline.json", sha256: sha(files["baseline.json"]!) },
    candidate_cells: { path: "candidate.json", sha256: sha(files["candidate.json"]!) },
    claimed: { baseline_found: 2, candidate_found: 4, baseline_fixed_fp: 0, candidate_fixed_fp: 0, ...over.claimed },
  };
  if (over.tamper) writeFileSync(join(dir, "candidate.json"), files["candidate.json"]!.replace("missed", "detected"));
  writeFileSync(join(dir, "claim.json"), JSON.stringify(claim));
  return { dir, run: () => verify(join(dir, "claim.json"), { repo: dir }) };
}

describe("Sentinel verifies a claimed improvement independently", () => {
  it("confirms a true gain, recomputed from the raw cells", () => {
    const v = world({ git: "prereg-first" }).run();
    expect(v.verdict).toBe("confirmed");
    expect(v.recomputed).toMatchObject({ baseline_found: 2, candidate_found: 4, gained: ["e3", "e4"], lost: [] });
  });
  it("rejects a planted false claim: the numbers are inflated", () => {
    const v = world({ claimed: { candidate_found: 6 } }).run();
    expect(v.verdict).toBe("rejected");
    expect(v.checks.find((c) => c.check === "claimed numbers equal recomputed")).toMatchObject({ ok: false });
  });
  it("rejects a gain bought with false positives on fixed versions", () => {
    const evals = ["e1", "e2", "e3", "e4", "e5", "e6"];
    const candidate = evals.flatMap((e) => [ran(e, "vulnerable", "slither", ["e1", "e2", "e3", "e4"].includes(e) ? "detected" : "missed"), ran(e, "fixed", "slither", e === "e3" ? "false-alarm" : "quiet")]);
    const v = world({ candidate, claimed: { candidate_fixed_fp: 1 } }).run();
    expect(v.verdict).toBe("rejected");
    expect(v.checks.find((c) => c.check === "fixed-version false positives")).toMatchObject({ ok: false });
  });
  it("rejects a gain that loses something the baseline found", () => {
    const evals = ["e1", "e2", "e3", "e4", "e5", "e6"];
    const candidate = evals.flatMap((e) => [ran(e, "vulnerable", "slither", ["e2", "e3", "e4", "e5"].includes(e) ? "detected" : "missed"), ran(e, "fixed", "slither", "quiet")]);
    expect(world({ candidate }).run()).toMatchObject({ verdict: "rejected", recomputed: { lost: ["e1"] } });
  });
  it("rejects tampered results, evaluation entries seen in development, a prereg written after the results, and a prereg never committed", () => {
    expect(world({ git: "none" }).run().checks.at(-1)).toMatchObject({ check: "prereg committed before candidate results", ok: false });
    expect(world({ tamper: true }).run().checks.at(-1)).toMatchObject({ check: "hash candidate.json", ok: false });
    expect(world({ prereg: { development_entries: ["d1", "e3"] } }).run().verdict).toBe("rejected");
    const late = world({ git: "results-first" }).run();
    expect(late.verdict).toBe("rejected");
    expect(late.checks.at(-1)).toMatchObject({ check: "prereg committed before candidate results", ok: false });
  });
  it("says insufficient, not confirmed, below the preregistered sample size", () => {
    expect(world({ prereg: { min_eval_units: 10 } }).run().verdict).toBe("insufficient");
  });
  it("imports nothing but Node built-ins (no engine, Brain, loop or grader code can shape a verdict)", () => {
    for (const f of readdirSync(__dirname).filter((x) => x.endsWith(".ts") && !x.endsWith(".test.ts"))) {
      const imports = [...readFileSync(join(__dirname, f), "utf8").matchAll(/(?:import|from)\s*\(?\s*["']([^"']+)["']/g)].map((m) => m[1]!);
      expect(imports.filter((i) => !i.startsWith("node:")), f).toEqual([]);
    }
  });
});
