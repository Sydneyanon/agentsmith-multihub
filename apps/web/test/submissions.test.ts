// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { daysText, detailBody, groupSubmissions, outcomeForm, outcomeLine, sentForm, submissionsBody, todayLine, usd, waitLine,
  type SubmissionDetail, type SubmissionList, type SubmissionRow } from "../src/view-submissions.js";
import { subsLine, type TodayData } from "../src/view-today.js";
import { navSection, renderRoute } from "../src/main.js";
import { parseHash } from "../src/router.js";
import type { Ctx } from "../src/ctx.js";

// Test fixtures only: INVENTED packages in the shape of GET /v1/hunts/submissions and /v1/hunts/submissions/<key>.
const flush = () => new Promise((r) => setTimeout(r, 0));
const rowOf = (key: string, over: Partial<SubmissionRow> = {}): SubmissionRow => ({ package_key: key, programme: "SAMPLE Vault", platform: "SampleBounty", bounty_program_id: null,
  title: `SAMPLE ${key}`, summary: `SAMPLE one-liner for ${key}`, bug_class: "access-control", amount_at_risk_usd: 40000, status: "ready", sent_on: null, platform_ref: null, outcome_on: null,
  paid_usd: null, outcome_reason: null, not_sending_reason: null, has_report: true, has_proof: true, extracted_at: null, reduced_at: null, posts: 1,
  created_at: "2026-12-08T02:00:00.000Z", updated_at: "2026-12-08T02:00:00.000Z", days_waiting: 1, ...over });
const detailOf = (key: string, over: Partial<SubmissionDetail> = {}): SubmissionDetail => ({ ...rowOf(key), report_text: "SAMPLE REPORT\nTitle: invented bug\nImpact: none, it is invented.",
  proof_text: "SAMPLE PROOF\n[PASS] test_invented()", lesson_text: null, events: [{ event: "created", from_status: null, to_status: "ready", note: null, by_who: "claude", created_at: "2026-12-08T02:00:00.000Z" }], ...over });
const list = (items: SubmissionRow[]): SubmissionList => ({ now: "2026-12-09T10:00:00.000Z", installed: true, counts: { ready: items.filter((x) => x.status === "ready").length,
  waiting: items.filter((x) => x.status === "sent" || x.status === "more_info").length, closed: items.filter((x) => ["paid", "duplicate", "rejected", "not_sending"].includes(x.status)).length,
  paid_usd: items.reduce((a, x) => a + (x.status === "paid" ? x.paid_usd ?? 0 : 0), 0) }, items });
const ITEMS = [rowOf("s-ready"), rowOf("s-sent", { status: "sent", sent_on: "2026-12-01", days_waiting: 8 }), rowOf("s-more", { status: "more_info", sent_on: "2026-12-02", days_waiting: 7 }),
  rowOf("s-paid", { status: "paid", sent_on: "2026-11-20", outcome_on: "2026-12-05", paid_usd: 2500, days_waiting: null, has_report: false, has_proof: false, reduced_at: "2026-12-06T00:00:00.000Z", extracted_at: "2026-12-06T00:00:00.000Z" }),
  rowOf("s-rej", { status: "rejected", sent_on: "2026-11-21", outcome_on: "2026-12-04", outcome_reason: "SAMPLE: known issue", days_waiting: null }),
  rowOf("s-no", { status: "not_sending", outcome_on: "2026-12-03", not_sending_reason: "SAMPLE: out of scope", days_waiting: null })];

describe("Submissions: the model", () => {
  it("groups into ready to send, waiting and closed", () => {
    const g = groupSubmissions(ITEMS);
    expect([g.ready.map((x) => x.package_key), g.waiting.map((x) => x.package_key).sort(), g.closed.map((x) => x.package_key)]).toEqual([["s-ready"], ["s-more", "s-sent"], ["s-paid", "s-rej", "s-no"]]);
  });
  it("plain lines: money, days, outcome, waiting", () => {
    expect([usd(2500), usd(1234.5), usd(null), daysText(0), daysText(1), daysText(9)]).toEqual(["$2,500", "$1,234.50", null, "today", "1 day", "9 days"]);
    expect(outcomeLine(ITEMS[3]!)).toBe("Paid $2,500 on 5 Dec 2026");
    expect(outcomeLine(ITEMS[4]!)).toBe("Rejected on 4 Dec 2026: SAMPLE: known issue");
    expect(outcomeLine(ITEMS[5]!)).toBe("Not sent: SAMPLE: out of scope");
    expect(waitLine(ITEMS[0]!)).toBe("SAMPLE Vault · SampleBounty · ready for 1 day");
    expect(waitLine(ITEMS[1]!)).toBe("SAMPLE Vault · SampleBounty · sent 1 Dec 2026, waiting 8 days");
  });
  it("Today's line: counts and money paid; nothing when there is no submission", () => {
    expect(todayLine({ ready: 2, waiting: 1, closed: 3, paid_usd: 2500 })).toBe("Submissions: 2 ready to send · 1 waiting · $2,500 paid");
    expect(todayLine({ ready: 0, waiting: 0, closed: 0, paid_usd: 0 })).toBeNull(); expect(todayLine(null)).toBeNull();
    const d = { subs: { ready: 1, waiting: 0, closed: 0, paid_usd: 0 } } as TodayData;
    const el = subsLine(d)!;
    expect(el.getAttribute("href")).toBe("#/bounties/submissions"); expect(el.textContent).toContain("1 ready to send"); expect(el.classList.contains("has-ready")).toBe(true);
    expect(subsLine({ subs: null } as TodayData)).toBeNull(); expect(subsLine({} as TodayData)).toBeNull();
  });
});

describe("Submissions: the list", () => {
  it("three groups, closed ones as one-liners, no report text anywhere", () => {
    const el = submissionsBody(list(ITEMS));
    expect([...el.querySelectorAll("section")].map((s) => s.getAttribute("aria-label"))).toEqual(["Ready to send", "Waiting", "Closed"]);
    expect(el.textContent).toContain("1 ready to send · 2 waiting · 3 closed · $2,500 paid");
    const paid = el.querySelector('[data-key="s-paid"]')!;
    expect(paid.textContent).toContain("SAMPLE one-liner for s-paid"); expect(paid.textContent).toContain("Paid $2,500");
    expect(el.querySelector('[data-key="s-sent"]')!.getAttribute("href")).toBe("#/bounties/submissions/s-sent");
    expect(el.querySelector('[data-key="s-sent"]')!.textContent).toContain("8 d");
    expect(el.textContent).not.toContain("SAMPLE REPORT");
  });
  it("empty groups say so; not installed says so", () => {
    expect(submissionsBody(list([])).textContent).toContain("Nothing to send.");
    expect(submissionsBody({ ...list([]), installed: false }).textContent).toContain("not set up yet");
  });
});

describe("Submissions: the detail and its forms", () => {
  const acts: Array<[string, Record<string, unknown>]> = [];
  const act = (a: string, b: Record<string, unknown>) => { acts.push([a, b]); };
  it("a ready package: the report and proof with copy buttons, 'I sent it' and 'Not sending'; no outcome before it is sent", () => {
    const el = detailBody(detailOf("s-ready"), act);
    expect(el.querySelector(".sub-report")!.textContent).toContain("SAMPLE REPORT");
    expect([...el.querySelectorAll(".sub-copy")].map((b) => b.textContent)).toEqual(["Copy report", "Copy proof"]);
    expect(el.querySelector(".sub-sent")).not.toBeNull();
    expect([...el.querySelectorAll<HTMLInputElement>('input[name="sub-outcome"]')].map((r) => r.value)).toEqual(["not_sending"]);
    expect(el.textContent).toContain("Nothing has been sent");
  });
  it("a sent package: Paid, Duplicate, Rejected and Asked for more information; no 'fixed and safe' tick", () => {
    const el = detailBody(detailOf("s-sent", { status: "sent", sent_on: "2026-12-01", days_waiting: 8 }), act);
    expect([...el.querySelectorAll<HTMLInputElement>('input[name="sub-outcome"]')].map((r) => r.value)).toEqual(["paid", "duplicate", "rejected", "more_info"]);
    expect(el.querySelector(".sub-sent")).toBeNull();
    expect(el.querySelectorAll('input[type="checkbox"]')).toHaveLength(0);
    expect(el.textContent).not.toMatch(/safe to record/i);
    expect(el.textContent).toContain("8 days");
  });
  it("they asked for more: 'I sent it' again, and the outcomes", () => {
    const el = detailBody(detailOf("s-more", { status: "more_info", sent_on: "2026-12-02" }), act);
    expect(el.querySelector(".sub-sent h2")!.textContent).toBe("I sent the extra information");
    expect([...el.querySelectorAll<HTMLInputElement>('input[name="sub-outcome"]')].map((r) => r.value)).toEqual(["paid", "duplicate", "rejected"]);
  });
  it("a closed, reduced one: the one-liner and the outcome, no forms, no report", () => {
    const el = detailBody(detailOf("s-paid", { ...ITEMS[3]!, report_text: null, proof_text: null, lesson_text: "SAMPLE lesson" }), act);
    expect(el.querySelector("form")).toBeNull(); expect(el.querySelector(".sub-report")).toBeNull();
    expect(el.textContent).toContain("SAMPLE one-liner for s-paid"); expect(el.textContent).toContain("Paid $2,500");
    expect(el.querySelector(".sub-reduced")!.textContent).toContain("report and the proof were removed");
  });
  it("the forms send exactly the documented bodies; a rejection needs a reason, a payment an amount", () => {
    acts.length = 0;
    const f = outcomeForm(["paid", "duplicate", "rejected", "more_info"], act); document.body.append(f);
    const pick = (v: string) => { const r = f.querySelector<HTMLInputElement>(`input[value="${v}"]`)!; r.checked = true; r.dispatchEvent(new Event("change")); };
    const submit = () => f.dispatchEvent(new Event("submit", { cancelable: true }));
    submit(); expect(acts).toEqual([]); expect(f.querySelector(".sub-msg")!.textContent).toMatch(/amount/);
    f.querySelector<HTMLInputElement>("#sub-paid")!.value = "2500.5"; f.querySelector<HTMLInputElement>("#sub-outcome-on")!.value = "2026-12-05"; submit();
    expect(acts.pop()).toEqual(["paid", { paid_usd: 2500.5, outcome_on: "2026-12-05" }]);
    pick("rejected"); expect(f.querySelector<HTMLElement>("#sub-paid")!.closest<HTMLElement>(".sub-field")!.hidden).toBe(true);
    submit(); expect(acts).toEqual([]); expect(f.querySelector(".sub-msg")!.textContent).toMatch(/why/i);
    f.querySelector<HTMLInputElement>("#sub-reason")!.value = "SAMPLE: out of scope"; submit();
    expect(acts.pop()).toEqual(["rejected", { reason: "SAMPLE: out of scope", outcome_on: "2026-12-05" }]);
    pick("more_info"); f.querySelector<HTMLInputElement>("#sub-reason")!.value = ""; submit(); expect(acts.pop()).toEqual(["more_info", {}]);
    pick("duplicate"); submit(); expect(acts.pop()).toEqual(["duplicate", { outcome_on: "2026-12-05" }]);
    f.remove();
    const s = sentForm((b) => act("sent", b)); document.body.append(s);
    s.querySelector<HTMLInputElement>("#sub-sent-on")!.value = "2026-12-09"; s.querySelector<HTMLInputElement>("#sub-ref")!.value = " SAMPLE-42 ";
    s.dispatchEvent(new Event("submit", { cancelable: true }));
    expect(acts.pop()).toEqual(["sent", { sent_on: "2026-12-09", platform_ref: "SAMPLE-42" }]);
    s.remove();
  });
});

describe("Submissions: routing", () => {
  const calls: string[] = [];
  const ctx: Ctx = { go: () => undefined, api: {
    get: async <T>(path: string) => { calls.push(`GET ${path}`); return (path === "/v1/hunts/submissions" ? list(ITEMS) : detailOf("s-ready")) as T; },
    post: async <T>(path: string, body: unknown) => { calls.push(`POST ${path} ${JSON.stringify(body)}`); return {} as T; } } };
  it("lives under Bounties: the list and the detail", async () => {
    expect(navSection(parseHash("#/bounties/submissions"))).toBe("bounties");
    expect(navSection(parseHash("#/bounties/submissions/s-ready"))).toBe("bounties");
    const listEl = renderRoute(ctx, parseHash("#/bounties/submissions")); document.body.append(listEl); await flush(); await flush();
    expect(listEl.querySelectorAll(".sub-row")).toHaveLength(6);
    listEl.remove();
    const det = renderRoute(ctx, parseHash("#/bounties/submissions/s-ready")); document.body.append(det); await flush();
    expect(calls).toContain("GET /v1/hunts/submissions/s-ready");
    expect(det.querySelector(".sub-report")!.textContent).toContain("SAMPLE REPORT");
    const form = det.querySelector<HTMLFormElement>(".sub-sent")!; form.querySelector<HTMLInputElement>("#sub-sent-on")!.value = "2026-12-09";
    form.dispatchEvent(new Event("submit", { cancelable: true })); await flush();
    expect(calls).toContain('POST /v1/hunts/submissions/s-ready/sent {"sent_on":"2026-12-09"}');
    det.remove();
  });
});
