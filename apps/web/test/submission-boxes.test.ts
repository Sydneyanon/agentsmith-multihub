// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { boxCopyText, detailBody, reportBlock, splitBoxes, stripBoxMarkers, type SubmissionDetail } from "../src/view-submissions.js";

// Test fixtures only: an INVENTED report laid out with the hunt engine's box markers (hunt-engine/templates/reports/).
const BOXED = [
  "<!-- box: Asset -->",
  "**Asset:** SampleVault at 0x000000000000000000000000000000000000dEaD",
  "",
  "<!-- box: Impact -->",
  "**Impact:** Temporary freezing of funds for at least 1 hour",
  "",
  "<!-- box: Severity -->",
  "**Severity:** Medium",
  "",
  "<!-- box: Title -->",
  "# `redeem()` skips the SAMPLE cooldown check, so an invented depositor waits",
  "",
  "<!-- box: Description -->",
  "## Description",
  "",
  "### Brief / Intro",
  "SAMPLE text <script>alert(1)</script> & <b>not bold</b>.",
  "",
  "<!-- box: Proof of concept -->",
  "## Proof of concept",
  "```",
  "[PASS] test_sample() (gas: 1)",
  "```",
  "",
].join("\n");

const detail = (report_text: string | null): SubmissionDetail => ({ package_key: "s-box", programme: "SAMPLE Vault", platform: "immunefi", bounty_program_id: null,
  title: "SAMPLE boxed", summary: "SAMPLE one-liner", bug_class: "logic", amount_at_risk_usd: null, status: "ready", sent_on: null, platform_ref: null, outcome_on: null,
  paid_usd: null, outcome_reason: null, not_sending_reason: null, has_report: true, has_proof: true, extracted_at: null, reduced_at: null, posts: 1,
  created_at: "2026-12-10T02:00:00.000Z", updated_at: "2026-12-10T02:00:00.000Z", days_waiting: 0, report_text, proof_text: "SAMPLE PROOF", lesson_text: null, events: [] });

describe("Submissions: report boxes, the model", () => {
  it("splits on the markers in order; no markers gives null", () => {
    const b = splitBoxes(BOXED)!;
    expect(b.map((x) => x.name)).toEqual(["Asset", "Impact", "Severity", "Title", "Description", "Proof of concept"]);
    expect(b[2]!.content).toBe("**Severity:** Medium");
    expect(splitBoxes("# A plain report\nno markers here")).toBeNull();
    expect(splitBoxes("text <!-- box: Inline --> not a marker")).toBeNull();
  });
  it("keeps text before the first marker as its own box, so nothing is hidden", () => {
    expect(splitBoxes("stray line\n<!-- box: Title -->\n# T\n")!.map((x) => [x.name, x.content])).toEqual([["Before the first box", "stray line"], ["Title", "# T"]]);
  });
  it("a box copies its text without the label the form already shows", () => {
    const b = Object.fromEntries(splitBoxes(BOXED)!.map((x) => [x.name, boxCopyText(x)]));
    expect(b["Asset"]).toBe("SampleVault at 0x000000000000000000000000000000000000dEaD");
    expect(b["Severity"]).toBe("Medium");
    expect(b["Title"]).toBe("`redeem()` skips the SAMPLE cooldown check, so an invented depositor waits");
    expect(b["Description"]!.startsWith("### Brief / Intro")).toBe(true);
    expect(b["Proof of concept"]).toBe("```\n[PASS] test_sample() (gas: 1)\n```");
    expect(boxCopyText({ name: "Risk", content: "Risk: High" })).toBe("High");
    expect(boxCopyText({ name: "Report body", content: "### Summary\nSAMPLE" })).toBe("### Summary\nSAMPLE");
  });
  it("the whole report loses its marker lines and nothing else", () => {
    const whole = stripBoxMarkers(BOXED);
    expect(whole).not.toContain("<!-- box:");
    expect(whole).toContain("**Severity:** Medium\n\n# `redeem()`");
    expect(whole).toContain("## Proof of concept");
    expect(stripBoxMarkers("plain <!-- box: X --> inline")).toBe("plain <!-- box: X --> inline");
  });
});

describe("Submissions: report boxes, the view", () => {
  afterEach(() => { vi.restoreAllMocks(); });
  it("one labelled section per box with its own Copy button, plus Copy report and Copy proof", () => {
    const el = detailBody(detail(BOXED), () => undefined);
    const boxes = [...el.querySelectorAll<HTMLElement>(".sub-box")];
    expect(boxes.map((b) => b.dataset.box)).toEqual(["Asset", "Impact", "Severity", "Title", "Description", "Proof of concept"]);
    expect(boxes.map((b) => b.querySelector(".sub-box-h")!.textContent)).toEqual(["1Asset", "2Impact", "3Severity", "4Title", "5Description", "6Proof of concept"]);
    expect([...el.querySelectorAll(".sub-copy")].map((b) => b.textContent)).toEqual(["Copy report", ...boxes.map(() => "Copy"), "Copy proof"]);
    expect(boxes[2]!.querySelector("button")!.getAttribute("aria-label")).toBe("Copy the Severity box");
    expect(el.textContent).not.toContain("<!-- box:");
  });
  it("renders report text as text: no element is made from it", () => {
    const el = reportBlock(BOXED);
    expect(el.querySelector("script")).toBeNull(); expect(el.querySelector("b")).toBeNull();
    expect(el.textContent).toContain("<script>alert(1)</script> & <b>not bold</b>.");
  });
  it("each Copy button copies its own box; Copy report the whole report without markers", async () => {
    const wrote: string[] = [];
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t: string) => { wrote.push(t); } }, configurable: true });
    const el = reportBlock(BOXED); document.body.append(el);
    const btns = [...el.querySelectorAll<HTMLButtonElement>(".sub-copy")];
    btns[3]!.click(); await Promise.resolve(); await Promise.resolve();
    btns[0]!.click(); await Promise.resolve(); await Promise.resolve();
    expect(wrote).toEqual(["Medium", stripBoxMarkers(BOXED)]);
    expect(el.querySelector(".sub-box[data-box='Severity'] [role='status']")!.textContent).toBe("Copied.");
    el.remove();
  });
  it("a report without markers shows as before: one block, Copy report and Copy proof", () => {
    const el = detailBody(detail("SAMPLE REPORT\nno boxes"), () => undefined);
    expect(el.querySelectorAll(".sub-box")).toHaveLength(0);
    expect(el.querySelector(".sub-report")!.textContent).toBe("SAMPLE REPORT\nno boxes");
    expect([...el.querySelectorAll(".sub-copy")].map((b) => b.textContent)).toEqual(["Copy report", "Copy proof"]);
  });
});
