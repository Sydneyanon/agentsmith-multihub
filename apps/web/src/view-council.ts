import { blurb } from "./plain.js";
import { clear, h, type Child } from "./dom.js";
import { ApiError } from "./api.js";
import { chip, empty, errorState, loadInto, loading, panel } from "./components.js";
import type { Ctx } from "./ctx.js";
import { exactTime, relativeTime, shortHash } from "./format.js";
import { link } from "./router.js";
import type { Tone } from "./vocab.js";

/**
 * The Council (draft 0049): the owner talks to Claude, Grok and GPT, and in a REFINE thread the three improve the owner's idea and
 * close with a structured summary. PRIVATE hub only (owner bearer); never on the public bounty pages. TALK ONLY: nothing here starts,
 * approves, deploys or spends anything. Every message is untrusted text: it is rendered with textContent only (dom.ts never parses HTML strings),
 * so markup, scripts and "commands" in a message are shown as the characters they are.
 */
export type CouncilAuthor = "owner" | "claude" | "grok" | "gpt";
export type CouncilSummary = { refined_idea: string; agreements: string[]; disagreements: Array<{ point: string; reasons: string }>; open_questions: string[]; effort_cost: string; decisions: string[] };
export type CouncilMessage = {
  id: string; seq: number; author_kind: CouncilAuthor; author_label: string; relay: "direct" | "owner_relay"; addressed_to: string[]; message_type: "message" | "summary";
  summary: CouncilSummary | null; adds: string | null; content: string; content_sha256: string; chain_sha256: string; created_at: string;
};
export type CouncilThread = { id: string; kind: "chat" | "refine" | "work"; created_by?: string; title: string; private: boolean; limits: { max_ai_streak: number; max_refine_exchanges: number; max_work_messages?: number }; created_at: string; status: "open" | "closed" | "stopped"; killed: boolean; last_message_at: string | null; message_count: number };
export type ThreadListItem = CouncilThread & { waiting_for: string[]; exchanges: number; last_author: string | null };
export type ThreadDetail = { thread: CouncilThread; messages: CouncilMessage[]; waiting_for: string[]; exchanges: number; global_kill: boolean; chain_head: string | null; events?: Array<{ kind: string; actor: string; reason: string | null; created_at: string }> };
type Token = { token_id: string; participant: string; label: string; state: string; expires_at: string; created_at: string; scope?: string };
/** 0055: what a token may do, in plain words */
export const SCOPE_WORDS: Record<string, string> = { council_post: "Council: read threads and post", x_scout: "X scout only: add bounties and hack notes" };

const NAME: Record<string, string> = { owner: "Owner", claude: "Claude", grok: "Grok", gpt: "GPT" };
const STATUS_TONE: Record<string, Tone> = { open: "green", stopped: "amber", closed: "grey" };
const failure = (into: HTMLElement) => (e: unknown) => {
  clear(into);
  const b = e instanceof ApiError ? (e.body as { error?: string; message?: string } | undefined) : undefined;
  into.append(b?.error ? h("p", { class: "callout callout-warn", role: "alert" }, `${b.error.replace(/_/g, " ")}: ${b.message ?? ""}`) : errorState(e));
};
const waitingText = (w: string[]) => (w.length === 1 && w[0] === "owner" ? "Waiting for you" : `Waiting for ${w.map((p) => NAME[p] ?? p).join(", ")}`);

export function privacyBanner(): HTMLElement {
  return h("p", { class: "callout callout-warn council-privacy", role: "note" },
    h("strong", {}, "Privacy: "), "anything you copy out for GPT or Grok (and anything Grok reads with its own token) leaves for that provider. Mark a thread private to keep it between you and Claude: its copy buttons are hidden and Grok's and GPT's tokens cannot read it. ",
    h("strong", {}, "Talk only: "), "no message can start research, approve a target, change evidence, deploy or spend.");
}

/** A toggle button (aria-pressed) instead of a checkbox: a full-size touch target. */
function toggle(label: string, onLabel: string, initial = false): HTMLButtonElement & { on: () => boolean } {
  const b = h("button", { class: "btn btn-quiet council-toggle", type: "button", "aria-pressed": initial ? "true" : "false" }, initial ? onLabel : label) as HTMLButtonElement & { on: () => boolean };
  b.on = () => b.getAttribute("aria-pressed") === "true";
  b.addEventListener("click", () => { const v = !b.on(); b.setAttribute("aria-pressed", v ? "true" : "false"); b.textContent = v ? onLabel : label; });
  return b;
}

function mentionBar(area: HTMLTextAreaElement): HTMLElement {
  const add = (name: string) => () => {
    const pos = area.selectionStart ?? area.value.length;
    const before = area.value.slice(0, pos); const sep = before && !/\s$/.test(before) ? " " : "";
    area.value = `${before}${sep}@${name} ${area.value.slice(pos)}`; area.focus();
  };
  return h("div", { class: "council-mentions", role: "group", "aria-label": "Mention a participant" }, h("span", { class: "muted small" }, "Ask:"),
    ...["claude", "grok", "gpt"].map((p) => h("button", { class: "btn btn-quiet", type: "button", onclick: add(p) }, `@${NAME[p]}`)),
    h("span", { class: "muted small" }, "No mention: all three may answer."));
}

export function renderCouncil(ctx: Ctx, id: string | undefined): HTMLElement {
  return id ? threadView(ctx, id) : listView(ctx);
}

// ----- the thread list, a new thread, the global kill switch, participant tokens -----

function listView(ctx: Ctx): HTMLElement {
  const root = h("div", { class: "view view-council" });
  const killBox = h("div", {}); const list = h("div", {}); const tokens = h("div", {});
  const head = h("div", { class: "view-head" }, h("h1", {}, "Council"), blurb("council"), h("p", { class: "muted small" }, "In a refine thread they improve your idea by discussing it among themselves and close with a summary for you to decide on."));
  const loadList = () => loadInto(list, () => ctx.api.get<{ installed: boolean; global_kill: boolean; items: ThreadListItem[] }>("/v1/council/threads"), (d) => {
    clear(killBox);
    if (!d.installed) return empty("The Council is not installed here", "Draft migration 0049 (Council) is not applied in this environment, so no thread can be stored.");
    killBox.append(globalKillControl(ctx, d.global_kill, loadList));
    return d.items.length ? h("ul", { class: "council-threads" }, ...d.items.map(threadRow)) : empty("No threads yet", "Start one above. Nothing is sent anywhere until you copy it out or a participant with a token reads it.");
  });
  root.append(head, privacyBanner(), killBox, newThreadPanel(ctx), panel("Threads", [list]), panel("Participant tokens", [tokens], { class: "council-tokens" }));
  loadList();
  tokensPanel(ctx, tokens);
  return root;
}

/** chat cyan, refine violet, work (0052: Claude and Grok run a brief phase) green */
const kindChip = (t: Pick<CouncilThread, "kind">, text: string) => chip(text, t.kind === "refine" ? "violet" : t.kind === "work" ? "green" : "cyan");

function threadRow(t: ThreadListItem): HTMLElement {
  return h("li", {}, h("a", { class: "row-link council-row", href: link("council", t.id) },
    h("span", { class: "council-row-title" }, t.title),
    h("span", { class: "council-row-meta" }, kindChip(t, t.kind === "refine" ? `refine ${t.exchanges}/${t.limits.max_refine_exchanges}` : t.kind === "work" ? `work ${t.message_count}/${t.limits.max_work_messages ?? 40}` : "chat"), " ",
      chip(t.status, STATUS_TONE[t.status] ?? "grey"), " ", t.private ? chip("private", "amber") : null, t.private ? " " : null, t.killed ? chip("AI stopped", "red") : null, t.killed ? " " : null,
      h("span", { class: "muted small", title: exactTime(t.last_message_at) }, `${relativeTime(t.last_message_at)} · ${t.message_count} messages · ${waitingText(t.waiting_for)}`))));
}

function globalKillControl(ctx: Ctx, on: boolean, reload: () => void): HTMLElement {
  const msg = h("div", {});
  const btn = h("button", { class: on ? "btn btn-primary" : "btn council-kill", type: "button", onclick: () => {
    ctx.api.post("/v1/council/kill", { on: !on, reason: on ? "resumed from the hub" : "stopped from the hub" }).then(reload, failure(msg));
  } }, on ? "Resume AI posting (all threads)" : "Stop all AI posting");
  return h("div", { class: `council-killbar${on ? " is-on" : ""}` }, h("span", {}, on ? chip("GLOBAL KILL SWITCH ON: no AI can post", "red") : chip("AI posting allowed", "green")), btn, msg);
}

function newThreadPanel(ctx: Ctx): HTMLElement {
  const title = h("input", { id: "council-title", type: "text", placeholder: "Title (optional: the first line is used)", autocomplete: "off", maxlength: 200 }) as HTMLInputElement;
  const body = h("textarea", { id: "council-new", rows: 5, placeholder: "Your message or idea…", "aria-label": "Your message" }) as HTMLTextAreaElement;
  const refine = toggle("Refine this idea: off", "Refine this idea: on");
  const priv = toggle("Private: off", "Private: on (owner and Claude only)");
  const out = h("div", {});
  const send = h("button", { class: "btn btn-primary", type: "button", onclick: () => {
    if (!body.value.trim()) { clear(out); out.append(h("p", { class: "callout callout-warn", role: "alert" }, "Write a message first.")); return; }
    send.setAttribute("disabled", "");
    ctx.api.post<ThreadDetail>("/v1/council/threads", { kind: refine.on() ? "refine" : "chat", content: body.value, private: priv.on(), ...(title.value.trim() ? { title: title.value.trim() } : {}) })
      .then((d) => ctx.go(link("council", d.thread.id)), failure(out)).finally(() => send.removeAttribute("disabled"));
  } }, "Start thread");
  return panel("New thread", [
    h("label", { for: "council-title", class: "small muted" }, "Title"), title, h("label", { for: "council-new", class: "small muted" }, "Message"), body, mentionBar(body),
    h("div", { class: "toolbar" }, refine, priv, send),
    h("p", { class: "muted small" }, "Refine: the invited participants take turns (each must add something new), at most 8 exchanges, then one of them posts the summary and the thread waits for you."), out]);
}

function tokensPanel(ctx: Ctx, into: HTMLElement): void {
  const list = h("div", {}); const out = h("div", {});
  const load = () => loadInto(list, () => ctx.api.get<{ items: Token[] }>("/v1/council/tokens"), (d) => d.items.length
    ? h("ul", { class: "council-tokenlist" }, ...d.items.map((t) => h("li", {}, chip(NAME[t.participant] ?? t.participant, "cyan"), " ", h("span", {}, t.label), " ", chip(t.state, t.state === "active" ? "green" : "grey"),
      t.scope === "x_scout" ? chip(SCOPE_WORDS.x_scout!, "violet") : null,
      h("span", { class: "muted small" }, ` expires ${relativeTime(t.expires_at) === "in the future" ? exactTime(t.expires_at) : relativeTime(t.expires_at)}`),
      t.state === "active" ? h("button", { class: "btn btn-quiet", type: "button", onclick: () => ctx.api.post(`/v1/council/tokens/${t.token_id}/revoke`, { reason: "revoked from the hub" }).then(load, failure(out)) }, "Revoke") : null)))
    : empty("No participant tokens", "Without a token a participant can only take part through your copy/paste relay."));
  const who = h("select", { "aria-label": "participant" }, ...["claude", "grok", "gpt"].map((p) => h("option", { value: p }, NAME[p]!))) as HTMLSelectElement;
  const label = h("input", { type: "text", placeholder: "label, e.g. claude responder", "aria-label": "token label", autocomplete: "off" }) as HTMLInputElement;
  // 0055: Grok can get a narrow token that only adds bounty entries and hack notes (a daily limit applies to each)
  const scope = h("select", { "aria-label": "what the token may do" }, ...Object.entries(SCOPE_WORDS).map(([k, v]) => h("option", { value: k }, v))) as HTMLSelectElement;
  const syncScope = () => { const grok = who.value === "grok"; scope.disabled = !grok; if (!grok) scope.value = "council_post"; };
  who.addEventListener("change", syncScope); syncScope();
  const issue = h("button", { class: "btn", type: "button", onclick: () => {
    const narrow = who.value === "grok" && scope.value === "x_scout";
    ctx.api.post<{ token: string; expires_at: string }>("/v1/council/tokens", { participant: who.value, label: label.value.trim() || `${who.value} ${narrow ? "x scout" : "responder"}`, ...(narrow ? { scope: "x_scout" } : {}) }).then((r) => {
      clear(out);
      out.append(h("div", { class: "callout", role: "status" }, h("p", {}, narrow
        ? `X scout token for Grok (shown once; expires ${exactTime(r.expires_at)}). It can only add bounty entries and hack notes, each with a daily limit. It cannot read threads, post messages or change anything else.`
        : `Token for ${NAME[who.value]} (shown once; expires ${exactTime(r.expires_at)}). It can only read threads and post as ${NAME[who.value]}.`),
        h("input", { type: "text", readonly: true, class: "mono", value: r.token, "aria-label": "issued token" })));
      load();
    }, failure(out));
  } }, "Issue token");
  into.append(h("p", { class: "muted small" }, "Owner act: a token lets one participant read the threads it may see and post as itself, nothing else. Hashed at rest, revocable."), list,
    h("div", { class: "toolbar" }, who, scope, label, issue), out);
  load();
}

// ----- one thread -----

function threadView(ctx: Ctx, id: string): HTMLElement {
  const root = h("div", { class: "view view-council" });
  const head = h("div", {}); const msgs = h("div", { class: "council-messages", "aria-live": "polite" }); const controls = h("div", {});
  let latest: ThreadDetail | null = null;
  const load = () => ctx.api.get<ThreadDetail>(`/v1/council/threads/${id}`).then((d) => {
    latest = d; clear(head); clear(msgs); clear(controls);
    head.append(threadHead(ctx, d, load));
    msgs.append(...d.messages.map(messageCard));
    controls.append(composePanel(ctx, d, load), ...(d.thread.private ? [] : [relayPanel(ctx, d, load)]));
  }, (e: unknown) => { clear(msgs); msgs.append(errorState(e, load)); });
  root.append(h("div", { class: "view-head" }, h("a", { class: "btn btn-quiet", href: "#/council" }, "◂ All threads"), h("h1", {}, "Council")), privacyBanner(), head, msgs, controls);
  msgs.append(loading("Loading the thread"));
  void load();
  // refresh while the thread is on screen (the participants post through their own tokens); the compose box is kept
  const tick = () => { if (!root.isConnected && latest) return; if (document.visibilityState !== "hidden" && root.isConnected) {
    ctx.api.get<ThreadDetail>(`/v1/council/threads/${id}`).then((d) => { if (latest && d.chain_head !== latest.chain_head) { latest = d; clear(msgs); msgs.append(...d.messages.map(messageCard)); } }, () => undefined);
  } setTimeout(tick, 30_000); };
  setTimeout(tick, 30_000);
  return root;
}

function threadHead(ctx: Ctx, d: ThreadDetail, reload: () => void): HTMLElement {
  const t = d.thread; const msg = h("div", {});
  const act = (path: string, body: unknown) => () => ctx.api.post(`/v1/council/threads/${t.id}/${path}`, body).then(reload, failure(msg));
  return h("section", { class: "panel council-head" }, h("div", { class: "panel-body" },
    h("h2", { class: "council-title" }, t.title),
    h("p", {}, kindChip(t, t.kind === "refine" ? `refine · exchange ${d.exchanges}/${t.limits.max_refine_exchanges}`
      : t.kind === "work" ? `work · Claude and Grok · ${t.message_count}/${t.limits.max_work_messages ?? 40} messages, then a closing summary${t.created_by && t.created_by !== "owner" ? ` · opened by ${t.created_by}` : ""}`
      : `chat · at most ${t.limits.max_ai_streak} AI in a row`), " ",
      chip(t.status, STATUS_TONE[t.status] ?? "grey"), " ", t.private ? chip("private: owner and Claude only", "amber") : null, t.private ? " " : null,
      d.global_kill ? chip("global kill switch on", "red") : null, d.global_kill ? " " : null, t.killed ? chip("AI stopped in this thread", "red") : null),
    h("p", { class: "council-waiting" }, h("strong", {}, waitingText(d.waiting_for))),
    h("div", { class: "toolbar" },
      h("button", { class: t.killed ? "btn btn-primary" : "btn council-kill", type: "button", onclick: act("kill", { on: !t.killed }) }, t.killed ? "Resume AI in this thread" : "Stop AI in this thread"),
      t.status === "closed" ? h("button", { class: "btn", type: "button", onclick: act("reopen", {}) }, "Reopen") : h("button", { class: "btn btn-quiet", type: "button", onclick: act("close", {}) }, "Close thread")),
    h("p", { class: "muted small mono council-chain", title: "hash chain head (append-only history)" }, `chain ${shortHash(d.chain_head, 16)} · ${t.message_count} messages`), msg));
}

export function messageCard(m: CouncilMessage): HTMLElement {
  const to = m.addressed_to.length ? m.addressed_to.map((p) => `@${NAME[p] ?? p}`).join(" ") : null;
  const header = h("header", { class: "council-msg-head" },
    h("strong", { class: "council-author" }, NAME[m.author_kind] ?? m.author_kind),
    m.relay === "owner_relay" ? chip("relayed by owner", "amber") : m.author_kind !== "owner" ? chip("own token", "grey") : null,
    m.message_type === "summary" ? chip("SUMMARY", "violet") : null,
    to ? h("span", { class: "muted small" }, `to ${to}`) : null,
    h("span", { class: "muted small council-time", title: exactTime(m.created_at) }, `#${m.seq} · ${relativeTime(m.created_at)}`));
  const body: Child = m.message_type === "summary" && m.summary ? summaryCard(m.summary) : h("div", { class: "council-body" }, m.content);
  return h("article", { class: `council-msg author-${m.author_kind}${m.message_type === "summary" ? " is-summary" : ""}`, "data-seq": m.seq },
    header, m.adds ? h("p", { class: "council-adds small" }, h("span", { class: "muted" }, "Adds: "), m.adds) : null, body);
}

export function summaryCard(s: CouncilSummary): HTMLElement {
  const list = (xs: string[]) => (xs.length ? h("ul", {}, ...xs.map((x) => h("li", {}, x))) : h("p", { class: "muted" }, "none"));
  return h("div", { class: "council-summary" },
    h("h3", {}, "Refined idea"), h("p", { class: "council-body" }, s.refined_idea),
    h("h3", {}, "Agreements"), list(s.agreements),
    h("h3", {}, "Disagreements"), s.disagreements.length ? h("ul", {}, ...s.disagreements.map((d) => h("li", {}, h("strong", {}, d.point), ": ", d.reasons))) : h("p", { class: "muted" }, "none"),
    h("h3", {}, "Open questions"), list(s.open_questions),
    h("h3", {}, "Effort and cost"), h("p", { class: "council-body" }, s.effort_cost),
    h("h3", {}, "Decisions for you"), list(s.decisions),
    h("p", { class: "muted small" }, "A proposal only: to act on it, use the existing flows (design review, approvals, release)."));
}

function composePanel(ctx: Ctx, d: ThreadDetail, reload: () => void): HTMLElement {
  const area = h("textarea", { id: "council-reply", rows: 4, placeholder: d.thread.status === "stopped" ? "Write to start a new round…" : "Your reply…", "aria-label": "Your reply" }) as HTMLTextAreaElement;
  const out = h("div", {});
  const send = h("button", { class: "btn btn-primary", type: "button", onclick: () => {
    if (!area.value.trim()) return;
    send.setAttribute("disabled", "");
    ctx.api.post(`/v1/council/threads/${d.thread.id}/messages`, { content: area.value }).then(() => { area.value = ""; reload(); }, failure(out)).finally(() => send.removeAttribute("disabled"));
  } }, "Send");
  if (d.thread.status === "closed") return panel("Reply", [h("p", { class: "muted" }, "The thread is closed. Reopen it to write.")]);
  return panel("Reply as owner", [area, mentionBar(area), h("div", { class: "toolbar" }, send), out]);
}

function relayPanel(ctx: Ctx, d: ThreadDetail, reload: () => void): HTMLElement {
  const preview = h("div", {}); const out = h("div", {});
  const copy = (who: "gpt" | "grok") => () => {
    ctx.api.get<{ text: string }>(`/v1/council/threads/${d.thread.id}/export`, { for: who }).then(async (r) => {
      clear(preview);
      const box = h("textarea", { readonly: true, rows: 6, class: "mono small", "aria-label": `thread export for ${NAME[who]}` }, r.text) as HTMLTextAreaElement;
      let copied = false;
      try { await navigator.clipboard.writeText(r.text); copied = true; } catch { /* no clipboard permission: the text is selectable below */ }
      preview.append(h("p", { role: "status", class: "small" }, copied ? `Copied for ${NAME[who]}: paste it into ${NAME[who]}, then add the reply below.` : `Select and copy this text for ${NAME[who]}:`), box);
      if (!copied) box.select();
    }, failure(preview));
  };
  const relayBox = (who: "gpt" | "grok") => {
    const area = h("textarea", { rows: 4, placeholder: `Paste ${NAME[who]}'s reply…`, "aria-label": `${NAME[who]}'s reply` }) as HTMLTextAreaElement;
    const asSummary = toggle("Summary: no", "Summary: yes (structured)");
    const add = h("button", { class: "btn", type: "button", onclick: () => {
      if (!area.value.trim()) return;
      ctx.api.post(`/v1/council/threads/${d.thread.id}/relay`, { author: who, content: area.value, ...(asSummary.on() ? { message_type: "summary" } : {}) }).then(() => { area.value = ""; clear(out); reload(); }, failure(out));
    } }, `Add ${NAME[who]}'s reply`);
    return h("div", { class: "council-relay" }, area, h("div", { class: "toolbar" }, add, asSummary));
  };
  return panel("Relay by copy and paste", [
    h("p", { class: "muted small" }, "GPT has no token, and Grok may not yet: copy the thread out (with the rules header), paste the reply back. It is recorded as that participant's message, relayed by you, under the same rules."),
    h("div", { class: "toolbar" }, h("button", { class: "btn", type: "button", onclick: copy("gpt") }, "Copy thread for GPT"), h("button", { class: "btn", type: "button", onclick: copy("grok") }, "Copy for Grok")),
    preview, relayBox("gpt"), relayBox("grok"), out]);
}
