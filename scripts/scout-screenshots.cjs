// Screenshots of the Scout panel (Bounties → Scout, and the strip on By priority) from SYNTHETIC fixtures. No API, no database:
// the built client (tsc -p apps/web/tsconfig.json && node scripts/copy-web.mjs) is served from dist/web and /v1/* is answered here.
// Needs Playwright.   node scripts/scout-screenshots.cjs [outDir]      default docs/screenshots/scout
const { createServer } = require("node:http");
const { readFileSync, mkdirSync, existsSync } = require("node:fs");
const { join, resolve, extname } = require("node:path");
const { chromium, devices } = require("playwright");

const root = resolve(__dirname, "..");
const outDir = resolve(process.argv[2] ?? join(root, "docs/screenshots/scout"));
const cov = (covered, reason) => ({ covered, engines: covered ? ["slither", "solidity-structural-specialists"] : [], reason });
const sug = (i, o) => ({ id: `0b6c3c0e-8d7e-4c55-9d38-5f0f8f1f3a1${i}`, url: `https://contests.example/${i}`, source_url: `https://x.com/scout/status/${i}`, code_url: `https://github.com/example/c${i}`,
  deadline: "2026-12-31", created_at: "2026-12-04T07:01:00Z", status: "suggested", decided_at: null, decision_note: null, program_id: null, next: "none", ...o });
const items = [
  sug(1, { title: "SYNTHETIC Lending protocol audit contest", platform: "Example Arena", max_reward_text: "$120,000 pool", scope_summary: "SYNTHETIC: Pool.sol, Oracle.sol, about 1,800 lines.", kind: "contract", needed_capability: "solidity-oracle-manipulation", coverage: cov(true, "covered by claude-path, foundry-forge") }),
  sug(2, { title: "SYNTHETIC Solana perps bug bounty", platform: "Example", max_reward_text: "up to $250,000", scope_summary: "SYNTHETIC: Anchor programs for perpetuals.", kind: "contract", needed_capability: "rust-anchor", coverage: cov(false, "capability gap: no engine works on rust targets (every engine in the inventory is Solidity/EVM)") }),
  sug(3, { title: "SYNTHETIC Exchange API bounty", platform: "Own site", max_reward_text: "up to $50,000", scope_summary: "SYNTHETIC: public REST API auth.", kind: "web", needed_capability: "web-api-auth", code_url: null, coverage: cov(false, "capability gap: no engine works on web targets (every engine in the inventory is Solidity/EVM)") }),
  sug(4, { title: "SYNTHETIC Vault bug bounty", platform: "Example", max_reward_text: "up to $40,000", scope_summary: "", kind: "contract", needed_capability: "solidity-reentrancy", status: "approved", decided_at: "2026-12-04T08:00:00Z", program_id: "0b6c3c0e-8d7e-4c55-9d38-5f0f8f1f3a99", next: "in the intake", coverage: cov(true, "covered by slither") }),
  sug(5, { title: "SYNTHETIC NFT mint giveaway", platform: "X", max_reward_text: "", scope_summary: "", kind: "other", needed_capability: "other-general", status: "rejected", decided_at: "2026-12-04T08:01:00Z", decision_note: "Not a security bounty.", coverage: cov(false, "capability gap") }),
];
const scout = { runs: [{ id: "r1", started_at: "2026-12-04T07:00:00Z", finished_at: "2026-12-04T07:02:00Z", status: "succeeded", error: null, posts_seen: 84, candidates: 6, kept: 3,
  dropped: [{ url: "https://x.com/a/status/11", reason: "giveaway, not a bounty" }, { url: "https://x.com/a/status/12", reason: "contest already ended" }, { url: "https://x.com/a/status/13", reason: "duplicate of an earlier post" }], next_run_at: "2026-12-05T07:00:00Z", recorded_at: "2026-12-04T07:02:01Z" }],
  items, gaps: [{ capability: "rust-anchor", reason: "", count: 1, reward_usd_max: 250000, reward_usd_total: 250000, reward_unknown: 0, proposal_due: true, due_reason: "" },
    { capability: "web-api-auth", reason: "", count: 1, reward_usd_max: 50000, reward_usd_total: 50000, reward_unknown: 0, proposal_due: true, due_reason: "" }], rules: { per_day: 50, gap_count: 3, gap_reward_usd: 50000 } };
const API = { "/v1/bounties/scout": JSON.stringify(scout), "/v1/bounties/board": JSON.stringify({ total: 0, items: [] }) };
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
  for (const [name, opts] of [["phone", { ...devices["iPhone 13"] }], ["desktop", { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }]]) for (const tab of ["scout", "priority"]) {
    const context = await browser.newContext(opts);
    await context.addInitScript(() => sessionStorage.setItem("agentsmith.hub.token", "fixture"));
    const page = await context.newPage(); const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(`${base}#/bounties/${tab}`); await page.waitForSelector(".sg-card"); await page.waitForTimeout(500);
    if (tab === "scout" && name === "phone") { await page.click('.sg-card[data-status="suggested"] >> text=Reject…'); await page.fill(".sg-reason >> nth=0", "Not a security bounty"); }
    await page.screenshot({ path: join(outDir, `${name}-${tab}.jpg`), fullPage: true, type: "jpeg", quality: 70 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    console.log(`${name} ${tab}: horizontal overflow ${overflow}px; page errors: ${errors.length ? errors.join(" | ") : "none"}`);
    await context.close();
  }
  await browser.close(); server.close();
  console.log(`wrote screenshots to ${outDir}`);
})().catch((e) => { console.error(e); server.close(); process.exit(1); });
