import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { buildRun, contestName, huntStatusView, runKind, validateHuntStatus, type HuntStatus } from "./status.js";
import { compile, STATUS_TS } from "../../../../scripts/hunt-status.js";
import { buildApp } from "../app.js";
import { AuthFailureLimiter } from "../auth.js";

// Made-up run records in the hunt engine's real shapes (run.json, results.json), including fields that must never leave the box.
const NOW = Date.parse("2026-12-08T06:00:00Z");
const run = { cfg: { target: "/home/box/hunt-engine/targets/2025-11-brix-money-hunt", budget_minutes: 45, library: "/home/box/hunt-library" }, started: "2026-12-08T16:13:31+11:00",
  stages: { stage0: { status: "ok", seconds: 8.3 }, stage1: { status: "ok", seconds: 29.7 }, stage2: { status: "error: [Errno 2] /home/box/x.json", seconds: 1226.3 }, stage3: { status: "ok", seconds: 328.4 } },
  tools: { moneymap: { status: "ok", seconds: 6.9, money_functions: 96 }, slither: { status: "ok", seconds: 6.9, findings: 39 } },
  new_stages: { shadow_ledger: { status: "ok", seconds: 773.2, leads: 0 } }, new_stages_enabled: ["shadow_ledger"], finished: "2026-12-08T16:57:07+11:00", notes: ["stage2 crashed: /home/box/secret"] };
const results = { target: "/home/box/hunt-engine/targets/2025-11-brix-money-hunt", target_commit: "79e36aeda1b0091fa3ecd96f398517b31603f5d2",
  tool_table: [{ stage: "stage2", tool: "medusa", phase: "short", rc: 7, seconds: 400, findings: 4 }, { stage: "stage2", tool: "medusa", phase: "long", rc: 7, seconds: 500, findings: 4 }, { stage: "stage2", tool: "ityfuzz", phase: "x", rc: "timeout", seconds: 232, findings: 0 }],
  findings: [{ title: "SECRET-FINDING restricted staking", property: "property_blacklist_frozen", evidence: ["src/Staking.sol:120"], root_cause_key: "k" }],
  new_stages: { summary: { shadow_ledger: { leads: 0, seconds: null } } } };

describe("hunt status export: an allow-list", () => {
  const r = buildRun({ id: "recheck-brix-20261208-161331", run, results, logs: [], lastActivity: NOW - 3600_000, now: NOW });
  it("keeps names, times, states, durations and counts", () => {
    expect(r).toMatchObject({ kind: "recheck", contest: "2025-11-brix-money", commit: "79e36aeda1b0", state: "finished", budget_minutes: 45 });
    expect(r.tools.find((t) => t.key === "moneymap")).toMatchObject({ status: "ran", signals: 96 });
    // two phases re-find the same breaks: the count is the most any phase reported, the time is the total
    expect(r.tools.find((t) => t.key === "medusa")).toMatchObject({ status: "ran", seconds: 900, signals: 4 });
    expect(r.tools.find((t) => t.key === "ityfuzz")!.status).toBe("timeout");
    expect(r.tools.find((t) => t.key === "echidna")!.status).toBe("did_not_finish"); // its stage crashed and left no row
    expect(r.tools.find((t) => t.key === "order_swap")!.status).toBe("skipped");
    expect(r.stages.find((s) => s.key === "stage2")!.status).toBe("error");
  });
  it("never carries a finding, a property, a code location or a box path", () => {
    const text = JSON.stringify(r);
    for (const bad of ["SECRET-FINDING", "property_blacklist_frozen", "Staking.sol", "/home/", "Errno", "secret"]) expect(text).not.toContain(bad);
    expect(validateHuntStatus({ schema: "agentsmith-hunt-status/1", exported_at: "2026-12-08T06:00:00Z", runs: [r] })).toEqual([]);
    expect(validateHuntStatus({ schema: "agentsmith-hunt-status/1", exported_at: "2026-12-08T06:00:00Z", runs: [{ ...r, title: "x" }] })).toContain("a finding field leaked into the record");
    expect(validateHuntStatus({ schema: "agentsmith-hunt-status/1", exported_at: "2026-12-08T06:00:00Z", runs: [{ ...r, contest: "/home/box/a" }] })).toContain("a box path leaked into the record");
  });
  it("a run with no finish time is running only while its files keep changing; a tool only while its log does", () => {
    const { finished: _f, ...open } = run;
    const live = buildRun({ id: "blind-x-1", run: open, results: null, logs: [{ name: "stage2-medusa-long.log", mtime: NOW - 30_000 }, { name: "stage1-slither.log", mtime: NOW - 900_000 }], lastActivity: NOW - 30_000, now: NOW });
    expect(live.state).toBe("running"); expect(live.tools.find((t) => t.key === "medusa")!.status).toBe("running"); expect(live.tools.find((t) => t.key === "slither")!.status).toBe("ran");
    expect(buildRun({ id: "blind-x-1", run: open, results: null, logs: [], lastActivity: NOW - 3 * 3600_000, now: NOW }).state).toBe("stopped");
  });
  it("names: run kind by prefix, contest from the target folder only", () => {
    expect(["blind-a", "recheck-a", "smoke-a", "ab-a-old", "rerun-a", "x"].map(runKind)).toEqual(["blind", "recheck", "smoke", "ab", "rerun", "other"]);
    expect(contestName("/home/box/t/2024-10-ramses-exchange-hunt")).toBe("2024-10-ramses-exchange"); expect(contestName("../<script>")).toBe("unnamed"); expect(contestName(null)).toBe("unnamed");
  });
});

describe("GET /v1/hunt/status", () => {
  it("the generated record is up to date with hunt-engine/status/hunt-status.json", () => {
    const root = join(import.meta.dirname, "../../../..");
    expect(readFileSync(join(root, STATUS_TS), "utf8")).toBe(compile(root));
  });
  it("serves a valid record and refuses to serve one that leaks", () => {
    const ok = huntStatusView(); expect(ok.problems).toEqual([]); expect(ok.generated_at).toBe(ok.exported_at);
    const bad = huntStatusView({ ...ok, runs: [{ title: "x" }] } as unknown as HuntStatus); expect(bad.runs).toEqual([]); expect(bad.problems.length).toBeGreaterThan(0);
  });
  it("needs the bearer token", async () => {
    const token = randomBytes(36).toString("base64url");
    const app = buildApp({ pool: undefined, apiBearerToken: token, hubAllowedHosts: [], limiter: new AuthFailureLimiter({ perClientMax: 1e6, globalMax: 1e6, windowMs: 60_000 }) });
    expect((await app.inject({ method: "GET", url: "/v1/hunt/status" })).statusCode).toBe(401);
    const res = await app.inject({ method: "GET", url: "/v1/hunt/status", headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(200); expect(res.json().schema).toBe("agentsmith-hunt-status/1");
  });
});
