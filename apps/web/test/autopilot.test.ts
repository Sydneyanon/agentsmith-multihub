// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { autopilotStrip, isAutopilot, ruleText, type Autopilot } from "../src/view-autopilot.js";

// Test fixtures only (shape of GET /v1/autopilot).
const NOW = Date.parse("2026-12-03T10:00:00Z");
const ap = (over: Partial<NonNullable<Autopilot["control"]>> = {}): Autopilot => ({
  installed: true, policy_version: "agentsmith-autopilot/1",
  control: { enabled: true, daily_cap: 5, started_last_24h: 2, ...over },
  queue: [
    { programme_id: "a", project: "Busy", repository: "busy/x", score: 80, components: {}, explanation: ["p"], analysed_before: false, active_run: true },
    { programme_id: "b", project: "Vault", repository: "acme/vault", score: 70.3, components: {}, explanation: ["priority 32"], analysed_before: false, active_run: false },
  ],
  verdicts: [
    { id: "1", repository: "acme/old", project_name: "Old", commit_sha: "c", verdict: "fail", failed: ["not_already_analysed"], research_score: 40, evaluated_at: "2026-12-03T09:00:00Z", run_id: null, run_status: null },
    { id: "2", repository: "acme/vault", project_name: "Vault", commit_sha: "d", verdict: "pass", failed: [], research_score: 70, evaluated_at: "2026-12-03T08:00:00Z", run_id: "r1", run_status: "succeeded" },
  ],
});

describe("autopilot strip", () => {
  it("shows ON, the cap meter, and the next target that is not already running", () => {
    const el = autopilotStrip(ap(), () => undefined, NOW);
    expect(el.className).toContain("ap-on");
    expect(el.querySelector(".ap-state")!.textContent).toBe("ON");
    expect(el.querySelectorAll(".ap-meter i")).toHaveLength(5); expect(el.querySelectorAll(".ap-meter i.used")).toHaveLength(2);
    expect(el.querySelector(".ap-next")!.textContent).toContain("Vault (70.3)");
  });
  it("names refused rules in plain words and links a passed check to its run", () => {
    const el = autopilotStrip(ap(), () => undefined, NOW);
    expect(el.querySelector(".ap-verdicts .fail")!.textContent).toContain("this commit was already analysed");
    expect(el.querySelector<HTMLAnchorElement>(".ap-verdicts .pass a")!.getAttribute("href")).toBe("#/mission/run/r1");
  });
  it("shows CAP REACHED and OFF, and the switch asks for the opposite state once", () => {
    expect(autopilotStrip(ap({ started_last_24h: 5 }), () => undefined, NOW).querySelector(".ap-state")!.textContent).toBe("CAP REACHED");
    const asked: boolean[] = [];
    const off = autopilotStrip(ap({ enabled: false }), (v) => asked.push(v), NOW);
    expect(off.querySelector(".ap-state")!.textContent).toBe("OFF"); expect(off.querySelector(".ap-next")).toBeNull();
    const btn = off.querySelector<HTMLButtonElement>(".ap-switch")!; btn.click(); btn.click();
    expect(asked).toEqual([true]);
  });
  it("says so when the server has no autopilot, and guards the response shape", () => {
    expect(autopilotStrip({ installed: false, policy_version: "x" }, () => undefined, NOW).textContent).toContain("not installed");
    expect(isAutopilot({ installed: true })).toBe(true); expect(isAutopilot({ error: "x" })).toBe(false); expect(isAutopilot(null)).toBe(false);
    expect(ruleText("something_new")).toBe("something new");
  });
});
