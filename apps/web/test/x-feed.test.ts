// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import type { Api } from "../src/api.js";
import type { Ctx } from "../src/ctx.js";
import { boardBody, bountySheet, hackBoostText, type BoardActions, type BoardItem } from "../src/view-bounty-board.js";
import { renderCouncil } from "../src/view-council.js";
import { hacksBody, hacksTab, type HackNote } from "../src/view-hacks.js";
import { suggestionCard, type Suggestion } from "../src/view-suggestions.js";

/** The X bounty feed in the hub (0055), SYNTHETIC data only: plain-English trust, payout, bond, profit, hack boost, the owner's hunt
 * tick (a bond must be confirmed as the owner's decision), Dismiss, the Hacks panel and the narrow Grok token. */
type Call = { method: string; path: string; body?: unknown };
function fakeCtx(handler: (method: string, path: string) => unknown): Ctx & { calls: Call[] } {
  const calls: Call[] = [];
  const api: Api = {
    get: (async (path: string) => { calls.push({ method: "GET", path }); return handler("GET", path); }) as Api["get"],
    post: (async (path: string, body: unknown) => { calls.push({ method: "POST", path, body }); return handler("POST", path); }) as Api["post"],
  };
  return { api, go: vi.fn(), calls } as never;
}
const P = "00000000-0000-4000-8000-0000000000b1";
const x = (o: Partial<NonNullable<BoardItem["x"]>> = {}): NonNullable<BoardItem["x"]> => ({ suggestion_id: "00000000-0000-4000-8000-0000000000c1", status: "listed", trust_level: "official_link", trust_score: 65,
  trust_why: "official link to the project's bounty page", payout_model: null, bond_required: false, bond_text: null, unverified_link: null, poster: "safefndn", deadline: null, ...o });
const item = (o: Partial<BoardItem> = {}): BoardItem => ({ id: P, project: "SYNTHETIC Safe", key: null, priority: 50, reward: 1_000_000, status: "active", verification: "social_reported",
  eligibility: { tier: "needs_review", engineSuitable: false }, has_repository: false, chains: [], first_seen_at: "2026-12-08T00:00:00Z", sources: ["x-scout"], working: null,
  official_url: "https://placeholder.invalid/safe", trust: 65, expected_profit_usd: 12800, hack_boost: null, seen_on_x: "2026-12-08T10:00:00Z", bond: null, x: x(), hunt: null, ...o });
const acts = () => { const calls: Array<[string, unknown[]]> = []; const a: BoardActions = { hunt: (...args) => { calls.push(["hunt", args.slice(1)]); }, dismiss: () => { calls.push(["dismiss", []]); } }; return { a, calls }; };
const btn = (el: Element, text: string) => [...el.querySelectorAll("button")].find((b) => b.textContent === text) as HTMLButtonElement | undefined;

/** the sheet a tapped row opens */
const sheet = (b: BoardItem, a?: BoardActions) => bountySheet(b, () => undefined, a);

describe("the sheet a tapped row opens shows each X entry in plain words", () => {
  it("trust, who pays, expected profit, seen on X, and a clickable official page", () => {
    const el = sheet(item({ x: x({ payout_model: "self_hosted" }) }));
    const t = el.textContent!;
    expect(t).toContain("official link · trust 65"); expect(t).toContain("The project pays directly (no platform in between).");
    expect(t).toContain("Expected profit about $12,800."); expect(t).toContain("Seen on X, 8 Dec 2026."); expect(t).toContain("posted on X by @safefndn");
    const a = [...el.querySelectorAll<HTMLAnchorElement>(".bb-x a")].find((l) => l.textContent === "Official page")!;
    expect(a.href).toBe("https://placeholder.invalid/safe"); expect(a.rel).toBe("noopener noreferrer nofollow");
  });
  it("an unverified entry's link is plain text, never a link", () => {
    const el = sheet(item({ official_url: null, trust: 20, x: x({ trust_level: "unverified", trust_score: 20, unverified_link: "https://maybe.example/bounty" }) }));
    expect(el.textContent).toContain("unverified · trust 20");
    expect(el.textContent).toContain("Unverified link (not checked, so not clickable): https://maybe.example/bounty");
    expect([...el.querySelectorAll("a")].some((a) => a.getAttribute("href")?.includes("maybe.example"))).toBe(false);
  });
  it("a bond is shown prominently, in the row and in the hunt control; hunting it needs the owner's explicit decision", () => {
    const { a, calls } = acts();
    const bonded = item({ bond: { text: "1337 SAFE" }, x: x({ bond_required: true, bond_text: "1337 SAFE" }) });
    expect(boardBody({ total: 1, items: [bonded] }, new Set()).textContent).toContain("bond required");
    const el = sheet(bonded, a);
    expect(el.querySelector(".bb-bond")!.textContent).toMatch(/^Requires a bond: 1337 SAFE/);
    const hunt = btn(el, "Hunt this (requires a bond: your decision)")!;
    hunt.click();
    expect(calls).toEqual([]); // nothing is sent before the owner confirms
    const box = el.querySelector<HTMLElement>(".bb-confirm")!;
    expect(box.hidden).toBe(false); expect(box.textContent).toContain("This bounty requires a bond (1337 SAFE). Putting it up is your decision.");
    btn(el, "Yes, hunt it: my decision")!.click();
    expect(calls).toEqual([["hunt", [true, true]]]);
  });
  it("no bond: Hunt this sends at once; a selected one offers Stop hunting; Dismiss only for a listed X entry", () => {
    const { a, calls } = acts();
    const picked = item({ id: "00000000-0000-4000-8000-0000000000b2", x: null, hunt: { selected: true, decided_by: "operator", decided_at: "2026-12-08T11:00:00Z", bond_acknowledged: false } });
    const rows = [sheet(item({}), a), sheet(picked, a)];
    expect(boardBody({ total: 1, items: [picked] }, new Set()).querySelector(".bb-row")!.textContent).toContain("hunting");
    btn(rows[0]!, "Hunt this")!.click(); btn(rows[0]!, "Dismiss")!.click();
    expect(rows[1]!.textContent).toContain("Selected for hunting"); expect(btn(rows[1]!, "Dismiss")).toBeUndefined();
    btn(rows[1]!, "Stop hunting")!.click();
    expect(calls).toEqual([["hunt", [true, false]], ["dismiss", []], ["hunt", [false, false]]]);
  });
  it("explains a hack boost in plain words", () => {
    const line = "hack boost +5 (5 per recent hack, at most 10): SYNTHETIC Lend was hacked on 2026-11-25 ($2M lost) in the same kind of code (lending)";
    expect(hackBoostText(line)).toBe("Ranked higher (+5) because of a recent hack: SYNTHETIC Lend was hacked on 2026-11-25 ($2M lost) in the same kind of code (lending)");
    expect(sheet(item({ hack_boost: line })).querySelector(".bb-hack")!.textContent).toMatch(/^Ranked higher \(\+5\)/);
    expect(boardBody({ total: 1, items: [item({ hack_boost: line })] }, new Set()).querySelector(".bb-row")!.textContent).toContain("recent hack +5");
  });
  it("the row carries no facts or buttons: they are in the sheet, opened by a tap", () => {
    const { a } = acts(); const picks: string[] = [];
    const el = boardBody({ total: 1, items: [item({ x: x({ payout_model: "self_hosted" }) })] }, new Set(), (b) => picks.push(b.id));
    expect(el.querySelector(".bb-x")).toBeNull(); expect(el.querySelectorAll("button")).toHaveLength(0); expect(el.textContent).not.toContain("Expected profit");
    el.querySelector<HTMLAnchorElement>(".bb-row a")!.click(); expect(picks).toHaveLength(1);
    const s = sheet(item({}), a);
    expect(btn(s, "Close")).toBeDefined(); expect([...s.querySelectorAll("a")].some((l) => l.textContent === "Full details ▸")).toBe(true);
  });
  it("an older API (no 0055 fields) opens a sheet with no X facts", () => {
    const { official_url: _o, trust: _t, expected_profit_usd: _e, hack_boost: _h, seen_on_x: _s, bond: _b, x: _x, hunt: _u, ...old } = item();
    expect(sheet(old as BoardItem).querySelector(".bb-x")).toBeNull();
  });
});

describe("the Scout panel shows listed and dismissed entries", () => {
  const sug = (o: Partial<Suggestion>): Suggestion => ({ id: "s1", title: "SYNTHETIC", url: null, source_url: "https://x.com/s/status/1", platform: "Example", max_reward_text: "up to $10,000", scope_summary: "", code_url: null,
    deadline: null, kind: "contract", needed_capability: "rust-anchor", created_at: "2026-12-08T07:00:00Z", status: "listed", decided_at: null, decision_note: null, program_id: P, next: "in the intake",
    coverage: { covered: false, engines: [], reason: "r" }, trust_score: 20, unverified_link: "https://maybe.example/x", ...o });
  it("listed: on the list with its trust; no Approve; an unverified link is text", () => {
    const el = suggestionCard(sug({}), () => undefined);
    expect(el.textContent).toContain("On the list"); expect(el.textContent).toContain("Trust 20");
    expect(el.textContent).toContain("Unverified link (not clickable): https://maybe.example/x");
    expect(btn(el, "Approve")).toBeUndefined();
  });
  it("dismissed, and a bond", () => {
    expect(suggestionCard(sug({ status: "dismissed", decision_note: "SYNTHETIC not real" }), null).textContent).toContain("Dismissed SYNTHETIC not real");
    expect(suggestionCard(sug({ bond_required: true, bond_text: "1 ETH" }), null).textContent).toContain("Requires a bond: 1 ETH");
  });
});

describe("the Hacks panel", () => {
  const note = (o: Partial<HackNote> = {}): HackNote => ({ id: "h1", primary_url: "https://rekt.example/a", other_urls: ["https://x.com/a/status/2"], hack_date: "2026-11-25", protocol: "SYNTHETIC Lend",
    amount_lost_text: "$2M", amount_lost_usd: 2e6, what_went_wrong: "SYNTHETIC: a missing signer check", bug_type: "access control", code_kinds: ["rust"], vulnerable_code_url: null, exploit_tx_url: "https://solscan.io/tx/abc", created_at: "2026-12-08T00:00:00Z", ...o });
  it("each hack in plain words, links open safely", () => {
    const el = hacksBody({ items: [note()], filter: {} });
    expect(el.textContent).toContain("SYNTHETIC Lend · hacked 25 Nov 2026"); expect(el.textContent).toContain("$2M lost · access control");
    expect(el.textContent).toContain("Kind of code: rust"); expect(el.textContent).toContain("Attack transaction");
    for (const a of el.querySelectorAll<HTMLAnchorElement>("a[target=_blank]")) expect(a.rel).toBe("noopener noreferrer nofollow");
  });
  it("asks for the last 60 days first; All and Before a date change the query", async () => {
    const ctx = fakeCtx(() => ({ items: [note()], filter: {} }));
    const el = hacksTab(ctx); document.body.append(el);
    await vi.waitFor(() => expect(el.textContent).toContain("SYNTHETIC Lend"));
    expect(ctx.calls[0]!.path).toBe("/v1/bounties/hacks?days=60");
    const idle = () => new Promise((r) => setTimeout(r, 0)); // let the first load finish (a click during a load waits for the next refresh)
    await idle(); btn(el, "All")!.click(); await vi.waitFor(() => expect(ctx.calls.some((c) => c.path === "/v1/bounties/hacks")).toBe(true));
    await idle(); (el.querySelector("input[type=date]") as HTMLInputElement).value = "2026-07-01"; btn(el, "Show")!.click();
    await vi.waitFor(() => expect(ctx.calls.some((c) => c.path === "/v1/bounties/hacks?before=2026-07-01")).toBe(true));
    el.remove();
  });
});

describe("the narrow Grok token", () => {
  it("the scope choice is offered for Grok only and is sent as x_scout", async () => {
    const ctx = fakeCtx((m, p) => (p === "/v1/council/threads" ? { installed: true, global_kill: false, items: [] } : p === "/v1/council/tokens" && m === "POST" ? { token: "cpt1_SYNTHETIC", expires_at: "2027-01-01T00:00:00Z" } : { items: [] }));
    const el = renderCouncil(ctx, undefined); document.body.append(el);
    const who = el.querySelector<HTMLSelectElement>('select[aria-label="participant"]')!; const scope = el.querySelector<HTMLSelectElement>('select[aria-label="what the token may do"]')!;
    expect(scope.disabled).toBe(true);
    who.value = "grok"; who.dispatchEvent(new Event("change")); expect(scope.disabled).toBe(false);
    scope.value = "x_scout"; btn(el, "Issue token")!.click();
    await vi.waitFor(() => expect(el.textContent).toContain("It can only add bounty entries and hack notes"));
    expect(ctx.calls.find((c) => c.method === "POST")!.body).toMatchObject({ participant: "grok", scope: "x_scout" });
    el.remove();
  });
});
