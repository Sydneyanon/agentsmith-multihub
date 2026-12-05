// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import type { Api } from "../src/api.js";
import type { Ctx } from "../src/ctx.js";
import { scoutPanel, scoutStatus, type ScoutData, type Suggestion } from "../src/view-suggestions.js";

// The Scout panel (0053; Grok #3, #5, #6): owner Approve / Reject (optional one-line reason), status line from the run log, decided,
// dropped, capability gaps. Every link from the scout opens in the owner's browser only, without referrer or opener.
type Call = { method: string; path: string; body?: unknown };
function fakeCtx(data: ScoutData): Ctx & { calls: Call[] } {
  const calls: Call[] = [];
  const api: Api = {
    get: (async (path: string) => { calls.push({ method: "GET", path }); return data; }) as Api["get"],
    post: (async (path: string, body: unknown) => { calls.push({ method: "POST", path, body }); return {}; }) as Api["post"],
  };
  return { api, go: vi.fn(), calls } as never;
}
const sug = (id: string, over: Partial<Suggestion> = {}): Suggestion => ({ id, title: `SYNTHETIC ${id}`, url: `https://contests.example/${id}`, source_url: "https://x.com/s/status/1", platform: "Example",
  max_reward_text: "up to $40,000", scope_summary: "Vault.sol", code_url: "https://github.com/example/vault", deadline: "2026-12-31", kind: "contract", needed_capability: "rust-anchor", created_at: "2026-12-05T07:00:00Z",
  status: "suggested", decided_at: null, decision_note: null, program_id: null, next: "none", coverage: { covered: false, engines: [], reason: "capability gap: no engine works on rust targets" }, ...over });
const run = { id: "r1", started_at: "2026-12-05T07:00:00Z", finished_at: "2026-12-05T07:02:00Z", status: "succeeded" as const, error: null, posts_seen: 84, candidates: 5, kept: 3,
  dropped: [{ url: "https://x.com/s/status/9", reason: "SYNTHETIC not a security bounty" }], next_run_at: "2026-12-06T07:00:00Z", recorded_at: "2026-12-05T07:02:01Z" };
const DATA: ScoutData = { runs: [run], items: [sug("a"), sug("b", { status: "approved", program_id: "0b6c3c0e-8d7e-4c55-9d38-5f0f8f1f3a11", next: "in the intake", decided_at: "2026-12-05T08:00:00Z" }),
  sug("c", { status: "rejected", decision_note: "SYNTHETIC out of scope", decided_at: "2026-12-05T08:01:00Z" })],
  gaps: [{ capability: "rust-anchor", reason: "r", count: 3, reward_usd_max: 40000, reward_usd_total: 120000, reward_unknown: 0, proposal_due: true, due_reason: "d" }], rules: { per_day: 50, gap_count: 3, gap_reward_usd: 50000 } };
const settle = (el: HTMLElement) => vi.waitFor(() => expect(el.querySelector(".sg-status")).not.toBeNull());

describe("the Scout panel", () => {
  it("the status line reads the run log in plain words", () => {
    expect(scoutStatus([])).toBe("The scout hasn't run yet.");
    expect(scoutStatus([run])).toMatch(/^Last run .+, looked at 84 posts, kept 3, dropped 81\. Next run .+\.$/);
    expect(scoutStatus([{ ...run, status: "failed", error: "X search timed out" }])).toMatch(/^Last run failed \(.+\): X search timed out\.$/);
  });
  it("waiting, decided, dropped and gaps; only waiting cards have buttons; ids only under Details", async () => {
    const c = fakeCtx(DATA); const el = scoutPanel(c); document.body.append(el); await settle(el);
    const waiting = [...el.querySelectorAll(".sg-list")][0]!.querySelectorAll(".sg-card");
    expect([...waiting].map((x) => (x as HTMLElement).dataset["status"])).toEqual(["suggested"]);
    expect(waiting[0]!.querySelectorAll("button")).toHaveLength(3); // Approve, Reject…, and the hidden Reject inside the reason box
    expect(el.querySelector(".sg-decided")!.querySelectorAll(".sg-card button")).toHaveLength(0);
    expect(el.querySelector(".sg-decided")!.textContent).toContain("Handed to the pipeline.");
    expect(el.querySelector(".sg-decided")!.textContent).toContain("SYNTHETIC out of scope");
    expect(el.querySelector(".sg-dropped")!.textContent).toContain("SYNTHETIC not a security bounty");
    expect(el.querySelector(".sg-gaps")!.textContent).toMatch(/rust anchor: 3 bounties, largest \$40,000\. engine proposal due/);
    for (const card of el.querySelectorAll(".sg-card")) expect([...card.childNodes].filter((n) => !(n as Element).matches?.("details")).map((n) => n.textContent).join(" ")).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
    expect([...el.querySelectorAll(".sg-card")].map((c) => c.textContent).join(" ")).not.toContain(",https://"); // links render as links, never as raw text
    for (const a of el.querySelectorAll<HTMLAnchorElement>('a[target="_blank"]')) expect(a.rel).toBe("noopener noreferrer nofollow");
  });
  it("Approve posts no body; Reject posts the one-line reason, or nothing when left empty", async () => {
    const c = fakeCtx(DATA); const el = scoutPanel(c); document.body.append(el); await settle(el);
    const card = el.querySelector('.sg-card[data-status="suggested"]')!;
    (card.querySelector(".sg-actions .btn-primary") as HTMLButtonElement).click();
    const open = [...card.querySelectorAll("button")].find((b) => b.textContent === "Reject…")!; open.click();
    const box = card.querySelector(".sg-reject") as HTMLElement; expect(box.hidden).toBe(false);
    (box.querySelector("input") as HTMLInputElement).value = "  SYNTHETIC not ours  ";
    (box.querySelector("button") as HTMLButtonElement).click();
    await vi.waitFor(() => expect(c.calls.filter((x) => x.method === "POST")).toHaveLength(2));
    expect(c.calls.filter((x) => x.method === "POST")).toEqual([{ method: "POST", path: "/v1/bounties/suggestions/a/approve", body: {} }, { method: "POST", path: "/v1/bounties/suggestions/a/reject", body: { note: "SYNTHETIC not ours" } }]);
  });
  it("the strip on By priority is hidden while nothing waits, and shows at most 3", async () => {
    const none = scoutPanel(fakeCtx({ ...DATA, items: DATA.items.filter((x) => x.status !== "suggested") }), true); document.body.append(none);
    await vi.waitFor(() => expect(none.querySelector(".freshness")).not.toBeNull()); expect(none.hidden).toBe(true);
    const many = scoutPanel(fakeCtx({ ...DATA, items: ["p", "q", "r", "s"].map((i) => sug(i)) }), true); document.body.append(many);
    await vi.waitFor(() => expect(many.hidden).toBe(false));
    expect(many.querySelectorAll(".sg-card")).toHaveLength(3); expect(many.textContent).toContain("All 4 waiting");
  });
});
