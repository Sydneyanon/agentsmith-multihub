// Screenshots of the merged Brain and Loop tabs (the shared top: status, what needs you, the brain, three cards, Details), from fixtures.
// No API, no database: the built client (tsc -p apps/web/tsconfig.json && node scripts/copy-web.mjs) is served from dist/web and every
// /v1/* request is answered from fixtures:
//   - /v1/brain, /v1/brain/forge, /v1/autopilot: apps/web/test/fixtures (the Brain screenshot fixtures);
//   - /v1/loop: the committed loop ledger through the API's own loopView (apps/api/src/brain/loop), at the ledger's own time;
//   - /v1/mission: a small FIXTURE scout record written below (143 programmes, two scans in the Brain fixture's window, one older);
//   - /v1/engine/scoreboard: the API's own scoreboardView() (the committed Phase 1 scoreboard);
//   - /v1/brain/library: apps/web/test/fixtures/library.json; /v1/bounties/board: empty. /v1/engine/evaluation is not served (the page says so).
// Needs Playwright (require('playwright')).
//
//   node scripts/overview-screenshots.cjs [outDir]      default docs/screenshots/overview
const { createServer } = require("node:http");
const { readFileSync, mkdirSync, existsSync } = require("node:fs");
const { execFileSync } = require("node:child_process");
const { join, resolve, extname } = require("node:path");
const { chromium, devices } = require("playwright");

const root = resolve(__dirname, "..");
const outDir = resolve(process.argv[2] ?? join(root, "docs/screenshots/overview"));
const fx = (f) => readFileSync(join(root, "apps/web/test/fixtures", f), "utf8");
const loop = execFileSync("npx", ["tsx", "-e", `import { loopView } from "./apps/api/src/brain/loop/loop.ts"; import { LEDGER } from "./apps/api/src/brain/loop/ledger.generated.ts";
  process.stdout.write(JSON.stringify(loopView(LEDGER, new Date(LEDGER.generated_at))));`], { cwd: root, encoding: "utf8" });
const scoreboard = execFileSync("npx", ["tsx", "-e", `import { scoreboardView } from "./apps/api/src/engine-status.ts"; process.stdout.write(JSON.stringify(scoreboardView()));`], { cwd: root, encoding: "utf8" });
const run = (id, at) => ({ id, trigger: "schedule", started_by: "schedule", status: "succeeded", started_at: at, finished_at: at });
const mission = { version: "fixture", generated_at: "2026-12-03T08:00:00Z",
  scout: { sweeping: false, last_run: run("s3", "2026-12-03T07:00:00Z"), recent_runs: [run("s3", "2026-12-03T07:00:00Z"), run("s2", "2026-12-03T06:00:00Z"), run("s1", "2026-12-01T06:00:00Z")],
    next_due_at: "2026-12-03T09:00:00Z", sources: [], totals: { programmes: 143, active_or_reported: 120, new_7d: 9 } },
  bounties: { order: "priority", suitable: 0, top: [] }, current: { active: [], last_finished: null },
  replay: { source: { path: "fixture", sha256: "0".repeat(64), recorded_at: "2026-12-01T00:00:00Z", result: "fixture" }, label: "fixture", target: { programme: "fixture", repository: "fixture", commit: "0".repeat(40) }, stages: [] } };
const API = { "/v1/brain": fx("brain.json"), "/v1/brain/forge": fx("forge.json"), "/v1/autopilot": fx("autopilot.json"), "/v1/loop": loop, "/v1/mission": JSON.stringify(mission), "/v1/brain/library": fx("library.json"), "/v1/bounties/board": JSON.stringify({ items: [], total: 0 }),
  "/v1/engine/scoreboard": scoreboard,
  "/v1/engine/status": JSON.stringify({ generated_at: "2026-12-03T08:00:00Z", data_kind: "real", engine: { state: "running" } }) };
const TYPES = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html" };

const server = createServer((req, res) => {
  const path = (req.url ?? "/").split("?")[0];
  if (path.startsWith("/v1/")) { const body = API[path]; res.writeHead(body ? 200 : 404, { "content-type": "application/json" }); res.end(body ?? JSON.stringify({ error: "not_found" })); return; }
  const rel = path.replace(/^\/hub\/?/, "") || "index.html"; const file = join(root, "dist/web", rel);
  if (!existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }); res.end(readFileSync(file));
});

(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}/hub/`;
  mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch();
  const report = [];
  const shoot = async (name, ctxOpts, tab) => {
    const context = await browser.newContext({ deviceScaleFactor: 2, ...ctxOpts });
    await context.addInitScript(() => sessionStorage.setItem("agentsmith.hub.token", "fixture"));
    const page = await context.newPage(); const errors = [];
    page.on("pageerror", (e) => errors.push(String(e))); page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    await page.goto(`${base}#/${tab}`); await page.waitForSelector(".ov .bnh-chip"); await page.waitForTimeout(1800);
    await page.screenshot({ path: join(outDir, `${name}-${tab}-top.png`) });
    await page.screenshot({ path: join(outDir, `${name}-${tab}-full.png`), fullPage: true });
    // items 1-3 above the fold: the bottom of the brain picture's canvas, against the viewport height
    const fold = await page.evaluate(() => { const c = document.querySelector(".ov .bnh-canvas"); const r = c ? c.getBoundingClientRect() : null; const nav = [...document.querySelectorAll("nav, .bottom-nav, .tabbar")].map((n) => n.getBoundingClientRect()).filter((b) => b.bottom >= innerHeight - 1 && b.top > innerHeight / 2)[0];
      return { canvasBottom: r ? Math.round(r.bottom + scrollY) : null, viewport: nav ? Math.round(nav.top) : innerHeight, overflow: document.documentElement.scrollWidth - innerWidth }; });
    report.push([`${name} ${tab}`, errors, fold]);
    await context.close();
  };
  for (const tab of ["brain", "loop"]) {
    await shoot("desktop", { viewport: { width: 1440, height: 900 } }, tab);
    await shoot("phone", { ...devices["iPhone 13"] }, tab);
  }
  if (process.env.GIF) { // a short phone GIF of the brain picture: frames every 120 ms, joined by ffmpeg below
    const context = await browser.newContext({ ...devices["iPhone 13"] }); await context.addInitScript(() => sessionStorage.setItem("agentsmith.hub.token", "fixture"));
    const page = await context.newPage(); await page.goto(`${base}#/brain`); await page.waitForSelector(".ov .bnh-chip"); await page.waitForTimeout(1500);
    const stage = await page.$(".ov .bnh"); await stage.scrollIntoViewIfNeeded(); mkdirSync(join(outDir, "gif"), { recursive: true });
    for (let i = 0; i < 40; i++) { await stage.screenshot({ path: join(outDir, "gif", `f${String(i).padStart(3, "0")}.png`) }); await page.waitForTimeout(120); }
    await context.close();
  }
  await shoot("reduced", { viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" }, "loop");
  await browser.close(); server.close();
  for (const [name, errors, fold] of report) console.log(`${name}: canvas bottom ${fold.canvasBottom}px of ${fold.viewport}px visible (viewport less any fixed bottom nav); horizontal overflow ${fold.overflow}px; errors: ${errors.length ? errors.join(" | ") : "none"}`);
  console.log(`wrote screenshots to ${outDir}`);
})().catch((e) => { console.error(e); server.close(); process.exit(1); });
