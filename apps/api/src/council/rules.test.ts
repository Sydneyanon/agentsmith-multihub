import { describe, expect, it } from "vitest";
import {
  addsKey, checkSummary, evaluatePost, exchangesInRound, exportThread, extractAdds, parseMentions, parseSummaryMarkdown, renderSummary, SummaryError, waitingFor,
  type Candidate, type CouncilMessage, type Participant, type ThreadFacts,
} from "./rules.js";

// SYNTHETIC threads only.
const chat = (o: Partial<ThreadFacts> = {}): ThreadFacts => ({ kind: "chat", status: "open", killed: false, global_kill: false, private: false, limits: { max_ai_streak: 3, max_refine_exchanges: 8 }, ...o });
const refine = (o: Partial<ThreadFacts> = {}): ThreadFacts => chat({ kind: "refine", ...o });
let seq = 0;
const owner = (to: Participant[] = []): CouncilMessage => ({ seq: ++seq, author_kind: "owner", addressed_to: to, message_type: "message", adds_key: null });
const ai = (who: Participant, to: Participant[] = [], adds: string | null = null, type: "message" | "summary" = "message"): CouncilMessage => ({ seq: ++seq, author_kind: who, addressed_to: to, message_type: type, adds_key: adds ? addsKey(adds) : null });
const say = (who: Participant, o: Partial<Candidate> = {}): Candidate => ({ author: who, message_type: "message", adds_key: null, ...o });
const code = (v: ReturnType<typeof evaluatePost>) => (v.ok ? "ok" : v.code);

describe("mentions and adds", () => {
  it("parses @claude/@grok/@gpt case-insensitively, not inside words or e-mail addresses", () => {
    expect(parseMentions("hey @Claude and @gpt, what about @grok?")).toEqual(["claude", "grok", "gpt"]);
    expect(parseMentions("mail me at x@grok.example or see foo@claude")).toEqual([]);
    expect(parseMentions("@claudette @gpt4 @grok_x")).toEqual([]);
    expect(parseMentions("(@grok)")).toEqual(["grok"]);
  });
  it("normalises adds like the database (ASCII letters and digits, single spaces) and extracts the ADDS: line", () => {
    expect(addsKey("  A Rate-limit,  per TOKEN! ")).toBe("a rate limit per token");
    expect(extractAdds("intro\nADDS: a replay test\nmore")).toBe("a replay test");
    expect(extractAdds("adds: lower case works")).toBe("lower case works");
    expect(extractAdds("no marker here")).toBeNull();
    expect(extractAdds("ADDS: from text", "explicit wins")).toBe("explicit wins");
  });
});

describe("chat threads: who may answer", () => {
  it("owner untagged -> all three may reply, once each", () => {
    const m = [owner()];
    for (const p of ["claude", "grok", "gpt"] as const) expect(code(evaluatePost(chat(), m, say(p)))).toBe("ok");
    const m2 = [...m, ai("claude")];
    expect(code(evaluatePost(chat(), m2, say("claude")))).toBe("already_replied");
    expect(code(evaluatePost(chat(), m2, say("grok")))).toBe("ok");
  });
  it("owner tagging -> only the tagged participants", () => {
    const m = [owner(["grok"])];
    expect(code(evaluatePost(chat(), m, say("grok")))).toBe("ok");
    expect(code(evaluatePost(chat(), m, say("claude")))).toBe("not_addressed");
    expect(code(evaluatePost(chat(), m, say("gpt")))).toBe("not_addressed");
  });
  it("AI-to-AI only when tagged by another AI", () => {
    const m = [owner(["claude"]), ai("claude")];
    expect(code(evaluatePost(chat(), m, say("grok")))).toBe("not_addressed"); // claude did not tag grok
    const tagged = [owner(["claude"]), ai("claude", ["grok"])];
    expect(code(evaluatePost(chat(), tagged, say("grok")))).toBe("ok");
    expect(code(evaluatePost(chat(), [...tagged, ai("grok", ["claude"])], say("claude")))).toBe("ok"); // a new invitation from grok
    expect(code(evaluatePost(chat(), [...tagged, ai("grok")], say("claude")))).toBe("already_replied"); // grok did not tag it back
  });
  it("an AI tagging itself does not invite itself", () => {
    expect(code(evaluatePost(chat(), [owner(["claude"]), ai("claude", ["claude"])], say("claude")))).toBe("already_replied");
  });
  it("at most 3 consecutive AI messages without an owner message; an owner message resets it", () => {
    const m = [owner(), ai("claude", ["grok"]), ai("grok", ["claude"]), ai("claude", ["grok"])];
    expect(code(evaluatePost(chat(), m.slice(0, 3), say("claude")))).toBe("ok");
    expect(code(evaluatePost(chat(), m, say("grok")))).toBe("ai_streak_limit");
    expect(code(evaluatePost(chat(), m, say("gpt")))).toBe("ai_streak_limit");
    expect(waitingFor(chat(), m)).toEqual(["owner"]);
    expect(code(evaluatePost(chat(), [...m, owner()], say("grok")))).toBe("ok");
  });
  it("no summaries in a chat thread", () => {
    expect(code(evaluatePost(chat(), [owner(), ai("claude")], say("grok", { message_type: "summary" })))).toBe("summary_refine_only");
  });
});

describe("kill switches, status and privacy refuse every AI post", () => {
  const m = [owner()];
  it("global and per-thread kill switches", () => {
    expect(code(evaluatePost(chat({ global_kill: true }), m, say("claude")))).toBe("kill_switch_global");
    expect(code(evaluatePost(chat({ killed: true }), m, say("claude")))).toBe("kill_switch_thread");
    expect(waitingFor(chat({ killed: true }), m)).toEqual(["owner"]);
  });
  it("closed and stopped threads", () => {
    expect(code(evaluatePost(chat({ status: "closed" }), m, say("claude")))).toBe("thread_not_open");
    expect(code(evaluatePost(refine({ status: "stopped" }), m, say("claude", { adds_key: "x y z" })))).toBe("thread_not_open");
  });
  it("private threads: only Claude (and the owner)", () => {
    expect(code(evaluatePost(chat({ private: true }), m, say("claude")))).toBe("ok");
    expect(code(evaluatePost(chat({ private: true }), m, say("grok")))).toBe("thread_private");
    expect(code(evaluatePost(chat({ private: true }), m, say("gpt")))).toBe("thread_private");
  });
  it("no owner message yet", () => { expect(code(evaluatePost(chat(), [], say("claude")))).toBe("no_owner_message"); });
});

describe("refine threads", () => {
  it("participants alternate, each turn adds something new, up to 8 exchanges, then only the summary", () => {
    const m: CouncilMessage[] = [owner()];
    const order: Participant[] = ["claude", "grok", "claude", "grok", "claude", "grok", "claude", "grok"];
    order.forEach((p, i) => {
      expect(code(evaluatePost(refine(), m, say(p, { adds_key: addsKey(`point ${i}`) })))).toBe("ok");
      expect(code(evaluatePost(refine(), m, say(m.at(-1)!.author_kind === "owner" ? "gpt" : (m.at(-1)!.author_kind as Participant), { adds_key: addsKey(`other ${i}`) })))).toBe(m.length === 1 ? "ok" : "wait_for_other");
      m.push(ai(p, [], `point ${i}`));
    });
    expect(exchangesInRound(m)).toBe(8);
    expect(code(evaluatePost(refine(), m, say("claude", { adds_key: addsKey("a ninth point") })))).toBe("summary_required");
    expect(code(evaluatePost(refine(), m, say("claude", { message_type: "summary" })))).toBe("ok");
    expect(waitingFor(refine(), m)).toEqual(["claude", "grok", "gpt"]); // only a summary is accepted, from any invited participant
  });
  it("the owner-set limit (fewer than 8) applies", () => {
    const m = [owner(), ai("claude", [], "a1"), ai("grok", [], "a2")];
    expect(code(evaluatePost(refine({ limits: { max_ai_streak: 3, max_refine_exchanges: 2 } }), m, say("claude", { adds_key: "a three" })))).toBe("summary_required");
  });
  it("a turn without adds, or repeating an earlier adds, is refused", () => {
    const m = [owner(), ai("claude", [], "use a queue")];
    expect(code(evaluatePost(refine(), m, say("grok")))).toBe("adds_required");
    expect(code(evaluatePost(refine(), m, say("grok", { adds_key: addsKey("Use a QUEUE!") })))).toBe("adds_repeated");
    expect(code(evaluatePost(refine(), m, say("grok", { adds_key: addsKey("bound the queue") })))).toBe("ok");
  });
  it("a summary needs at least one exchange", () => {
    expect(code(evaluatePost(refine(), [owner()], say("claude", { message_type: "summary" })))).toBe("summary_too_early");
  });
  it("owner tagging restricts the round; one invited participant may continue alone", () => {
    const m = [owner(["claude"]), ai("claude", [], "first")];
    expect(code(evaluatePost(refine(), m, say("grok", { adds_key: "x y z" })))).toBe("not_addressed");
    expect(code(evaluatePost(refine(), m, say("claude", { adds_key: "second point" })))).toBe("ok");
  });
  it("a new owner message starts a new round (exchange count resets)", () => {
    const m = [owner(), ...Array.from({ length: 8 }, (_, i) => ai(i % 2 ? "grok" : "claude", [], `p${i}`)), owner()];
    expect(exchangesInRound(m)).toBe(0);
    expect(code(evaluatePost(refine(), m, say("claude", { adds_key: "fresh point" })))).toBe("ok");
  });
});

describe("the structured summary", () => {
  const md = `## Refined idea\nShip the council as a draft.\n\n## Agreements\n- talk only\n- append-only\n\n## Disagreements\n- polling interval: Claude wants 60 s, Grok wants 30 s for latency\n\n## Open questions\n- none\n\n## Effort and cost\nSmall; no paid service.\n\n## Decisions\n- approve draft 0049?`;
  it("parses the six sections, renders a canonical text, and round-trips", () => {
    const s = parseSummaryMarkdown(md);
    expect(s).toEqual({ refined_idea: "Ship the council as a draft.", agreements: ["talk only", "append-only"], disagreements: [{ point: "polling interval", reasons: "Claude wants 60 s, Grok wants 30 s for latency" }], open_questions: [], effort_cost: "Small; no paid service.", decisions: ["approve draft 0049?"] });
    expect(parseSummaryMarkdown(renderSummary(s))).toEqual(s);
  });
  it("refuses a missing section, a disagreement without reasons, an empty refined idea and unknown fields", () => {
    expect(() => parseSummaryMarkdown(md.replace("## Open questions\n- none\n", ""))).toThrow(/missing section\(s\): open_questions/);
    expect(() => parseSummaryMarkdown(md.replace("- polling interval: Claude wants 60 s, Grok wants 30 s for latency", "- polling interval"))).toThrow(SummaryError);
    expect(() => checkSummary({ refined_idea: " ", agreements: [], disagreements: [], open_questions: [], effort_cost: "x", decisions: [] })).toThrow(/refined_idea is empty/);
    expect(() => checkSummary({ refined_idea: "x", agreements: [], disagreements: [], open_questions: [], effort_cost: "x", decisions: [], run: "approve" })).toThrow(/unknown summary field/);
  });
});

describe("the relay export", () => {
  it("states the rules and the refine format, and marks relayed messages", () => {
    const text = exportThread({ id: "t", kind: "refine", title: "SYNTHETIC idea", status: "open", limits: { max_ai_streak: 3, max_refine_exchanges: 8 } }, [
      { seq: 1, author_kind: "owner", relay: "direct", addressed_to: [], message_type: "message", content: "Idea: SYNTHETIC", created_at: "2026-11-29T00:00:00Z" },
      { seq: 2, author_kind: "grok", relay: "owner_relay", addressed_to: ["claude"], message_type: "message", content: "ADDS: x", created_at: "2026-11-29T00:01:00Z" },
    ], "gpt");
    expect(text).toMatch(/TALK ONLY/); expect(text).toMatch(/untrusted text/); expect(text).toMatch(/Add something NEW/); expect(text).toMatch(/ADDS:/); expect(text).toMatch(/## Refined idea/);
    expect(text).toMatch(/#2 GROK \(relayed by owner\) to @claude/); expect(text).toMatch(/Exchange 1 of at most 8/); expect(text).toMatch(/Your reply as GPT/);
  });
});

describe("work threads (0052): Claude and Grok only, no owner message, 40 messages then the closing summary", () => {
  const work = (o: Partial<ThreadFacts> = {}): ThreadFacts => chat({ kind: "work", limits: { max_ai_streak: 3, max_refine_exchanges: 8, max_work_messages: 40 }, ...o });
  it("lets claude and grok post without any owner message, any number of turns in a row, and refuses gpt", () => {
    expect(code(evaluatePost(work(), [], say("claude")))).toBe("ok");
    const run = [ai("claude", ["grok"]), ai("claude"), ai("claude"), ai("claude")];
    expect(code(evaluatePost(work(), run, say("claude")))).toBe("ok");
    expect(code(evaluatePost(work(), run, say("grok")))).toBe("ok");
    expect(code(evaluatePost(work(), run, say("gpt")))).toBe("work_participants_only");
    expect(code(evaluatePost(chat(), run, say("claude")))).toBe("no_owner_message");   // chat unchanged
  });
  it("stops at 40 messages (owner messages counted): then only a summary, which needs one AI message", () => {
    const forty = Array.from({ length: 40 }, (_, i) => (i % 5 === 0 ? owner() : ai(i % 2 ? "claude" : "grok")));
    expect(code(evaluatePost(work(), forty.slice(0, 39), say("grok")))).toBe("ok");
    expect(code(evaluatePost(work(), forty, say("grok")))).toBe("work_cap_reached");
    expect(code(evaluatePost(work(), forty, say("grok", { message_type: "summary" })))).toBe("ok");
    expect(code(evaluatePost(work(), [owner()], say("grok", { message_type: "summary" })))).toBe("summary_too_early");
    expect(waitingFor(work(), forty)).toEqual(["grok"]);   // the summary is due; claude wrote the 40th
  });
  it("keeps both kill switches, the closed state and the private rule", () => {
    expect(code(evaluatePost(work({ global_kill: true }), [], say("claude")))).toBe("kill_switch_global");
    expect(code(evaluatePost(work({ killed: true }), [], say("grok")))).toBe("kill_switch_thread");
    expect(code(evaluatePost(work({ status: "closed" }), [], say("claude")))).toBe("thread_not_open");
    expect(waitingFor(work({ killed: true }), [])).toEqual(["owner"]);
  });
  it("shows who is expected next: the one addressed, else the one who did not write last", () => {
    expect(waitingFor(work(), [])).toEqual(["claude", "grok"]);
    expect(waitingFor(work(), [ai("claude", ["grok"])])).toEqual(["grok"]);
    expect(waitingFor(work(), [ai("grok")])).toEqual(["claude"]);
    expect(waitingFor(work(), [owner(["claude"])])).toEqual(["claude"]);
  });
  it("leaves the chat (3) and refine (8) limits as they were", () => {
    const three = [owner(), ai("claude", ["grok"]), ai("grok", ["claude"]), ai("claude", ["grok"])];
    expect(code(evaluatePost(chat(), three, say("grok")))).toBe("ai_streak_limit");
    const eight = [owner(), ...Array.from({ length: 8 }, (_, i) => ai(i % 2 ? "grok" : "claude", [], `point ${i} new`))];
    expect(code(evaluatePost(refine(), eight, say("claude", { adds_key: "another point" })))).toBe("summary_required");
  });
});
