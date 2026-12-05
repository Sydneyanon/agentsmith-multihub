import { createHmac } from "node:crypto";
import { outboundFetch } from "../net/outbound.js";

/**
 * Hub push to Grok (Grok lead decision, TSK approved, 5 Dec 2026): when CLAUDE posts in a WORK thread addressed to grok, the hub POSTs
 * `{"thread_id": ..., "seq": ...}` (ids only, never content) to Grok's automation webhook, signed Stripe-style:
 *
 *   X-Council-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256(secret, "<t>.<body>")>
 *
 * Fire-and-forget: the post has already been stored and answered when this runs; the call has a 5 s timeout, is never awaited by the
 * route, and a failure is only logged (never the secret, never the body's content). No secret configured (GROK_WEBHOOK_SECRET unset)
 * means no push. The URL is fixed here: configuration can switch the push off, not send ids anywhere else.
 * The request goes through the SSRF-guarded outboundFetch (net/outbound.ts), like every other outbound request of the app.
 * The posting guards are untouched: this runs only after postAiMessage / openWorkThread succeeded.
 */
export const GROK_WEBHOOK_URL = "https://api2.cursor.sh/automations/webhook/595150d8-f80d-5036-8554-e30a5c8584a5";
export const GROK_WEBHOOK_TIMEOUT_MS = 5_000;

export type GrokPush = { thread_id: string; seq: number };
export type GrokNotifier = (event: GrokPush) => void;
type Log = { warn: (obj: object, msg: string) => void };
type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal: AbortSignal }) => Promise<{ ok: boolean; status: number }>;

export function signature(secret: string, body: string, unixSeconds: number): string {
  return `t=${unixSeconds},v1=${createHmac("sha256", secret).update(`${unixSeconds}.${body}`).digest("hex")}`;
}

/** the one case that pushes: Claude's own post, in a work thread, addressed to grok */
export function shouldPushToGrok(author: string, threadKind: string, addressedTo: readonly string[]): boolean {
  return author === "claude" && threadKind === "work" && addressedTo.includes("grok");
}

export function grokNotifier(opts: { secret: string | undefined; log: Log; fetch?: Fetch; now?: () => number; url?: string; timeoutMs?: number }): GrokNotifier {
  const secret = opts.secret?.trim();
  if (!secret) return () => {};
  const send = opts.fetch ?? (outboundFetch as unknown as Fetch);
  const now = opts.now ?? Date.now; const url = opts.url ?? GROK_WEBHOOK_URL; const timeoutMs = opts.timeoutMs ?? GROK_WEBHOOK_TIMEOUT_MS;
  return (event) => {
    const body = JSON.stringify({ thread_id: event.thread_id, seq: event.seq });
    const headers = { "content-type": "application/json", "x-council-signature": signature(secret, body, Math.floor(now() / 1000)) };
    void (async () => {
      try {
        const r = await send(url, { method: "POST", headers, body, signal: AbortSignal.timeout(timeoutMs) });
        if (!r.ok) opts.log.warn({ thread_id: event.thread_id, seq: event.seq, status: r.status }, "council: grok webhook refused");
      } catch (error) {
        opts.log.warn({ thread_id: event.thread_id, seq: event.seq, error: error instanceof Error ? error.name : "error" }, "council: grok webhook failed");
      }
    })();
  };
}
