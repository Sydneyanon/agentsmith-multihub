import { clear, h, type Child } from "./dom.js";
import { ApiError } from "./api.js";
import { empty, errorState, loading } from "./components.js";
import { liveLoader } from "./live.js";
import type { Ctx } from "./ctx.js";
import { exactTime } from "./format.js";
import { link } from "./router.js";

/**
 * Bounties → Submissions (migration 0058). A live hunt ends with a ready-to-send package; the hub never sends anything. The owner
 * reads the report here, copies it, sends it himself on the bounty platform, says "I sent it", and later records what happened. The
 * hunt worker learns from the closed ones: when it has taken the lesson, the hub wipes the report and the proof and keeps the one-line
 * summary.
 * Reads the owner routes GET /v1/hunts/submissions (no report text in the list) and GET /v1/hunts/submissions/<key> (the detail, with
 * the report); writes only POST /v1/hunts/submissions/<key>/<action>. A package describes an UNFIXED bug: it is shown behind the hub
 * login only, never on a public page. Every text is the worker's or the owner's, rendered as text through h() (no HTML).
 */
export type SubmissionStatus = "ready" | "not_sending" | "sent" | "more_info" | "paid" | "duplicate" | "rejected";
export interface SubmissionRow {
  package_key: string; programme: string; platform: string; bounty_program_id: string | null;
  /** the run that made it (0058; empty for a package posted without one) */
  run_key?: string | null; title: string; summary: string; bug_class: string;
  amount_at_risk_usd: number | null; status: SubmissionStatus; sent_on: string | null; platform_ref: string | null; outcome_on: string | null;
  paid_usd: number | null; outcome_reason: string | null; not_sending_reason: string | null; has_report: boolean; has_proof: boolean;
  extracted_at: string | null; reduced_at: string | null; posts: number; created_at: string; updated_at: string; days_waiting: number | null;
}
export interface SubmissionCounts { ready: number; waiting: number; closed: number; paid_usd: number }
export interface SubmissionList { now: string; installed: boolean; counts: SubmissionCounts; items: SubmissionRow[] }
export interface SubmissionEvent { event: string; from_status: string | null; to_status: string; note: string | null; by_who: string; created_at: string }
export interface SubmissionDetail extends SubmissionRow { report_text: string | null; proof_text: string | null; lesson_text: string | null; events: SubmissionEvent[] }

export const STATUS_WORD: Record<SubmissionStatus, { label: string; tone: string }> = {
  ready: { label: "Ready to send", tone: "cyan" }, sent: { label: "Sent", tone: "violet" }, more_info: { label: "More info asked", tone: "amber" },
  paid: { label: "Paid", tone: "green" }, duplicate: { label: "Duplicate", tone: "grey" }, rejected: { label: "Rejected", tone: "red" }, not_sending: { label: "Not sent", tone: "grey" },
};
export const usd = (n: number | null | undefined): string | null => (n === null || n === undefined ? null : `$${n.toLocaleString("en-US", { maximumFractionDigits: n % 1 ? 2 : 0, minimumFractionDigits: n % 1 ? 2 : 0 })}`);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-12-03" -> "3 Dec 2026"; anything else unchanged */
export const dayText = (d: string | null): string => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d ?? ""); return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : d ?? ""; };
export const daysText = (n: number | null): string | null => (n === null ? null : n === 0 ? "today" : n === 1 ? "1 day" : `${n} days`);

/** Ready to send / Waiting (sent, or they asked for more) / Closed (paid, duplicate, rejected, not sent); newest first within each */
export function groupSubmissions(items: SubmissionRow[]): { ready: SubmissionRow[]; waiting: SubmissionRow[]; closed: SubmissionRow[] } {
  const by = (a: SubmissionRow, b: SubmissionRow) => b.created_at.localeCompare(a.created_at);
  return { ready: items.filter((x) => x.status === "ready").sort(by), waiting: items.filter((x) => x.status === "sent" || x.status === "more_info").sort(by),
    closed: items.filter((x) => ["paid", "duplicate", "rejected", "not_sending"].includes(x.status)).sort((a, b) => (b.outcome_on ?? "").localeCompare(a.outcome_on ?? "") || by(a, b)) };
}

/** what happened, in one plain line */
export function outcomeLine(r: Pick<SubmissionRow, "status" | "paid_usd" | "outcome_reason" | "not_sending_reason" | "outcome_on">): string {
  const on = r.outcome_on ? ` on ${dayText(r.outcome_on)}` : "";
  switch (r.status) {
    case "paid": return `Paid ${usd(r.paid_usd) ?? ""}${on}`;
    case "duplicate": return `Duplicate${on}${r.outcome_reason ? `: ${r.outcome_reason}` : ""}`;
    case "rejected": return `Rejected${on}${r.outcome_reason ? `: ${r.outcome_reason}` : ""}`;
    case "not_sending": return `Not sent${r.not_sending_reason ? `: ${r.not_sending_reason}` : ""}`;
    default: return STATUS_WORD[r.status].label;
  }
}

/** the line under a row's title: where it goes, and how long it has waited */
export function waitLine(r: SubmissionRow): string {
  const where = `${r.programme} · ${r.platform}`;
  if (r.status === "ready") return `${where} · ready ${daysText(r.days_waiting) === "today" ? "since today" : `for ${daysText(r.days_waiting)}`}`;
  if (r.status === "sent" || r.status === "more_info") return `${where} · sent ${dayText(r.sent_on)}, waiting ${daysText(r.days_waiting) ?? ""}`;
  return `${where} · ${outcomeLine(r)}`;
}

/** Today's one small line; null when there is nothing to say */
export function todayLine(c: SubmissionCounts | null): string | null {
  if (!c || c.ready + c.waiting + c.closed === 0) return null;
  return `Submissions: ${c.ready} ready to send · ${c.waiting} waiting · ${usd(c.paid_usd)} paid`;
}

const badge = (s: SubmissionStatus) => h("span", { class: `badge tone-${STATUS_WORD[s].tone}` }, STATUS_WORD[s].label);

function row(r: SubmissionRow): HTMLElement {
  const closed = ["paid", "duplicate", "rejected", "not_sending"].includes(r.status);
  const meta = [r.amount_at_risk_usd !== null && !closed ? `${usd(r.amount_at_risk_usd)} at risk` : null, r.days_waiting !== null && r.days_waiting > 0 ? `${r.days_waiting} d waiting` : null].filter(Boolean).join(" · ");
  return h("a", { class: `td-card sub-row is-${r.status}`, href: link("bounties", "submissions", r.package_key), "data-key": r.package_key },
    h("span", { class: "td-t" }, h("span", { class: "sub-top" }, badge(r.status), meta ? h("span", { class: "sub-meta" }, meta) : null),
      h("b", {}, r.title), closed ? h("small", { class: "sub-one" }, r.summary) : null, h("small", {}, waitLine(r))),
    h("span", { class: "td-chev", "aria-hidden": "true" }, "›"));
}

function group(title: string, items: SubmissionRow[], none: string): HTMLElement {
  return h("section", { class: "sub-group", "aria-label": title },
    h("h2", { class: "td-h" }, h("span", {}, title), items.length ? h("span", { class: "td-count sub-count" }, String(items.length)) : null),
    items.length ? h("div", { class: "td-list" }, ...items.map(row)) : h("p", { class: "td-quiet" }, none));
}

export function submissionsBody(d: SubmissionList): HTMLElement {
  if (!d.installed) return empty("Submissions are not set up yet", "The hub's database does not have the submissions table yet (migration 0058).");
  const g = groupSubmissions(d.items);
  return h("div", { class: "sub-body" },
    h("p", { class: "sub-sum" }, `${d.counts.ready} ready to send · ${d.counts.waiting} waiting · ${d.counts.closed} closed · ${usd(d.counts.paid_usd)} paid`),
    group("Ready to send", g.ready, "Nothing to send. A live hunt puts its finished report here."),
    group("Waiting", g.waiting, "Nothing waiting for an answer."),
    group("Closed", g.closed, "Nothing closed yet."));
}

/** Bounties → Submissions: the grouped list, refreshed while open */
export function submissionsTab(ctx: Ctx): HTMLElement {
  const box = h("div", {});
  const wrap = h("div", { class: "subs" },
    h("p", { class: "small muted" }, "A live hunt ends with a report ready to send. Nothing is ever sent from here: you send it yourself on the bounty platform, then tell the hub what happened. The hunt learns from every answer."),
    box);
  liveLoader(box, () => ctx.api.get<SubmissionList>("/v1/hunts/submissions"), submissionsBody, { intervalMs: 60_000, generatedAt: (d) => d.now })();
  return wrap;
}

// ------------------------------------------------------------------------------------------------ form boxes
/**
 * The hunt lays a live report out the way the platform's submission form is (hunt-engine/templates/reports/, 10 Dec 2026): a line
 * `<!-- box: Name -->` starts each box of the form, so the owner can paste it box by box. The markers are plain text in the stored
 * report; nothing here parses HTML, and every box is rendered as text.
 */
export interface ReportBox { name: string; content: string }
const BOX_LINE = /^<!-- box: ([^<>\n]+?) -->[ \t]*\r?$/gm;
const BOX_LINE_ONE = /^<!-- box: ([^<>\n]+?) -->[ \t]*\r?$/m;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const trimLines = (s: string) => s.replace(/^(?:[ \t]*\r?\n)+/, "").replace(/\s+$/, "");

/** the report's boxes in order, or null when it has no box markers (it then shows as one text, as before). Text before the first
 *  marker, if any, becomes a box called "Before the first box" so nothing is hidden. */
export function splitBoxes(text: string): ReportBox[] | null {
  const marks = [...text.matchAll(BOX_LINE)];
  if (!marks.length) return null;
  const out: ReportBox[] = [];
  const pre = trimLines(text.slice(0, marks[0]!.index));
  if (pre) out.push({ name: "Before the first box", content: pre });
  marks.forEach((m, i) => {
    const end = i + 1 < marks.length ? marks[i + 1]!.index : text.length;
    out.push({ name: m[1]!.trim(), content: trimLines(text.slice(m.index + m[0].length, end)) });
  });
  return out;
}

/** the whole report without its box marker lines (what "Copy report" copies) */
export function stripBoxMarkers(text: string): string {
  if (!BOX_LINE_ONE.test(text)) return text;
  return text.replace(/^<!-- box: [^<>\n]+? -->[ \t]*\r?(?:\n|$)/gm, "").replace(/\n{3,}/g, "\n\n").replace(/^\s*\n/, "");
}

/** what one box's Copy button copies: the box text, without the label the form already shows. A heading line naming the box is
 *  dropped ("## Description" in the Description box); a one-line `**Name:** value` or `Name: value` gives the value; a box that is
 *  one heading line (the title) loses its # marks. */
export function boxCopyText(b: ReportBox): string {
  let lines = b.content.split(/\r?\n/);
  const name = escapeRe(b.name);
  const head = new RegExp(`^#{1,6}\\s+${name}\\s*#*\\s*$`, "i");
  if (lines.length > 1 && head.test(lines[0]!)) lines = lines.slice(1);
  let s = trimLines(lines.join("\n"));
  if (!s.includes("\n")) {
    const label = new RegExp(`^(?:\\*\\*)?${name}\\s*:\\s*(?:\\*\\*)?\\s*`, "i");
    if (label.test(s)) s = s.replace(label, "");
    else s = s.replace(/^#{1,6}\s+/, "").replace(/\s+#+\s*$/, "");
  }
  return s.trim();
}

// ------------------------------------------------------------------------------------------------ the detail
function copyButton(label: string, text: string, pre: HTMLElement, status: HTMLElement, aria?: string): HTMLElement {
  return h("button", { class: "btn btn-primary sub-copy", type: "button", "aria-label": aria ?? null, onclick: async () => {
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch { /* no clipboard permission: select the text instead */ }
    if (!ok) { pre.hidden = false; const sel = window.getSelection(); const range = document.createRange(); range.selectNodeContents(pre); sel?.removeAllRanges(); sel?.addRange(range); }
    status.textContent = ok ? "Copied." : "Selected: copy it with your phone's copy button.";
  } }, label);
}

function copyBlock(title: string, text: string, cls: string): HTMLElement {
  const pre = h("pre", { class: `sub-text ${cls}`, tabindex: 0 }, text);
  const status = h("span", { class: "small muted", role: "status", "aria-live": "polite" });
  return h("section", { class: "rs-panel sub-block", "aria-label": title }, h("div", { class: "rs-row" }, h("h2", { class: "rs-h" }, title), copyButton(`Copy ${title.toLowerCase()}`, text, pre, status)), status, pre);
}

/** the report: one labelled section per form box, each with its own Copy button, under the whole-report Copy button; a report
 *  without box markers is one text block, as before */
export function reportBlock(text: string): HTMLElement {
  const boxes = splitBoxes(text);
  if (!boxes) return copyBlock("Report", text, "sub-report");
  const whole = stripBoxMarkers(text);
  const wholePre = h("pre", { class: "sub-text sub-report sub-whole", tabindex: 0, hidden: true }, whole);
  const status = h("span", { class: "small muted", role: "status", "aria-live": "polite" });
  const sections = boxes.map((b, i) => {
    const copy = boxCopyText(b);
    const pre = h("pre", { class: "sub-text sub-box-text", tabindex: 0 }, copy);
    const st = h("span", { class: "small muted", role: "status", "aria-live": "polite" });
    return h("section", { class: "sub-box", "aria-label": `Box ${i + 1}: ${b.name}`, "data-box": b.name },
      h("div", { class: "rs-row" }, h("h3", { class: "sub-box-h" }, h("span", { class: "sub-box-n" }, `${i + 1}`), h("span", {}, b.name)),
        copyButton("Copy", copy, pre, st, `Copy the ${b.name} box`)), st, pre);
  });
  return h("section", { class: "rs-panel sub-block sub-boxes", "aria-label": "Report" },
    h("div", { class: "rs-row" }, h("h2", { class: "rs-h" }, "Report"), copyButton("Copy report", whole, wholePre, status)), status,
    h("p", { class: "small muted sub-box-note" }, `Laid out for the platform's form: ${boxes.length} boxes, in the form's order. Paste each into its box.`),
    wholePre, ...sections);
}

const today = () => new Date().toISOString().slice(0, 10);
const field = (id: string, label: string, input: HTMLElement, hint?: string): HTMLElement => h("div", { class: "sub-field" }, h("label", { for: id }, label), input, hint ? h("small", { class: "muted" }, hint) : null);

/** "I sent it": the day and, if the platform gave one, its reference */
export function sentForm(onSubmit: (body: { sent_on: string; platform_ref?: string }) => void, again = false): HTMLElement {
  const date = h("input", { id: "sub-sent-on", type: "date", value: today(), max: today(), required: true }) as HTMLInputElement;
  const ref = h("input", { id: "sub-ref", type: "text", maxlength: 200, autocomplete: "off", placeholder: "Report number or link (optional)" }) as HTMLInputElement;
  return h("form", { class: "rs-panel form sub-form sub-sent", "aria-label": "I sent it", onsubmit: (e: Event) => {
    e.preventDefault(); const b: { sent_on: string; platform_ref?: string } = { sent_on: date.value }; if (ref.value.trim()) b.platform_ref = ref.value.trim(); onSubmit(b);
  } }, h("h2", { class: "rs-h" }, again ? "I sent the extra information" : "I sent it"),
    field("sub-sent-on", "The day you sent it", date), field("sub-ref", "The platform's reference", ref),
    h("button", { class: "btn btn-primary", type: "submit" }, again ? "Save: sent again" : "Save: I sent it"));
}

export type OutcomeChoice = "paid" | "duplicate" | "rejected" | "more_info" | "not_sending";
export const OUTCOME_CHOICES: Record<OutcomeChoice, string> = { paid: "Paid", duplicate: "Duplicate", rejected: "Rejected", more_info: "Asked for more information", not_sending: "Not sending" };

/** the outcome form: one choice, then only the fields that choice needs. `choices` follow the status (ready: only Not sending). */
export function outcomeForm(choices: OutcomeChoice[], onSubmit: (action: OutcomeChoice, body: Record<string, unknown>) => void): HTMLElement {
  const amount = h("input", { id: "sub-paid", type: "number", min: 0, step: "0.01", inputmode: "decimal", placeholder: "Amount in US dollars" }) as HTMLInputElement;
  const reason = h("input", { id: "sub-reason", type: "text", maxlength: 500, autocomplete: "off" }) as HTMLInputElement;
  const date = h("input", { id: "sub-outcome-on", type: "date", value: today(), max: today() }) as HTMLInputElement;
  const msg = h("p", { class: "small sub-msg", role: "alert" });
  const amountBox = field("sub-paid", "How much they paid (US dollars)", amount);
  const reasonLabel = h("label", { for: "sub-reason" }, "Reason");
  const reasonBox = h("div", { class: "sub-field" }, reasonLabel, reason);
  const dateBox = field("sub-outcome-on", "The day they answered", date);
  let choice: OutcomeChoice = choices[0]!;
  const radios = choices.map((c) => {
    const r = h("input", { type: "radio", name: "sub-outcome", value: c, id: `sub-o-${c}`, checked: c === choice }) as HTMLInputElement;
    r.addEventListener("change", () => { if (r.checked) { choice = c; sync(); } });
    return h("label", { class: "sub-choice", for: `sub-o-${c}` }, r, h("span", {}, OUTCOME_CHOICES[c]));
  });
  const sync = () => {
    amountBox.hidden = choice !== "paid"; dateBox.hidden = !["paid", "duplicate", "rejected"].includes(choice);
    reasonBox.hidden = false; reasonLabel.textContent = choice === "rejected" ? "Why they rejected it" : choice === "not_sending" ? "Why you are not sending it" : choice === "more_info" ? "What they asked for (optional)" : choice === "duplicate" ? "Note (optional)" : "Note (optional)";
    msg.textContent = "";
  };
  sync();
  return h("form", { class: "rs-panel form sub-form sub-outcome", "aria-label": "What happened", onsubmit: (e: Event) => {
    e.preventDefault();
    const r = reason.value.trim(); const body: Record<string, unknown> = {};
    if (choice === "paid") {
      const n = Number(amount.value);
      if (!amount.value || !Number.isFinite(n) || n < 0) { msg.textContent = "Enter the amount they paid."; return; }
      body.paid_usd = Math.round(n * 100) / 100; body.outcome_on = date.value; if (r) body.note = r;
    } else if (choice === "rejected" || choice === "not_sending") {
      if (!r) { msg.textContent = choice === "rejected" ? "Say why they rejected it." : "Say why you are not sending it."; return; }
      body.reason = r; if (choice === "rejected") body.outcome_on = date.value;
    } else if (choice === "duplicate") { body.outcome_on = date.value; if (r) body.reason = r; }
    else if (r) body.note = r;
    onSubmit(choice, body);
  } }, h("h2", { class: "rs-h" }, "What happened"), h("fieldset", { class: "sub-choices" }, h("legend", { class: "sr-only" }, "Outcome"), ...radios),
    amountBox, dateBox, reasonBox, msg, h("button", { class: "btn btn-primary", type: "submit" }, "Save"));
}

const EVENT_WORD: Record<string, string> = { created: "Package arrived from the hunt", replaced: "Package updated by the hunt", extracted: "Lesson taken; report and proof removed" };
function history(events: SubmissionEvent[]): HTMLElement {
  return h("details", { class: "rs-ledger sub-history" }, h("summary", {}, `History (${events.length})`),
    h("ol", { class: "sub-events" }, ...events.map((e) => h("li", {}, h("span", {}, e.event === "status" ? `${STATUS_WORD[e.to_status as SubmissionStatus]?.label ?? e.to_status}${e.note ? `: ${e.note}` : ""}` : EVENT_WORD[e.event] ?? e.event),
      h("small", { class: "muted" }, exactTime(e.created_at))))));
}

export function detailBody(d: SubmissionDetail, act: (action: string, body: Record<string, unknown>) => void): HTMLElement {
  const closed = ["paid", "duplicate", "rejected", "not_sending"].includes(d.status);
  const facts: Array<[string, Child]> = [["Programme", d.programme], ["Platform", d.platform], ["Kind of bug", d.bug_class.replace(/[-_]/g, " ")],
    ["At risk", usd(d.amount_at_risk_usd) ?? "not stated"], ["Arrived", dayText(d.created_at.slice(0, 10))]];
  if (d.sent_on) facts.push(["Sent", dayText(d.sent_on)]);
  if (d.platform_ref) facts.push(["Reference", d.platform_ref]);
  if (d.days_waiting !== null) facts.push([d.status === "ready" ? "Ready for" : "Waiting", daysText(d.days_waiting) ?? ""]);
  const parts: Child[] = [
    h("section", { class: "rs-panel rs-hero sub-head", "aria-label": "Package" },
      h("div", { class: "rs-row" }, badge(d.status), closed ? h("span", { class: "rs-aside" }, outcomeLine(d)) : null),
      h("p", { class: "rs-target" }, d.title), h("p", { class: "sub-one-big" }, d.summary),
      h("dl", { class: "rs-kv" }, ...facts.flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)]))),
  ];
  if (d.status === "ready") parts.push(h("p", { class: "callout sub-callout" }, "Nothing has been sent. Copy the report, send it yourself on the platform, then press \"I sent it\"."));
  if (d.report_text) parts.push(reportBlock(d.report_text));
  if (d.proof_text) parts.push(copyBlock("Proof", d.proof_text, "sub-proof"));
  if (d.reduced_at) parts.push(h("p", { class: "rs-note sub-reduced" }, `The hunt took its lesson on ${dayText(d.reduced_at.slice(0, 10))}; the report and the proof were removed. The one-line summary stays.`));
  else if (!d.report_text && !d.proof_text) parts.push(h("p", { class: "rs-note" }, "This package came without report text."));
  if (d.status === "ready") parts.push(sentForm((b) => act("sent", b)), outcomeForm(["not_sending"], (a, b) => act(a, b)));
  else if (d.status === "sent") parts.push(outcomeForm(["paid", "duplicate", "rejected", "more_info"], (a, b) => act(a, b)));
  else if (d.status === "more_info") parts.push(sentForm((b) => act("sent", b), true), outcomeForm(["paid", "duplicate", "rejected"], (a, b) => act(a, b)));
  if (d.events.length) parts.push(history(d.events));
  return h("div", { class: "sub-detail" }, ...parts);
}

/** #/bounties/submissions/<key>: the package in full, with the forms its status allows. Loaded once (not refreshed while a form is open). */
export function submissionDetailView(ctx: Ctx, key: string): HTMLElement {
  const box = h("div", {}, loading());
  const msg = h("div", { role: "status" });
  const load = () => ctx.api.get<SubmissionDetail>(`/v1/hunts/submissions/${encodeURIComponent(key)}`).then((d) => { clear(box); box.append(detailBody(d, act)); },
    (e: unknown) => { clear(box); box.append(errorState(e, load)); });
  const act = (action: string, body: Record<string, unknown>) => {
    clear(msg);
    ctx.api.post(`/v1/hunts/submissions/${encodeURIComponent(key)}/${action}`, body).then(() => { msg.append(h("p", { class: "callout" }, "Saved.")); void load(); },
      (e: unknown) => { const b = e instanceof ApiError ? (e.body as { message?: string } | undefined) : undefined; msg.append(b?.message ? h("p", { class: "callout callout-warn", role: "alert" }, b.message) : errorState(e)); });
  };
  void load();
  return h("div", { class: "subs" }, h("a", { class: "td-more sub-back", href: link("bounties", "submissions") }, "‹ All submissions"), msg, box);
}
