// Screenshots of the Brain tab from the test fixtures (apps/web/test/fixtures: brain.json, forge.json, autopilot.json). No API, no database:
// the built client (npm run build, or tsc -p apps/web/tsconfig.json && node scripts/copy-web.mjs) is served from dist/web and every
// /v1/* request is answered from the fixtures. Needs Playwright (require('playwright')).
//
//   node scripts/brain-screenshots.cjs [outDir]      default docs/screenshots/brain-redesign
const { createServer } = require("node:http");
const { readFileSync, mkdirSync, existsSync } = require("node:fs");
const { join, resolve, extname } = require("node:path");
const { chromium, devices } = require("playwright");

const root = resolve(__dirname, "..");
const outDir = resolve(process.argv[2] ?? join(root, "docs/screenshots/brain-redesign"));
const fx = (f) => readFileSync(join(root, "apps/web/test/fixtures", f), "utf8");
const API = { "/v1/brain": fx("brain.json"), "/v1/brain/forge": fx("forge.json"), "/v1/autopilot": fx("autopilot.json"),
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
  const open = async (ctxOpts) => {
    const context = await browser.newContext({ ...ctxOpts, deviceScaleFactor: 2 });
    await context.addInitScript(() => sessionStorage.setItem("agentsmith.hub.token", "fixture"));
    const page = await context.newPage(); const errors = [];
    page.on("pageerror", (e) => errors.push(String(e))); page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    await page.goto(`${base}#/brain`); await page.waitForSelector(".bnh-chip"); await page.waitForTimeout(1800);
    return { context, page, errors };
  };
  const report = [];
  { // desktop: the hero, then the whole page
    const { context, page, errors } = await open({ viewport: { width: 1440, height: 900 } });
    await page.screenshot({ path: join(outDir, "desktop-hero.png") });
    await page.hover(".bnh-chip[data-region='reproduction']"); await page.click(".bnh-chip[data-region='reproduction']"); await page.mouse.move(5, 5); await page.waitForTimeout(500);
    await page.screenshot({ path: join(outDir, "desktop-region-caption.png") });
    await page.click(".bnh-chip[data-region='reproduction']");
    await page.screenshot({ path: join(outDir, "desktop-full.png"), fullPage: true });
    await page.click(".bnh-replay"); await page.waitForTimeout(2400 * 9 + 900);
    await page.screenshot({ path: join(outDir, "desktop-replay.png") });
    report.push(["desktop", errors, await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)]);
    await context.close();
  }
  { // phone: iPhone 13
    const { context, page, errors } = await open({ ...devices["iPhone 13"] });
    await page.screenshot({ path: join(outDir, "phone-hero.png") });
    await page.screenshot({ path: join(outDir, "phone-full.png"), fullPage: true });
    await page.evaluate(() => document.querySelectorAll(".bn-records").forEach((d) => { d.open = true; }));
    await page.locator("#bn-found").screenshot({ path: join(outDir, "phone-found-records-open.png") });
    await page.evaluate(() => document.querySelectorAll(".bn-records").forEach((d) => { d.open = false; }));
    await page.evaluate(() => scrollTo(0, 0)); await page.click(".bnh-replay"); await page.waitForTimeout(2400 * 10 + 1000);
    await page.screenshot({ path: join(outDir, "phone-replay.png") });
    report.push(["phone", errors, await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)]);
    await context.close();
  }
  { // reduced motion: the still picture
    const { context, page, errors } = await open({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
    await page.screenshot({ path: join(outDir, "desktop-reduced-motion.png") });
    report.push(["reduced", errors, await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)]);
    await context.close();
  }
  await browser.close(); server.close();
  for (const [name, errors, overflow] of report) console.log(`${name}: horizontal overflow ${overflow}px; errors: ${errors.length ? errors.join(" | ") : "none"}`);
  console.log(`wrote screenshots to ${outDir}`);
})().catch((e) => { console.error(e); server.close(); process.exit(1); });
