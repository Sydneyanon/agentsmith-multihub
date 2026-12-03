// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { brainBody, type Brain, type Forge } from "../src/view-brain.js";
import { isLibrary, libraryPanel, loadLibrary, understandingLines, type Library } from "../src/view-library.js";
import { ApiError } from "../src/api.js";

const fixture = <T,>(f: string): T => JSON.parse(readFileSync(join(import.meta.dirname, "fixtures", f), "utf8")) as T;
const LIB = fixture<Library>("library.json"); // kept equal to GET /v1/brain/library by apps/api/src/library/library.test.ts

describe("Brain tab: what it doesn't understand yet (the library's understanding map)", () => {
  it("the live record is a library record", () => { expect(isLibrary(LIB)).toBe(true); expect(isLibrary({})).toBe(false); });
  it("plain lines: counts of real and practice pairs, and practice pairs never count as real", () => {
    const t = understandingLines(LIB).textContent ?? "";
    expect(t).toContain("What it doesn't understand yet.");
    expect(t).toContain(`Real before-and-after examples: ${LIB.summary.real_pairs}.`);
    expect(t).toContain("they never count as real");
    if (LIB.map.every((r) => r.level === "insufficient evidence")) expect(t).toContain("It cannot yet judge any kind of bug");
    expect(t).not.toMatch(/\bunderstands\b|\bscore\b/i);
  });
  it("the records: one row per class with its derived level, the proposals with READY or NOT READY, the sources", () => {
    const el = libraryPanel(LIB); const t = el.textContent ?? "";
    expect(el.querySelectorAll("tbody tr").length).toBe(LIB.map.length);
    for (const r of LIB.map) expect(el.querySelector(`tr[data-class="${r.class}"]`)!.textContent).toContain(r.level);
    for (const p of LIB.proposals) expect(t).toContain(p.id);
    expect(t).toMatch(/READY TO BUILD|NOT READY/);
    expect(t).toContain("smartbugs/smartbugs-curated"); expect(t).toContain("sunweb3sec/defihacklabs");
    expect(libraryPanel(null).textContent).toContain("not available");
  });
  it("on the page it has its own section and heading, \"Security Knowledge Library\", with the lines up front and the map behind \"Show the records\"", () => {
    HTMLCanvasElement.prototype.getContext = (() => null) as never;
    const b = fixture<Brain>("brain.json"); const f = fixture<Forge>("forge.json");
    const page = brainBody(b, null, { engines: null, autopilot: null, forge: f, libraryLoad: { ok: true, library: LIB } });
    const sec = page.querySelector("section#bn-library")!;
    expect(sec).not.toBeNull();
    expect(sec.querySelector("h2")!.textContent).toBe("Security Knowledge Library");
    expect(sec.querySelector(".bn-understanding")!.textContent).toContain(`Real before-and-after examples: ${LIB.summary.real_pairs}.`);
    expect(sec.querySelector("details .bn-library")).not.toBeNull();
    expect(sec.querySelector("[role=alert]")).toBeNull();
    // it is a top-level section of its own, right after "What it's doing now", and no longer hidden inside "How it's getting better"
    const order = [...page.querySelectorAll("section.bn-section")].map((x) => x.id);
    expect(order.indexOf("bn-library")).toBe(order.indexOf("bn-now") + 1);
    expect(page.querySelector("#bn-better .bn-library")).toBeNull();
    expect(page.querySelector("#bn-better")!.textContent).toContain(`phase 1: ${LIB.summary.entries} entries`);
  });
  const failed = async (get: () => Promise<unknown>) => {
    HTMLCanvasElement.prototype.getContext = (() => null) as never;
    const load = await loadLibrary(get);
    const page = brainBody(fixture<Brain>("brain.json"), null, { engines: null, autopilot: null, forge: fixture<Forge>("forge.json"), libraryLoad: load });
    return { load, sec: page.querySelector("section#bn-library")!, page };
  };
  it("a failed load keeps the section and heading and shows an explicit error, never an empty library", async () => {
    const cases: Array<[string, () => Promise<unknown>, RegExp]> = [
      ["server error", () => Promise.reject(new ApiError(500, "internal_error")), /Backend error \(500\)/],
      ["network failure", () => Promise.reject(new ApiError(0, "network_error")), /Cannot reach the backend/],
      ["access refused", () => Promise.reject(new ApiError(401, "unauthorized")), /Locked/],
      ["unreadable reply", () => Promise.resolve({ unexpected: true }), /Unreadable reply/],
      ["thrown error", () => Promise.reject(new Error("boom")), /Unexpected error/],
    ];
    for (const [name, get, title] of cases) {
      const { load, sec, page } = await failed(get);
      expect(load.ok, name).toBe(false);
      expect(sec, name).not.toBeNull();
      expect(sec.querySelector("h2")!.textContent, name).toBe("Security Knowledge Library");
      const alert = sec.querySelector("[role=alert]")!;
      expect(alert, name).not.toBeNull();
      expect(alert.textContent, name).toMatch(/could not be loaded/);
      expect(alert.textContent, name).toMatch(title);
      expect(alert.textContent, name).toContain("not an empty library");
      expect(sec.querySelector(".bn-library"), name).toBeNull();
      expect(sec.querySelector(".bn-understanding"), name).toBeNull();
      expect(page.querySelector("#bn-better")!.textContent, name).toContain("could not be loaded");
    }
  });
  it("a successful load is passed through unchanged", async () => {
    const load = await loadLibrary(() => Promise.resolve(LIB));
    expect(load).toEqual({ ok: true, library: LIB });
  });
});
