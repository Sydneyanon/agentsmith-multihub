import { clear, h } from "./dom.js";
import { describeError } from "./api.js";
import { errorState, loading } from "./components.js";
import { exactTime, relativeTime } from "./format.js";
import { konst, num } from "./num.js";

export const REFRESH_MS = 15_000;

/** Filled in by livePanel: `refresh()` reloads now (after an action), even while a hold is in force. */
export interface LiveHandle { refresh: () => void }

export interface LiveOpts<T> {
  intervalMs?: number;
  generatedAt?: (data: T) => string | null;
  now?: () => Date;
  /** A reason to hold the automatic refresh (e.g. older pages are loaded), or null. Editing a field always holds it. */
  hold?: () => string | null;
  handle?: LiveHandle;
}

/**
 * True while the user is working in a form inside `scope`: a field has focus, or a field's value differs from what was rendered.
 * An automatic refresh would replace the content and throw that work away, so it waits.
 */
export function isEditing(scope: HTMLElement): boolean {
  const active = typeof document !== "undefined" ? document.activeElement : null;
  if (active && active !== scope && scope.contains(active) && active.matches("input, textarea, select")) return true;
  for (const el of Array.from(scope.querySelectorAll("input, textarea, select"))) {
    if (el instanceof HTMLSelectElement) {
      const opts = Array.from(el.options); const def = Math.max(0, opts.findIndex((o) => o.defaultSelected));
      if (opts.length && el.selectedIndex !== def) return true;
    } else if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) { if (el.checked !== el.defaultChecked) return true; }
    else if ((el as HTMLInputElement | HTMLTextAreaElement).value !== (el as HTMLInputElement | HTMLTextAreaElement).defaultValue) return true;
  }
  return false;
}

/** Open/closed state of every <details> by its summary text, so a refresh does not collapse what the user expanded. */
function detailsState(scope: HTMLElement): Map<string, boolean> {
  const m = new Map<string, boolean>();
  for (const d of Array.from(scope.querySelectorAll("details"))) { const k = d.querySelector("summary")?.textContent ?? ""; if (k && !m.has(k)) m.set(k, d.open); }
  return m;
}
function restoreDetails(scope: Node, state: Map<string, boolean>): void {
  if (!state.size || !(scope instanceof Element || scope instanceof DocumentFragment)) return;
  for (const d of Array.from(scope.querySelectorAll("details"))) { const k = d.querySelector("summary")?.textContent ?? ""; const open = state.get(k); if (open !== undefined) d.open = open; }
}

/**
 * Live panel: loads, renders, then refreshes in place every `intervalMs` while the tab is visible. The freshness line always says
 * when the server computed what is shown. A failed refresh keeps the last good view but replaces "live" with "stale since …",
 * so old data is never presented as current; the next successful refresh makes it live again. A refresh waits while the user is
 * editing a field in the panel or `hold` gives a reason, and the line says so. Stops by itself once the element leaves the page.
 */
export function livePanel<T>(load: () => Promise<T>, render: (data: T) => Node, opts: LiveOpts<T> = {}): HTMLElement {
  const intervalMs = opts.intervalMs ?? REFRESH_MS;
  const now = opts.now ?? (() => new Date());
  const body = h("div", { class: "live-body" });
  const fresh = h("p", { class: "freshness muted small", role: "status", "aria-live": "polite" });
  const root = h("div", { class: "live" }, fresh, body);
  let lastGood: { at: Date; generated: string | null } | null = null;
  let failingSince: Date | null = null;
  let lastError: unknown = null;
  let heldFor: string | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let started = false;
  let inFlight = false;

  const stamp = () => {
    clear(fresh);
    if (!lastGood) return;
    const age = now().getTime() - lastGood.at.getTime();
    const stale = failingSince !== null || age > 2 * intervalMs;
    fresh.className = `freshness small ${stale ? "is-stale" : "is-live"}`;
    fresh.append(h("span", { class: "live-dot", "aria-hidden": "true" }),
      stale ? `Stale since ${exactTime((failingSince ?? lastGood.at).toISOString())}: showing data the server computed at ${exactTime(lastGood.generated)}.`
        : `Live: refreshed ${relativeTime(lastGood.at.toISOString(), now())}; server time ${exactTime(lastGood.generated)}; refreshes every `);
    // the cadence is the panel's own setting (a constant in the code), not a record value
    if (!stale) fresh.append(num(intervalMs / 1000, konst("intervalMs", "apps/web/src/live.ts (livePanel: REFRESH_MS or the page's intervalMs)")), " s while this tab is open.");
    if (failingSince !== null && lastError !== null) fresh.append(h("span", { class: "muted" }, ` Last refresh failed: ${describeError(lastError).title}.`));
    if (heldFor) fresh.append(h("span", { class: "muted" }, ` Refresh paused ${heldFor}.`));
  };
  const schedule = () => { if (timer) clearTimeout(timer); timer = setTimeout(() => tick(false), intervalMs); };
  const tick = (force: boolean) => {
    if (started && !root.isConnected) { if (timer) clearTimeout(timer); return; } // the view was replaced: stop polling
    if (root.isConnected) started = true;
    if (!force && typeof document !== "undefined" && document.visibilityState === "hidden") { schedule(); return; }
    if (!force && lastGood) {
      const reason = isEditing(body) ? "while you are editing" : opts.hold?.() ?? null;
      if (reason) { heldFor = reason; stamp(); schedule(); return; }
    }
    if (inFlight) { schedule(); return; }
    inFlight = true;
    load().then((data) => {
      const keep = detailsState(body);
      const node = render(data); // a render error falls through to the error branch below, like a failed load
      restoreDetails(node, keep);
      failingSince = null; lastError = null; heldFor = null; lastGood = { at: now(), generated: opts.generatedAt?.(data) ?? null };
      clear(body); body.append(node); stamp(); schedule();
    }).catch((error: unknown) => {
      if (!lastGood) { clear(body); body.append(errorState(error, () => tick(true))); }
      else { failingSince ??= now(); lastError = error; heldFor = null; stamp(); }
      schedule();
    }).finally(() => { inFlight = false; });
  };
  if (opts.handle) opts.handle.refresh = () => tick(true);
  body.append(loading());
  tick(true);
  if (typeof document !== "undefined") {
    const onVisible = () => {
      if (started && !root.isConnected) { document.removeEventListener("visibilitychange", onVisible); return; }
      if (document.visibilityState === "visible" && root.isConnected) tick(false);
    };
    document.addEventListener("visibilitychange", onVisible);
  }
  return root;
}

/** Drop-in for loadInto: the container shows a live panel. Returns the handle so an action can reload it at once. */
export function liveInto<T>(container: HTMLElement, load: () => Promise<T>, render: (data: T) => Node, opts: Omit<LiveOpts<T>, "handle"> = {}): LiveHandle {
  const handle: LiveHandle = { refresh: () => {} };
  clear(container); container.append(livePanel(load, render, { ...opts, handle }));
  return handle;
}

/** For views whose `load()` is called once and again after each action: the first call starts the live panel, later calls refresh it. */
export function liveLoader<T>(container: HTMLElement, load: () => Promise<T>, render: (data: T) => Node, opts: Omit<LiveOpts<T>, "handle"> = {}): () => void {
  let handle: LiveHandle | null = null;
  return () => { if (handle) handle.refresh(); else handle = liveInto(container, load, render, opts); };
}
