import { describe, expect, it } from "vitest";
import { isPublicRequest } from "../auth.js";
import { renderLiveTv, type LiveTv, type TvRun } from "./live-tv.js";

// Test fixtures only (made-up runs in the shape liveTvData returns).
const run = (over: Partial<TvRun> = {}): TvRun => ({ id: "00000000-0000-4000-8000-000000000001", status: "running", repository: "acme/vault", bounty_id: null, project_name: null,
  started_at: "2026-12-05T08:00:00Z", ended_at: null, steps: [{ key: "acquire_repository", status: "succeeded", live: false, started_at: "2026-12-05T08:00:01Z", completed_at: "2026-12-05T08:00:05Z" },
    { key: "analyze_structure", status: "running", live: true, started_at: "2026-12-05T08:00:06Z", completed_at: null }], ...over });
const tv = (over: Partial<LiveTv> = {}): LiveTv => ({ generated_at: "2026-12-05T08:01:00Z", active: [run()], last_finished: null, ...over });

describe("Live investigation TV page (GET /hub/live-tv)", () => {
  it("is plain server-rendered HTML: no script, no inline style, the CSS asset, a refresh, each step with its status", () => {
    const html = renderLiveTv(tv());
    expect(html).not.toMatch(/<script|style=|<style/i);
    expect(html).toContain('<link rel="stylesheet" href="/hub/assets/live-tv.css">'); expect(html).toContain('http-equiv="refresh" content="30"');
    expect(html).toContain('<td class="nm">ACQUIRE</td><td class="st">succeeded</td>'); expect(html).toContain('<td class="nm">STRUCTURAL</td><td class="st">running</td>');
    expect(html).toContain("TEST</span> acme/vault"); expect(html).toContain("REPRODUCER</td><td class=\"st\">not recorded for this run");
    expect(html).toContain("updated 2026-12-05 08:01:00 UTC");
  });
  it("labels a bounty-linked run LIVE with its project, and every other run TEST", () => {
    expect(renderLiveTv(tv({ active: [run({ bounty_id: "b1", project_name: "Acme Bounty" })] }))).toContain('<span class="lbl live">LIVE · Acme Bounty</span>');
    expect(renderLiveTv(tv())).toContain('<span class="lbl test">TEST</span>');
  });
  it("idle shows the last completed run; with no run record at all it says so", () => {
    const idle = renderLiveTv(tv({ active: [], last_finished: run({ status: "succeeded", ended_at: "2026-12-05T07:00:00Z" }) }));
    expect(idle).toContain("Idle. Nothing is running."); expect(idle).toContain("ended 2026-12-05 07:00:00 UTC");
    expect(renderLiveTv(tv({ active: [] }))).toContain("Idle. Nothing is running, and there is no run record yet.");
  });
  it("escapes every value", () => {
    const html = renderLiveTv(tv({ active: [run({ repository: "<img src=x onerror=1>", bounty_id: "b", project_name: "\"'&" })] }));
    expect(html).not.toContain("<img"); expect(html).toContain("&lt;img src=x onerror=1&gt;"); expect(html).toContain("&quot;&#39;&amp;");
  });
  it("carries nothing sensitive: no code, lead claims, classes, functions, evaluator text, tokens or worker ids, even if a record had them", () => {
    const leaky = { ...run(), worker: "worker-secret-id", token: "tok-abc", files: [{ path: "a.sol", text: "contract Secret {}" }], leads: [{ class: "reentrancy", function: "withdrawBad", claim: "drains" }],
      steps: [{ ...run().steps[1]!, worker: "worker-secret-id", lease_owner: "worker-secret-id" }] } as unknown as TvRun;
    const html = renderLiveTv(tv({ active: [leaky] }));
    for (const s of ["worker-secret-id", "tok-abc", "contract Secret", "reentrancy", "withdrawBad", "drains", "a.sol"]) expect(html, s).not.toContain(s);
  });
  it("is behind the bearer token, like /v1 (not in the public route list)", () => {
    expect(isPublicRequest("GET", "/hub/live-tv")).toBe(false); expect(isPublicRequest("HEAD", "/hub/live-tv")).toBe(false);
  });
});
