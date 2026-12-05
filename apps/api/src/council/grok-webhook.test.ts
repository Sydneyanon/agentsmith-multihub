import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { GROK_WEBHOOK_URL, grokNotifier, shouldPushToGrok, signature } from "./grok-webhook.js";

const SECRET = "SYNTHETIC-test-secret";
const tick = () => new Promise((r) => setTimeout(r, 0));

describe("hub push to Grok (council work threads)", () => {
  it("signs Stripe-style: t=<unix>,v1=hex HMAC-SHA256 of \"t.body\"", () => {
    const body = '{"thread_id":"t","seq":3}';
    expect(signature(SECRET, body, 1_700_000_000)).toBe(`t=1700000000,v1=${createHmac("sha256", SECRET).update(`1700000000.${body}`).digest("hex")}`);
  });
  it("pushes only for Claude's own post in a work thread addressed to grok", () => {
    expect(shouldPushToGrok("claude", "work", ["grok"])).toBe(true);
    expect(shouldPushToGrok("grok", "work", ["claude"])).toBe(false);
    expect(shouldPushToGrok("owner", "work", ["grok"])).toBe(false);
    expect(shouldPushToGrok("claude", "chat", ["grok"])).toBe(false);
    expect(shouldPushToGrok("claude", "work", [])).toBe(false);
  });
  it("posts ids only, to the fixed URL, with a verifiable signature and a 5 s timeout", async () => {
    const sent: Array<{ url: string; init: { method: string; headers: Record<string, string>; body: string; signal: AbortSignal } }> = [];
    const n = grokNotifier({ secret: SECRET, log: { warn: () => {} }, now: () => 1_700_000_000_500, fetch: async (url, init) => { sent.push({ url, init }); return { ok: true, status: 200 }; } });
    n({ thread_id: "b70206e9-aa0e-4912-9faa-83d03a5ed8e1", seq: 5 }); await tick();
    expect(sent).toHaveLength(1); const { url, init } = sent[0]!;
    expect(url).toBe(GROK_WEBHOOK_URL); expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ thread_id: "b70206e9-aa0e-4912-9faa-83d03a5ed8e1", seq: 5 });
    expect(init.headers["x-council-signature"]).toBe(signature(SECRET, init.body, 1_700_000_000));
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });
  it("is fire-and-forget: returns at once even if the webhook hangs, and logs failures without the secret", async () => {
    const logs: string[] = []; const log = { warn: (o: object, m: string) => logs.push(`${m} ${JSON.stringify(o)}`) };
    let resolve!: () => void; const hang = new Promise<never>((_, rej) => { resolve = () => rej(new Error(`boom ${SECRET}`)); });
    const n = grokNotifier({ secret: SECRET, log, fetch: () => hang });
    const t0 = Date.now(); expect(n({ thread_id: "t", seq: 1 })).toBeUndefined(); expect(Date.now() - t0).toBeLessThan(50);
    resolve(); await tick(); await tick();
    expect(logs).toHaveLength(1); expect(logs[0]).toContain("grok webhook failed"); expect(logs.join()).not.toContain(SECRET);
    const refused = grokNotifier({ secret: SECRET, log, fetch: async () => ({ ok: false, status: 500 }) });
    refused({ thread_id: "t", seq: 2 }); await tick(); await tick();
    expect(logs[1]).toContain("grok webhook refused"); expect(logs[1]).toContain("500");
  });
  it("does nothing without a secret", async () => {
    let calls = 0; const n = grokNotifier({ secret: "  ", log: { warn: () => {} }, fetch: async () => { calls++; return { ok: true, status: 200 }; } });
    n({ thread_id: "t", seq: 1 }); await tick(); expect(calls).toBe(0);
    grokNotifier({ secret: undefined, log: { warn: () => {} } })({ thread_id: "t", seq: 1 });
  });
  it("aborts after the timeout", async () => {
    const logs: string[] = [];
    const n = grokNotifier({ secret: SECRET, timeoutMs: 20, log: { warn: (o, m) => logs.push(`${m} ${JSON.stringify(o)}`) }, fetch: (_u, init) => new Promise((_, rej) => init.signal.addEventListener("abort", () => rej(init.signal.reason))) });
    n({ thread_id: "t", seq: 1 }); await new Promise((r) => setTimeout(r, 80));
    expect(logs).toHaveLength(1); expect(logs[0]).toContain("TimeoutError");
  });
});
