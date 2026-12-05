import { describe, expect, it } from "vitest";
import { isPublicRequest } from "../auth.js";
import { readinessView } from "./readiness.js";
import { renderReadinessTv } from "./readiness-tv.js";

describe("readiness TV page (GET /hub/readiness)", () => {
  it("is plain server-rendered HTML from the committed record: no script, no inline style, every gate with its status", () => {
    const r = readinessView(); const html = renderReadinessTv(r);
    expect(html).toContain(`${r.passed} of ${r.total} gates passed`);
    expect(html).not.toMatch(/<script|style=|<style/i);
    expect(html).toContain('<link rel="stylesheet" href="/hub/assets/readiness-tv.css">');
    for (const g of r.gates) { expect(html).toContain(g.label); expect(html).toContain(`<td class="st">${g.status}</td>`); }
  });
  it("escapes every value", () => {
    const r = readinessView();
    const html = renderReadinessTv({ ...r, gates: [{ ...r.gates[0]!, label: "<img src=x onerror=1>", live: "\"'&" }] });
    expect(html).not.toContain("<img"); expect(html).toContain("&lt;img src=x onerror=1&gt;"); expect(html).toContain("&quot;&#39;&amp;");
  });
  it("is behind the bearer token, like /v1 (not in the public route list)", () => {
    expect(isPublicRequest("GET", "/hub/readiness")).toBe(false);
  });
});
