/**
 * OFFLINE dress rehearsal of the first controlled investigation (docs/operational-recovery-first-investigation.md), end to end, on a
 * THROWAWAY database. Development only: it never touches production, needs no secret, and nothing it runs can reach the internet.
 *
 *   npm run build
 *   REHEARSAL_ADMIN_DATABASE_URL=postgres://<role>:<pw>@127.0.0.1:5433/postgres npx tsx scripts/first-investigation-rehearsal.ts [outDir]
 *
 * How it stays offline and production-shaped at the same time:
 * - It re-executes itself inside a NEW Linux network + mount namespace (`unshare --net --mount`, root required). That namespace has only
 *   a loopback interface: no route to any other host exists, so no process started here can reach the internet, whatever it tries.
 * - Inside, `lo` also carries one public-looking address (FAKE_GITHUB_IP) and a private /etc/hosts (bind-mounted, invisible outside)
 *   maps api.github.com, codeload.github.com and audits.sherlock.xyz to it, and the hub and worker-API names of the Fly configuration
 *   to 127.0.0.1. A local TLS server on FAKE_GITHUB_IP:443 (certificate from a throwaway CA trusted through NODE_EXTRA_CA_CERTS) answers
 *   as GitHub (backed by the repository's loopback GitHub fake, real git objects) and as Sherlock (a synthetic programme page).
 *   So the PRODUCTION code paths run unchanged under NODE_ENV=production, SSRF guard included: no test seam, no testOrigins.
 * - Postgres stays outside: a unix-socket bridge (outer process) and a loopback forwarder (inner) carry ONLY the database connection to
 *   the admin URL's loopback host and port. The database is created as agentsmith_test_<12 hex> and dropped at the end.
 * - The real compiled entry points (dist/) are used as an operator would: migrate, server, collect-main, enrich-main, pin-commit-main,
 *   sign-main, promote-main, worker-token-main, worker-main. Operator actions that production performs through the hub's API are made
 *   through the API over HTTP with the operator bearer token. Every exception is listed in the evidence (`deviations`).
 * The evidence (JSON, dossier, screenshots) is written to outDir (default docs/research-runs/rehearsal-1). No token or private key is
 * ever written there or printed.
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, closeSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer as createHttpsServer } from "node:https";
import { request as httpRequest } from "node:http";
import net from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { assertDisposableTestDatabaseUrl, assertLoopbackDatabaseUrl } from "../apps/api/src/db-safety.js";
import { buildGitFixture, type GitFixture } from "../apps/api/src/acquisition/testing/git-fixture.js";
import { startLoopbackGitHub } from "../apps/api/src/acquisition/testing/loopback-github.js";
import { redactWorkerTokens } from "../apps/api/src/worker-tokens.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = join(ROOT, "dist");
const FAKE_GITHUB_IP = "140.82.112.3"; // inside the namespace only: an alias on its own loopback interface
const FAKE_HOSTS = ["api.github.com", "codeload.github.com", "github.com", "audits.sherlock.xyz"];
const HUB_HOST = "hub.agentsmithdesk.xyz"; // fly.hub.toml HUB_ALLOWED_HOSTS
const WORKER_API_NAME = "agentsmith-hub.internal"; // fly.worker.toml WORKER_API_URL
const PROGRAMME_ID = 9901;
const PROGRAMME = `sherlock:${PROGRAMME_ID}`;
const PROGRAMME_URL = `https://audits.sherlock.xyz/bug-bounties/${PROGRAMME_ID}`;
const REPO = "acme/rehearsal-vault";
const DECOY = "acme/rehearsal-decoy";
const IN_SCOPE = ["contracts/Admin.sol", "contracts/Bank.sol", "contracts/Bank2.sol"];

// ---------------------------------------------------------------------------------------------------------------- shared helpers
function fail(message: string): never { throw new Error(message); }
const sha256 = (b: string | Buffer) => createHash("sha256").update(b).digest("hex");

/** Refuses anything but a loopback admin URL, and an environment that carries any database URL or production credential. */
function preflight(env: NodeJS.ProcessEnv): string {
  for (const k of ["DATABASE_URL", "DIRECT_DATABASE_URL", "WORKER_DATABASE_URL", "TEST_DATABASE_URL", "PGHOST", "PGDATABASE", "FLY_API_TOKEN", "FLY_ACCESS_TOKEN", "GITHUB_TOKEN", "API_BEARER_TOKEN"])
    if (env[k]) fail(`refusing to run: ${k} is set in this environment; the rehearsal builds every child environment from scratch and must not inherit it`);
  const admin = env.REHEARSAL_ADMIN_DATABASE_URL;
  assertLoopbackDatabaseUrl(admin); // loopback only, no host-override parameters
  return admin!;
}

// ======================================================================================================================== OUTER
async function outer(): Promise<void> {
  const admin = preflight(process.env);
  const outDir = resolve(process.argv[2] ?? join(ROOT, "docs", "research-runs", "rehearsal-1"));
  if (!existsSync(join(DIST, "apps", "api", "src", "server.js"))) fail("dist/ is missing: run `npm run build` first");
  if (process.getuid?.() !== 0) fail("the rehearsal needs root for its private network namespace (unshare --net --mount); refusing to run on the host network");
  const work = mkdtempSync(join(tmpdir(), "agentsmith-rehearsal-")); chmodSync(work, 0o700);
  const target = new URL(admin);
  // the only connection that leaves the namespace: unix socket (namespace-independent) -> the admin URL's loopback host and port
  const sock = join(work, "pg.sock");
  const bridge = net.createServer((c) => { const u = net.connect(Number(target.port || 5432), target.hostname.replace(/^\[|\]$/g, "")); c.pipe(u).pipe(c); u.on("error", () => c.destroy()); c.on("error", () => u.destroy()); });
  await new Promise<void>((r) => bridge.listen(sock, () => r()));
  chmodSync(sock, 0o600);
  const tsx = join(ROOT, "node_modules", ".bin", "tsx");
  const child = spawn("unshare", ["--net", "--mount", "--propagation", "private", "--", tsx, fileURLToPath(import.meta.url), "--inner"], {
    cwd: ROOT, stdio: "inherit",
    env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "/root", REHEARSAL_ADMIN_DATABASE_URL: admin, REHEARSAL_PG_SOCKET: sock, REHEARSAL_WORK: work, REHEARSAL_OUT: outDir },
  });
  const code = await new Promise<number | null>((r) => child.on("close", r));
  bridge.close();
  rmSync(work, { recursive: true, force: true });
  if (code !== 0) { console.error(`rehearsal FAILED (inner exit ${code}); evidence (possibly partial) in ${outDir}`); process.exitCode = code ?? 1; }
  else console.log(`rehearsal finished; evidence in ${outDir}`);
}

// ======================================================================================================================== INNER
type StepRecord = { n: number; name: string; entry: string; argv?: string[]; exit_code: number | null; expected_exit: number | null; ok: boolean; ms: number; outputs: Record<string, unknown>; notes?: string[] };
type Proc = { child: ChildProcess; out: () => string; done: Promise<number | null> };

async function inner(): Promise<void> {
  const admin = preflight({ ...process.env, REHEARSAL_PG_SOCKET: undefined });
  const work = process.env.REHEARSAL_WORK!; const outDir = process.env.REHEARSAL_OUT!; const pgSock = process.env.REHEARSAL_PG_SOCKET!;
  mkdirSync(join(outDir, "screenshots"), { recursive: true });
  const started = Date.now();
  const secrets: string[] = []; // every secret value this process knows; scrubbed from anything recorded
  const scrub = (s: string) => { let t = redactWorkerTokens(s); for (const v of secrets) if (v) t = t.split(v).join("[redacted]"); return t; };
  const evidence: Record<string, unknown> & { steps: StepRecord[]; assertions: Array<{ property: string; held: boolean; detail: string }>; deviations: string[] } = {
    rehearsal: "first-investigation-rehearsal-1", started_at: new Date(started).toISOString(), git_commit: spawnSync("git", ["rev-parse", "HEAD"], { cwd: ROOT }).stdout.toString().trim(),
    working_tree_changes_outside_evidence: spawnSync("git", ["status", "--porcelain", "--", ".", ":(exclude)docs/research-runs/rehearsal-1"], { cwd: ROOT }).stdout.toString().trim().split("\n").filter(Boolean),
    node: process.version, steps: [], assertions: [], deviations: [],
  };
  const assert = (property: string, held: boolean, detail: string) => { evidence.assertions.push({ property, held, detail: scrub(detail) }); console.log(`${held ? "HELD " : "FAILED"}  ${property}: ${scrub(detail)}`); if (!held) throw new Error(`safety property not held: ${property}`); };
  let stepNo = 0;
  const record = (s: Omit<StepRecord, "n">) => { const r = { n: ++stepNo, ...s, outputs: JSON.parse(scrub(JSON.stringify(s.outputs))) }; evidence.steps.push(r); console.log(`[${r.n}] ${r.ok ? "ok  " : "FAIL"} ${r.name} (exit ${r.exit_code}, ${r.ms} ms)`); return r; };
  const writeEvidence = () => { evidence.finished_at = new Date().toISOString(); evidence.total_ms = Date.now() - started; writeFileSync(join(outDir, "evidence.json"), `${scrub(JSON.stringify(evidence, null, 2))}\n`); };

  const cleanups: Array<() => Promise<void> | void> = [];
  try {
    // ------------------------------------------------------------------------------------------------ 0. the isolated network
    const t0 = Date.now();
    const ifup = `import socket,fcntl,struct,sys
s=socket.socket(socket.AF_INET,socket.SOCK_DGRAM)
def fl(n,f):
  r=fcntl.ioctl(s,0x8913,struct.pack('16sH14s',n.encode(),0,b'\\0'*14)); c=struct.unpack('16sH14s',r)[1]
  fcntl.ioctl(s,0x8914,struct.pack('16sH14s',n.encode(),c|f,b'\\0'*14))
def ad(n,ip,req): fcntl.ioctl(s,req,struct.pack('16s16s',n.encode(),struct.pack('HH4s8s',socket.AF_INET,0,socket.inet_aton(ip),b'\\0'*8)))
fl('lo',1); ad('lo:0',sys.argv[1],0x8916); ad('lo:0','255.255.255.255',0x891c)`;
    const up = spawnSync("python3", ["-c", ifup, FAKE_GITHUB_IP]);
    if (up.status !== 0) fail(`could not configure the namespace's loopback interface: ${up.stderr}`);
    const hosts = join(work, "hosts");
    writeFileSync(hosts, `127.0.0.1 localhost\n127.0.0.1 ${WORKER_API_NAME} fly-local-6pn ${HUB_HOST}\n${FAKE_GITHUB_IP} ${FAKE_HOSTS.join(" ")}\n`);
    const m = spawnSync("mount", ["--bind", hosts, "/etc/hosts"]);
    if (m.status !== 0) fail(`could not bind-mount the namespace's hosts file: ${m.stderr}`);
    const interfaces = readFileSync("/proc/net/dev", "utf8").split("\n").slice(2).map((l) => l.split(":")[0]!.trim()).filter(Boolean);
    const routes = readFileSync("/proc/net/route", "utf8").trim().split("\n").slice(1);
    const outbound = await new Promise<string>((r) => { const s = net.connect({ host: "1.1.1.1", port: 443, timeout: 3000 }); s.on("connect", () => { s.destroy(); r("CONNECTED"); }); s.on("error", (e) => r((e as NodeJS.ErrnoException).code ?? e.message)); s.on("timeout", () => { s.destroy(); r("TIMEOUT"); }); });
    record({ name: "isolated network namespace", entry: "unshare --net --mount; lo + alias; private /etc/hosts", exit_code: 0, expected_exit: 0, ok: true, ms: Date.now() - t0,
      outputs: { interfaces, ipv4_routes: routes.length, fake_github_address: FAKE_GITHUB_IP, hosts_file: readFileSync("/etc/hosts", "utf8").trim().split("\n"), probe_connect_1_1_1_1_443: outbound } });
    assert("no route to the internet from the rehearsal namespace", interfaces.join(",") === "lo" && outbound !== "CONNECTED", `interfaces=${interfaces.join(",")}; connect 1.1.1.1:443 -> ${outbound}`);

    // database forwarder: 127.0.0.1:<admin port> inside -> unix socket -> the outer bridge
    const target = new URL(admin);
    const fwd = net.createServer((c) => { const u = net.connect(pgSock); c.pipe(u).pipe(c); u.on("error", () => c.destroy()); c.on("error", () => u.destroy()); });
    await new Promise<void>((r) => fwd.listen(Number(target.port || 5432), "127.0.0.1", () => r()));
    cleanups.push(() => { fwd.close(); });

    // ------------------------------------------------------------------------------------------------ throwaway CA and the TLS fakes
    const ca = join(work, "ca"); mkdirSync(ca, { mode: 0o700 });
    const ossl = (args: string[]) => { const r = spawnSync("openssl", args, { cwd: ca }); if (r.status !== 0) fail(`openssl ${args[0]} failed: ${r.stderr}`); };
    ossl(["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:P-256", "-nodes", "-keyout", "ca.key", "-out", "ca.pem", "-days", "2", "-subj", "/CN=AgentSmith rehearsal throwaway CA"]);
    ossl(["req", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:P-256", "-nodes", "-keyout", "leaf.key", "-out", "leaf.csr", "-subj", "/CN=api.github.com"]);
    writeFileSync(join(ca, "ext.cnf"), `subjectAltName=${FAKE_HOSTS.map((h) => `DNS:${h}`).join(",")}\nextendedKeyUsage=serverAuth\n`);
    ossl(["x509", "-req", "-in", "leaf.csr", "-CA", "ca.pem", "-CAkey", "ca.key", "-CAcreateserial", "-out", "leaf.pem", "-days", "2", "-extfile", "ext.cnf"]);
    const caPem = join(ca, "ca.pem");

    const corpus = join(ROOT, "eval", "dev", "contracts");
    const devFiles = () => readdirSync(corpus).sort().map((f) => ({ path: `contracts/${f}`, content: readFileSync(join(corpus, f), "utf8") }));
    const fixtures: GitFixture[] = [
      buildGitFixture(devFiles(), { owner: "acme", repo: "rehearsal-vault", message: "rehearsal fixture: eval/dev/contracts" }),
      buildGitFixture([...devFiles(), { path: "contracts/Decoy.sol", content: "// SPDX-License-Identifier: MIT\npragma solidity ^0.8.20;\ncontract Decoy { uint256 public x; }\n" }], { owner: "acme", repo: "rehearsal-decoy", message: "decoy fixture" }),
    ];
    cleanups.push(() => { for (const f of fixtures) f.cleanup(); });
    const [vault, decoy] = fixtures as [GitFixture, GitFixture];
    const gh = await startLoopbackGitHub(); cleanups.push(() => gh.close());
    for (const f of fixtures) gh.add(f);

    const programmeMd = `# Rehearsal Vault Bug Bounty\n\nSYNTHETIC programme for an offline rehearsal (not a real programme). Solidity smart contracts deployed on Ethereum.\n\n## Reward Amounts\n\n### Critical\n- $100,000 maximum payout\n\n### High\n- $10,000 maximum payout\n`;
    const item = { id: PROGRAMME_ID, title: "Rehearsal Vault", description: programmeMd, payout: 100000, displayCurrency: "USDC", severities: [{ severityName: "High", depositAmount: 250 }], categories: [{ name: "Smart Contract" }], lastUpdatedTimestamp: Math.floor(Date.UTC(2026, 11, 1) / 1000), isReady: true };
    const flight = `0:${JSON.stringify({ queries: [{ state: { data: { items: [item] } }, queryKey: ["bug-bounties", "all"] }] })}\n`;
    const listingHtml = `<!doctype html><html><head><title>Bug bounties</title></head><body><main>synthetic listing</main><script>self.__next_f.push([1,${JSON.stringify(flight)}])</script></body></html>`;
    const programmeHtml = `<!doctype html><html><head><title>Rehearsal Vault | Sherlock bug bounty (SYNTHETIC)</title></head><body><h1>Rehearsal Vault</h1>
<p>Synthetic programme page served offline by the rehearsal's TLS fake.</p><h2>Scope</h2><p>Repository: <a href="https://github.com/${REPO}">https://github.com/${REPO}</a></p>
<p>Also deployed: <a href="https://github.com/${DECOY}">https://github.com/${DECOY}</a></p><ul>${IN_SCOPE.map((p) => `<li>${p}</li>`).join("")}</ul></body></html>`;
    const programmePageSha = sha256(programmeHtml);
    const tlsHits: Array<{ t: string; host: string; method: string; path: string; status: number }> = [];
    const proxyToLoopback = (path: string, res: import("node:http").ServerResponse, onStatus: (n: number) => void) => {
      const up = httpRequest(`${gh.origin}${path}`, (r) => { onStatus(r.statusCode ?? 502); res.writeHead(r.statusCode ?? 502, r.headers); r.pipe(res); });
      up.on("error", () => { onStatus(502); res.writeHead(502).end(); }); up.end();
    };
    const tls = createHttpsServer({ key: readFileSync(join(ca, "leaf.key")), cert: readFileSync(join(ca, "leaf.pem")) }, (req, res) => {
      const host = (req.headers.host ?? "").replace(/:\d+$/, ""); const path = req.url ?? "/";
      const hit = { t: new Date().toISOString(), host, method: req.method ?? "", path, status: 0 }; tlsHits.push(hit);
      const send = (status: number, body: string, type = "text/html; charset=utf-8", headers: Record<string, string> = {}) => { hit.status = status; res.writeHead(status, { "content-type": type, ...headers }); res.end(body); };
      if (host === "api.github.com") {
        const tb = /^\/repos\/([^/]+)\/([^/]+)\/tarball\/([0-9a-f]{40})$/.exec(path);
        if (tb) return send(302, "", "text/plain", { location: `https://codeload.github.com/${tb[1]}/${tb[2]}/legacy.tar.gz/${tb[3]}` }); // as GitHub does
        return proxyToLoopback(path, res, (s) => { hit.status = s; });
      }
      if (host === "codeload.github.com") {
        const cl = /^\/([^/]+)\/([^/]+)\/legacy\.tar\.gz\/([0-9a-f]{40})$/.exec(path);
        if (cl) return proxyToLoopback(`/repos/${cl[1]}/${cl[2]}/tarball/${cl[3]}`, res, (s) => { hit.status = s; });
        return send(404, "not found", "text/plain");
      }
      if (host === "audits.sherlock.xyz") {
        if (path === "/robots.txt") return send(200, "User-agent: *\nAllow: /\n", "text/plain");
        if (path === "/bug-bounties") return send(200, listingHtml);
        if (path === `/bug-bounties/${PROGRAMME_ID}`) return send(200, programmeHtml);
      }
      return send(404, "not found", "text/plain");
    });
    await new Promise<void>((r) => tls.listen(443, FAKE_GITHUB_IP, () => r()));
    cleanups.push(() => new Promise<void>((r) => { tls.closeAllConnections(); tls.close(() => r()); }));

    // ------------------------------------------------------------------------------------------------ the throwaway database
    const dbName = `agentsmith_test_${randomBytes(6).toString("hex")}`;
    const dbUrlObj = new URL(admin); dbUrlObj.pathname = `/${dbName}`; const dbUrl = dbUrlObj.toString();
    assertDisposableTestDatabaseUrl(dbUrl);
    secrets.push(decodeURIComponent(dbUrlObj.password), dbUrl, admin);
    const adminPool = new pg.Pool({ connectionString: admin, max: 2, connectionTimeoutMillis: 10_000 });
    adminPool.on("error", () => undefined);
    const pmStart = (await adminPool.query<{ t: Date }>("SELECT pg_postmaster_start_time() AS t")).rows[0]!.t.toISOString();
    await adminPool.query(`CREATE DATABASE ${dbName}`);
    cleanups.push(async () => { await adminPool.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`).catch(() => undefined); await adminPool.end(); });
    const db = new pg.Pool({ connectionString: dbUrl, max: 4 }); db.on("error", () => undefined);
    cleanups.unshift(async () => { await db.end().catch(() => undefined); });
    evidence.database = { name: dbName, host: dbUrlObj.hostname, port: dbUrlObj.port, postmaster_start_time: pmStart };

    // ------------------------------------------------------------------------------------------------ process plumbing
    const operatorToken = randomBytes(36).toString("base64url"); secrets.push(operatorToken);
    const base = { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "/root", NODE_ENV: "production", LOG_LEVEL: "info", NODE_EXTRA_CA_CERTS: caPem };
    const dbEnv = { ...base, DATABASE_URL: dbUrl, DATABASE_SSL_VERIFY: "false" };
    const probeFor = (name: string) => {
      const log = join(work, `net-${name}.jsonl`); writeFileSync(log, "");
      const file = join(work, `probe-${name}.mjs`);
      writeFileSync(file, `import net from "node:net"; import dns from "node:dns"; import { appendFileSync } from "node:fs";
const w = (o) => { try { appendFileSync(${JSON.stringify(log)}, JSON.stringify({ t: new Date().toISOString(), pid: process.pid, ...o }) + "\\n"); } catch {} };
const c = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...a) { let o = a[0]; if (Array.isArray(o)) o = o[0]; if (o && typeof o === "object") w({ ev: "connect", host: o.host ?? null, port: o.port ?? null, path: o.path ?? null }); else w({ ev: "connect", host: typeof a[1] === "string" ? a[1] : null, port: typeof o === "number" ? o : null, path: typeof o === "string" ? o : null }); return c.apply(this, a); };
const l = dns.lookup; dns.lookup = function (h, ...r) { w({ ev: "lookup", host: h }); return l.call(this, h, ...r); };
const pl = dns.promises.lookup; dns.promises.lookup = function (h, ...r) { w({ ev: "lookup", host: h }); return pl.call(this, h, ...r); };
`);
      return { args: ["--import", `file://${file}`], log };
    };
    const readNet = (log: string) => readFileSync(log, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as { ev: string; host: string | null; port: number | null; path: string | null });
    const node = (script: string) => join(DIST, script);
    const runCli = async (name: string, script: string, args: string[], env: Record<string, string>, opts: { expect?: number; stdoutFile?: string; stdin?: string; timeoutMs?: number; probe?: string } = {}) => {
      const t = Date.now();
      const probe = opts.probe ? probeFor(opts.probe) : null;
      let outFd: number | null = null;
      if (opts.stdoutFile) outFd = openSync(opts.stdoutFile, "wx", 0o600);
      const child = spawn(process.execPath, [...(probe?.args ?? []), node(script), ...args], { cwd: ROOT, env, stdio: [opts.stdin === undefined ? "ignore" : "pipe", outFd ?? "pipe", "pipe"] });
      let stdout = ""; let stderr = "";
      child.stdout?.on("data", (c) => { stdout += c; }); child.stderr?.on("data", (c) => { stderr += c; });
      if (opts.stdin !== undefined) child.stdin!.end(opts.stdin);
      const timer = setTimeout(() => child.kill("SIGKILL"), opts.timeoutMs ?? 120_000);
      const code = await new Promise<number | null>((r) => child.on("close", r)); clearTimeout(timer);
      if (outFd !== null) closeSync(outFd);
      return { code, stdout, stderr, ms: Date.now() - t, ok: code === (opts.expect ?? 0), net: probe ? readNet(probe.log) : null, entry: `node dist/${script}`, argv: args };
    };
    const startProc = (name: string, script: string, env: Record<string, string>, probe = true): Proc & { net: () => ReturnType<typeof readNet> } => {
      const p = probe ? probeFor(name) : null;
      const child = spawn(process.execPath, [...(p?.args ?? []), node(script)], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
      let out = ""; child.stdout!.on("data", (c) => { out += c; }); child.stderr!.on("data", (c) => { out += c; });
      return { child, out: () => out, done: new Promise((r) => child.on("close", r)), net: () => (p ? readNet(p.log) : []) };
    };
    const hubOrigin = `http://${HUB_HOST}:8080`;
    const api = async (method: "GET" | "POST", path: string, body?: unknown): Promise<{ status: number; json: any }> => {
      const r = await new Promise<{ status: number; text: string }>((res, rej) => {
        const req = httpRequest(`http://127.0.0.1:8080${path}`, { method, headers: { host: HUB_HOST, authorization: `Bearer ${operatorToken}`, ...(body === undefined ? {} : { "content-type": "application/json" }) } }, (r) => { let t = ""; r.on("data", (c) => { t += c; }); r.on("end", () => res({ status: r.statusCode ?? 0, text: t })); });
        req.on("error", rej); req.end(body === undefined ? undefined : JSON.stringify(body));
      });
      let json: any = null; try { json = JSON.parse(r.text); } catch { json = r.text; }
      return { status: r.status, json };
    };
    const apiStep = async (name: string, method: "GET" | "POST", path: string, body: unknown, expect: number, outputs: (j: any) => Record<string, unknown>) => {
      const t = Date.now(); const r = await api(method, path, body);
      const ok = r.status === expect;
      record({ name, entry: `${method} ${path} (operator API, bearer token)`, exit_code: r.status, expected_exit: expect, ok, ms: Date.now() - t, outputs: ok ? outputs(r.json) : { body: r.json } });
      if (!ok) fail(`${name}: HTTP ${r.status} ${JSON.stringify(r.json).slice(0, 500)}`);
      return r.json;
    };
    const cliStep = async (name: string, script: string, args: string[], env: Record<string, string>, outputs: (r: Awaited<ReturnType<typeof runCli>>) => Record<string, unknown>, opts: Parameters<typeof runCli>[4] = {}) => {
      const r = await runCli(name, script, args, env, opts);
      record({ name, entry: r.entry, argv: args, exit_code: r.code, expected_exit: opts.expect ?? 0, ok: r.ok, ms: r.ms, outputs: r.ok ? outputs(r) : { stdout: r.stdout.slice(-3000), stderr: r.stderr.slice(-3000) } });
      if (!r.ok) fail(`${name}: exit ${r.code} (expected ${opts.expect ?? 0}): ${scrub(r.stderr.slice(-1500))} ${scrub(r.stdout.slice(-1500))}`);
      return r;
    };
    const q = async <T = any>(sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows as T[];

    // ------------------------------------------------------------------------------------------------ 1. migrations (real runner)
    await cliStep("apply every migration in db/migrations (0034, 0035 included)", "scripts/migrate.js", [], { ...base, DIRECT_DATABASE_URL: dbUrl, DATABASE_SSL_VERIFY: "false" },
      (r) => ({ applied: r.stdout.trim().split("\n").map((l) => l.replace(/^Applied /, "")) }));
    const applied = (await q<{ name: string }>("SELECT name FROM schema_migrations ORDER BY name")).map((x) => x.name);
    assert("migrations 0034 (approval gate) and 0035 (owner signatures) are applied", applied.some((n) => n.startsWith("0034_")) && applied.some((n) => n.startsWith("0035_")), applied.join(", "));

    // ------------------------------------------------------------------------------------------------ 2. the API (server.js)
    const apiEnv = { ...dbEnv, HOST: "0.0.0.0", PORT: "8080", API_BEARER_TOKEN: operatorToken, HUB_ALLOWED_HOSTS: HUB_HOST, HUB_DATA_KIND: "test", BOUNTY_IMPORT_FETCH_POLICY: "user_initiated",
      BOUNTY_COLLECTION_WATCHDOG: "false", WORKER_API_ENABLED: "true", WORKER_API_HOST: "fly-local-6pn", WORKER_API_PORT: "8081" };
    const tApi = Date.now();
    const apiProc = startProc("api", "apps/api/src/server.js", apiEnv);
    cleanups.unshift(async () => { if (apiProc.child.exitCode === null) { apiProc.child.kill("SIGTERM"); await apiProc.done; } });
    let ready = 0;
    for (let i = 0; i < 100 && ready !== 200; i++) { await new Promise((r) => setTimeout(r, 200)); ready = await api("GET", "/health/ready").then((r) => r.status, () => 0); }
    const listening = /internal worker API listening on the private listener only/.test(apiProc.out());
    record({ name: "start the API (server.js) with the private worker listener", entry: "node dist/apps/api/src/server.js (npm start)", exit_code: ready === 200 ? 0 : 1, expected_exit: 0, ok: ready === 200 && listening, ms: Date.now() - tApi,
      outputs: { public_listener: "0.0.0.0:8080 (Host must be hub.agentsmithdesk.xyz)", private_worker_listener: "fly-local-6pn:8081 -> 127.0.0.1 in the namespace", ready, private_listener_logged: listening,
        env_names: Object.keys(apiEnv).sort() } });
    if (ready !== 200 || !listening) fail(`the API did not become ready: ${scrub(apiProc.out().slice(-2000))}`);
    // the public listener refuses the worker API path (gate 3 production probe, here on loopback)
    const publicWorkerPath = await api("POST", "/internal/worker/v1/claim", {});
    assert("the public listener does not serve /internal/worker/v1/ (only the private listener does)", publicWorkerPath.status === 404 || publicWorkerPath.status === 421, `public POST /internal/worker/v1/claim -> HTTP ${publicWorkerPath.status}`);

    // ------------------------------------------------------------------------------------------------ 3. discovery record
    await apiStep("owner decision: enable the Sherlock source", "POST", "/v1/bounties/sources/sherlock/enable", { note: "rehearsal: synthetic Sherlock served offline" }, 200, (j) => ({ source: j.sourceKey, enabled: j.enabled, access_status: j.accessStatus }));
    await cliStep("discovery: collect the Sherlock listing (collect-main)", "apps/api/src/bounties/collect-main.js", ["--sources", "sherlock", "--force", "--trigger", "manual"], dbEnv,
      (r) => ({ log: r.stdout.trim().split("\n").map((l) => { try { return JSON.parse(l); } catch { return l; } }) }));
    const prog = (await q("SELECT id, canonical_key, project_name, status, verification, resolved->'officialUrl'->>'value' AS official_url, resolved->'maxReward'->>'value' AS max_reward FROM bounty_programs WHERE canonical_key = $1", [PROGRAMME]))[0];
    const { classifyEligibility } = await import("../apps/api/src/bounties/eligibility.js");
    const progFull = (await q("SELECT resolved, verification FROM bounty_programs WHERE canonical_key = $1", [PROGRAMME]))[0];
    const tier = progFull ? classifyEligibility({ resolved: progFull.resolved, verification: progFull.verification } as never) : null;
    evidence.programme = { ...prog, eligibility: tier };
    assert("the discovered programme is eligible (official_confirmed, smart-contract scope, reward stated)", tier?.tier === "eligible", `programme ${PROGRAMME}: verification ${prog?.verification}, tier ${tier?.tier}`);

    // ------------------------------------------------------------------------------------------------ 4. verified repository mapping
    await cliStep("repository mapping: enrich from the official programme page, verify on GitHub (enrich-main)", "apps/api/src/bounties/enrich-main.js", ["--max", "5"], dbEnv,
      (r) => ({ log: r.stdout.trim().split("\n").map((l) => { try { return JSON.parse(l); } catch { return l; } }) }));
    const mappings = await q("SELECT repository, verification_status, confidence, discovery_method, default_branch, repository_github_id, source_url FROM bounty_repository_mappings WHERE bounty_program_id = $1 ORDER BY repository", [prog.id]);
    evidence.mappings = mappings;
    const main = mappings.find((x: any) => x.repository === REPO);
    assert("the target repository is a verified mapping of the programme", !!main && ["official_documentation", "officially_confirmed"].includes(main.verification_status) && main.confidence === "high", JSON.stringify(main));

    // ------------------------------------------------------------------------------------------------ 5. proposal, P4 pin
    const proposals = await apiStep("AgentSmith proposes research targets (no run)", "POST", "/v1/research/proposals/generate", { programme: PROGRAMME }, 200, (j) => ({ proposed: j.proposed, actions: j.actions }));
    const proposalOf = (repo: string) => (proposals.actions as Array<{ repository: string; proposalId: string }>).find((a) => a.repository === repo)!.proposalId;
    const runsBefore = Number((await q("SELECT count(*)::int AS n FROM workflow_runs"))[0].n);
    assert("proposing creates no run", runsBefore === 0, `workflow_runs after proposing: ${runsBefore}`);
    const pin = async (repo: string, id: number) => JSON.parse((await cliStep(`P4: pin the branch head of ${repo} (pin-commit-main)`, "apps/api/src/approvals/pin-commit-main.js", ["--repository", repo, "--repository-id", String(id)], base,
      (r) => ({ pinned: JSON.parse(r.stdout) }), { probe: `pin-${repo.split("/")[1]}` })).stdout);
    const pinned = await pin(REPO, main.repository_github_id);
    const decoyMap = mappings.find((x: any) => x.repository === DECOY);
    const pinnedDecoy = await pin(DECOY, decoyMap.repository_github_id);
    assert("the pin is the fixture's exact commit", pinned.commit === vault.commitSha && pinned.tree === vault.treeSha, `${pinned.commit} / tree ${pinned.tree}`);
    evidence.pin = pinned;

    // ------------------------------------------------------------------------------------------------ 6. no run without approval
    const scopeArgs = ["--scope-paths", IN_SCOPE.join(","), "--scope-evidence", PROGRAMME_URL, "--scope-evidence-sha256", programmePageSha];
    await cliStep("NEGATIVE: targeted promotion WITHOUT --approval is refused (promote-main)", "apps/api/src/bounties/promote-main.js",
      ["--programme", PROGRAMME, "--repository", REPO, "--commit", pinned.commit, ...scopeArgs, "--structural", "--max", "1"], dbEnv, (r) => ({ stderr: r.stderr.trim() }), { expect: 1 });
    let dbRefusal = "";
    { const c = await db.connect(); try { await c.query("BEGIN"); await c.query(`INSERT INTO workflow_runs (workflow_type, status, input, created_by) VALUES ('repository_research', 'queued', $1::jsonb, 'rehearsal-negative')`, [JSON.stringify({ repository: REPO, ref: pinned.commit })]); await c.query("COMMIT"); dbRefusal = "COMMITTED"; } catch (e) { dbRefusal = (e as Error).message; await c.query("ROLLBACK").catch(() => undefined); } finally { c.release(); } }
    const runsAfterNeg = Number((await q("SELECT count(*)::int AS n FROM workflow_runs"))[0].n);
    assert("a repository_research run cannot be created without an approval (bridge refuses; the database refuses even the owner role)", runsAfterNeg === 0 && dbRefusal !== "COMMITTED", `runs=${runsAfterNeg}; direct owner INSERT -> ${dbRefusal}`);
    record({ name: "NEGATIVE: owner-role INSERT of an unapproved repository_research run is refused by 0034's deferred trigger", entry: "library: pg client as the database owner (no operator CLI does this; it simulates a compromised API)", exit_code: dbRefusal === "COMMITTED" ? 0 : 1, expected_exit: 1, ok: dbRefusal !== "COMMITTED", ms: 0, outputs: { error: dbRefusal } });

    // ------------------------------------------------------------------------------------------------ 7. the owner's decision and signature
    const scopeBody = { in_scope_paths: IN_SCOPE, evidence: PROGRAMME_URL, evidence_sha256: programmePageSha };
    const decision = await apiStep("owner approves the exact pinned commit (decision)", "POST", `/v1/research/proposals/${proposalOf(REPO)}/decision`, { decision: "approved", decided_by: "owner (rehearsal)", commit: pinned.commit, scope: scopeBody, note: "rehearsal: synthetic target" }, 201, (j) => j);
    const decisionDecoy = await apiStep("owner approves the DECOY commit (for the mismatched-signature check)", "POST", `/v1/research/proposals/${proposalOf(DECOY)}/decision`, { decision: "approved", decided_by: "owner (rehearsal)", commit: pinnedDecoy.commit, note: "rehearsal decoy" }, 201, (j) => j);
    const keyPath = join(work, "owner-approval.key"); const wrongKeyPath = join(work, "other-approval.key");
    const keygen = async (label: string, path: string) => JSON.parse((await cliStep(`keygen: ${label} (sign-main keygen)`, "apps/api/src/approvals/sign-main.js", ["keygen", "--private-key-out", path], base, (r) => ({ public_key: JSON.parse(r.stdout).public_key, private_key_file_mode: (statSync(path).mode & 0o777).toString(8), note: "private key in the rehearsal's temporary directory only; deleted at the end" }))).stdout).public_key as string;
    const ownerPub = await keygen("throwaway OWNER approval key", keyPath);
    const otherPub = await keygen("a DIFFERENT key (not the one the worker trusts)", wrongKeyPath);
    const signVia = async (label: string, decisionId: string, key: string) => {
      const st = await apiStep(`fetch the canonical statement to sign (${label})`, "GET", `/v1/research/approvals/${decisionId}/statement`, undefined, 200, (j) => ({ statement_sha256: sha256(j.statement) }));
      const stFile = join(work, `statement-${decisionId}.txt`); writeFileSync(stFile, st.statement);
      const signed = JSON.parse((await cliStep(`sign offline (${label}) (sign-main sign)`, "apps/api/src/approvals/sign-main.js", ["sign", "--private-key", key, "--statement", stFile], base,
        (r) => { const o = JSON.parse(r.stdout); return { signed_statement_sha256: sha256(o.statement), public_key: o.public_key, summary_shown_to_signer: r.stderr.trim().split("\n") }; })).stdout);
      await apiStep(`record the signature (${label})`, "POST", `/v1/research/approvals/${decisionId}/signature`, { ...signed, submitted_by: "owner (rehearsal)" }, 201, (j) => ({ signature_id: j.signature_id ?? j.id ?? null }));
      return { statement: signed.statement as string, digest: sha256(signed.statement) };
    };
    const sig = await signVia("target, owner key", decision.decision_id, keyPath);
    const sigDecoy = await signVia("decoy, the OTHER key", decisionDecoy.decision_id, wrongKeyPath);
    evidence.approval = { decision_id: decision.decision_id, commit: decision.ref, signed_statement_sha256: sig.digest, signed_statement: JSON.parse(sig.statement), owner_public_key: ownerPub, decoy: { decision_id: decisionDecoy.decision_id, signed_statement_sha256: sigDecoy.digest, signer_public_key: otherPub } };

    // ------------------------------------------------------------------------------------------------ 8. targeted run creation (bridge)
    const promote = async (label: string, repo: string, commit: string, decisionId: string, extra: string[]) => {
      const r = await cliStep(`targeted run creation: ${label} (promote-main --approval)`, "apps/api/src/bounties/promote-main.js",
        ["--programme", PROGRAMME, "--repository", repo, "--commit", commit, ...extra, "--approval", decisionId, "--structural", "--max", "1"], dbEnv,
        (x) => ({ log: x.stdout.trim().split("\n").map((l) => JSON.parse(l)) }));
      const action = r.stdout.trim().split("\n").map((l) => JSON.parse(l)).find((l) => l.msg === "bounty_bridge_action");
      if (!action?.workflow_run_id) fail(`${label}: no run created: ${r.stdout}`);
      return action.workflow_run_id as string;
    };
    const runId = await promote("target", REPO, pinned.commit, decision.decision_id, scopeArgs);
    const decoyRun = await promote("decoy", DECOY, pinnedDecoy.commit, decisionDecoy.decision_id, []);
    const steps0 = await q("SELECT step_key, status FROM workflow_steps WHERE workflow_run_id = $1 ORDER BY sequence", [runId]);
    evidence.run = { run_id: runId, planned_steps: steps0.map((s: any) => s.step_key), approval: (await api("GET", `/v1/research/runs/${runId}/approval`)).json };

    // ------------------------------------------------------------------------------------------------ 9. run-scoped tokens
    const mint = async (label: string, run: string) => {
      const file = join(work, `token-${run}`);
      const r = await cliStep(`mint a run-scoped worker token: ${label} (worker-token-main mint, stdout into a 0600 file)`, "apps/api/src/worker-token-main.js", ["mint", "--run", run, "--ttl-hours", "6", "--by", "operator (rehearsal)"], dbEnv,
        (x) => ({ stderr: x.stderr.trim(), token_file_mode: (statSync(file).mode & 0o777).toString(8) }), { stdoutFile: file });
      const tokenId = /minted worker token ([0-9a-f-]{36})/.exec(r.stderr)?.[1] ?? fail("no token id");
      secrets.push(readFileSync(file, "utf8").trim());
      return { file, tokenId };
    };
    const tok = await mint("target run", runId);
    const tokDecoy = await mint("decoy run", decoyRun);
    evidence.tokens = { target_token_id: tok.tokenId, decoy_token_id: tokDecoy.tokenId };
    const tokenCopy = (t: { file: string }, tag: string) => { const f = join(work, `tokcopy-${tag}`); copyFileSync(t.file, f); chmodSync(f, 0o600); return f; };

    // the worker's environment: exactly the production option D configuration (fly.worker.toml + per-machine values), nothing else
    const workerEnv = (tokenFile: string, run: string, key: string | null): Record<string, string> => ({
      PATH: base.PATH, HOME: base.HOME, NODE_ENV: "production", LOG_LEVEL: "info", NODE_EXTRA_CA_CERTS: caPem,
      WORKER_STORE: "api", WORKER_API_URL: `http://${WORKER_API_NAME}:8081`, WORKER_API_TOKEN_FILE: tokenFile, ...(key ? { WORKER_APPROVAL_PUBLIC_KEY: key } : {}),
      WORKER_ONLY_RUN_ID: run, WORKER_EXIT_WHEN_RUN_DONE: "true", STRUCTURAL_ANALYSIS_ENABLED: "true",
    });
    const auditFor = async (tokenId: string) => Number((await q("SELECT count(*)::int AS n FROM audit_events WHERE action LIKE 'worker\\_api.%' AND payload->>'token_id' = $1", [tokenId]))[0].n);

    // ------------------------------------------------------------------------------------------------ 10. NEGATIVE worker checks
    const ghBefore = tlsHits.length;
    const noKey = await cliStep("NEGATIVE: the worker refuses to start without WORKER_APPROVAL_PUBLIC_KEY (exit 64)", "apps/api/src/worker-main.js", [], workerEnv(tokenCopy(tok, "nokey"), runId, null),
      (r) => ({ log: r.stdout.trim().split("\n").map((l) => { try { return JSON.parse(l); } catch { return l; } }), connections: r.net }), { expect: 64, probe: "worker-nokey", timeoutMs: 60_000 });
    assert("worker without the public key exits 64 having made no request", noKey.code === 64 && (noKey.net ?? []).filter((e) => e.ev === "connect").length === 0 && (await auditFor(tok.tokenId)) === 0, `exit ${noKey.code}; connections ${JSON.stringify((noKey.net ?? []).filter((e) => e.ev === "connect"))}`);
    const bad = await cliStep("NEGATIVE: the worker refuses a run whose approval was signed by another key (exit 79)", "apps/api/src/worker-main.js", [], workerEnv(tokDecoy.file, decoyRun, ownerPub),
      (r) => ({ log: r.stdout.trim().split("\n").map((l) => { try { return JSON.parse(l); } catch { return l; } }), connections: r.net }), { expect: 79, probe: "worker-mismatch", timeoutMs: 120_000 });
    const decoyState = { run: (await q("SELECT status FROM workflow_runs WHERE id = $1", [decoyRun]))[0].status, steps: await q("SELECT step_key, status, error->>'message' AS message FROM workflow_steps WHERE workflow_run_id = $1 ORDER BY sequence", [decoyRun]),
      snapshots: Number((await q("SELECT count(*)::int AS n FROM repo_snapshots WHERE workflow_run_id = $1", [decoyRun]))[0].n) };
    const decoyGithub = tlsHits.slice(ghBefore).filter((h) => h.path.includes("rehearsal-decoy"));
    evidence.decoy = { run_id: decoyRun, ...decoyState, github_requests_for_decoy: decoyGithub.length };
    assert("worker refuses a mismatched signature: exit 79, nothing fetched, the step failed (not retried), no snapshot", bad.code === 79 && /approval_unknown_key/.test(bad.stdout) && decoyGithub.length === 0 && decoyState.snapshots === 0 && decoyState.run === "failed",
      `exit ${bad.code}; ${decoyState.steps[0]?.message}; github requests for the decoy ${decoyGithub.length}; run ${decoyState.run}`);

    // ------------------------------------------------------------------------------------------------ 11. the investigation
    const tw = Date.now(); const ghMain = tlsHits.length;
    const worker = startProc("worker", "apps/api/src/worker-main.js", workerEnv(tok.file, runId, ownerPub));
    cleanups.unshift(async () => { if (worker.child.exitCode === null) { worker.child.kill("SIGTERM"); await worker.done; } });
    const killer = setTimeout(() => worker.child.kill("SIGKILL"), 20 * 60_000);
    const wcode = await worker.done; clearTimeout(killer);
    const wlog = worker.out().trim().split("\n").map((l) => { try { return JSON.parse(l); } catch { return l; } });
    const steps = await q("SELECT step_key, status, attempt, error->>'message' AS error, started_at, completed_at, output FROM workflow_steps WHERE workflow_run_id = $1 ORDER BY sequence", [runId]);
    const runRow = (await q("SELECT status, created_by, input FROM workflow_runs WHERE id = $1", [runId]))[0];
    record({ name: "the investigation: credential-less remote worker (worker-main.js, WORKER_STORE=api) until the run is done", entry: "node dist/apps/api/src/worker-main.js", exit_code: wcode, expected_exit: 0, ok: wcode === 0 && runRow.status === "succeeded", ms: Date.now() - tw,
      outputs: { env_names: Object.keys(workerEnv("x", runId, ownerPub)).sort(), run_status: runRow.status, steps: steps.map((s: any) => ({ step: s.step_key, status: s.status, attempt: s.attempt, error: s.error, ms: s.completed_at && s.started_at ? new Date(s.completed_at).getTime() - new Date(s.started_at).getTime() : null, output: s.output })), log: wlog } });
    if (wcode !== 0 || runRow.status !== "succeeded") fail(`the investigation did not complete: worker exit ${wcode}, run ${runRow.status}`);

    const wnet = worker.net();
    const connects = wnet.filter((e) => e.ev === "connect"); const lookups = [...new Set(wnet.filter((e) => e.ev === "lookup").map((e) => e.host))];
    // undici passes the port as a string, node's https as a number
    const allowedConnect = (e: { host: string | null; port: number | string | null; path: string | null }) => (Number(e.port) === 8081 && (e.host === WORKER_API_NAME || e.host === "127.0.0.1")) || (Number(e.port) === 443 && e.host === FAKE_GITHUB_IP);
    const strays = connects.filter((e) => !allowedConnect(e));
    evidence.worker_network = { connections: connects.length, distinct_targets: [...new Set(connects.map((e) => `${e.host ?? e.path}:${e.port ?? ""}`))], dns_lookups: lookups, stray: strays,
      github_requests_during_run: tlsHits.slice(ghMain).map((h) => `${h.method} ${h.host}${h.path} -> ${h.status}`) };
    assert("the worker connected only to the API's private listener and to (the loopback stand-in of) GitHub", strays.length === 0 && connects.length > 0 && lookups.every((h) => h === WORKER_API_NAME || h === "api.github.com" || h === "codeload.github.com"),
      `targets ${JSON.stringify((evidence.worker_network as any).distinct_targets)}; lookups ${lookups.join(",")}`);

    // ------------------------------------------------------------------------------------------------ 12. verification (step 5 of the proposal)
    const snap = (await q("SELECT id, repository, commit_sha, sealed_at, file_count, total_bytes, manifest_sha256 FROM repo_snapshots WHERE workflow_run_id = $1", [runId]))[0];
    const ver = await q("SELECT * FROM snapshot_verifications WHERE snapshot_id = $1", [snap.id]);
    assert("the snapshot is sealed, pinned to the approved commit, with the API's D2 verification stored", !!snap.sealed_at && snap.commit_sha === pinned.commit && ver.length === 1,
      `snapshot ${snap.id} commit ${snap.commit_sha} sealed ${snap.sealed_at}; verifications ${ver.length}`);
    const dossierRes = await api("GET", `/v1/research/snapshots/${snap.id}/dossier`);
    const dossier = dossierRes.json;
    if (dossierRes.status !== 200) fail(`dossier: HTTP ${dossierRes.status}`);
    const { renderDossierMarkdown } = await import("../apps/api/src/analysis/solidity/pipeline.js");
    writeFileSync(join(outDir, "dossier.json"), `${JSON.stringify(dossier, null, 2)}\n`);
    writeFileSync(join(outDir, "dossier.md"), renderDossierMarkdown(dossier));
    const entries = (dossier.entries ?? []) as Array<{ evidence: Array<{ verified: boolean }>; assessment?: { verdict?: string }; scope?: unknown; [k: string]: unknown }>;
    const verdicts: Record<string, number> = {}; for (const e of entries) { const v = String(e.assessment?.verdict ?? "none"); verdicts[v] = (verdicts[v] ?? 0) + 1; }
    evidence.snapshot = { ...snap, verification: ver[0] };
    evidence.dossier_summary = { entries: entries.length, verdicts, coverage: dossier.coverage, snapshot_verified: dossier.snapshot?.verified, analyzer: dossier.analyzer,
      every_claim_cites_verified_evidence: entries.every((e) => e.evidence.length > 0 && e.evidence.every((x) => x.verified)) };
    assert("the dossier exists and every entry cites verified evidence spans in the sealed snapshot", entries.length > 0 && (evidence.dossier_summary as any).every_claim_cites_verified_evidence && dossier.snapshot?.verified === true,
      `${entries.length} entries; coverage ${dossier.coverage?.status}`);
    const models = Number((await q("SELECT count(*)::int AS n FROM model_usage_events"))[0].n);
    assert("no model was called", models === 0, `model_usage_events = ${models}`);

    // counts of what the run stored, and the worker's audited calls
    const count = async (sql: string) => Number((await q(sql, [runId]))[0].n);
    evidence.records = {
      hypotheses: await count("SELECT count(*)::int AS n FROM hypotheses WHERE workflow_run_id = $1"),
      evaluations: await count("SELECT count(*)::int AS n FROM hypothesis_evaluations WHERE workflow_run_id = $1"),
      evidence_spans: await count("SELECT count(*)::int AS n FROM evidence_spans e JOIN repo_snapshots s ON s.id = e.snapshot_id WHERE s.workflow_run_id = $1").catch(() => null),
      worker_api_calls_accepted: Number((await q("SELECT count(*)::int AS n FROM audit_events WHERE action = 'worker_api.accepted' AND payload->>'token_id' = $1", [tok.tokenId]))[0].n),
      worker_api_calls_refused: Number((await q("SELECT count(*)::int AS n FROM audit_events WHERE action = 'worker_api.refused' AND payload->>'token_id' = $1", [tok.tokenId]))[0].n),
      worker_api_refused_detail: await q("SELECT payload->>'operation' AS operation, payload->>'code' AS code, reason FROM audit_events WHERE action = 'worker_api.refused' AND payload->>'token_id' = $1", [tok.tokenId]),
      run_signature_reads: Number((await q("SELECT count(*)::int AS n FROM audit_events WHERE action = 'worker_api.accepted' AND payload->>'operation' = 'run_signature' AND payload->>'run_id' = $1", [runId]))[0].n),
      writes_outside_this_run: Number((await q("SELECT count(*)::int AS n FROM repo_snapshots WHERE workflow_run_id NOT IN ($1)", [runId]))[0].n),
    };
    evidence.engines_raw = {
      step_rows: steps.map((s: any) => ({ step: s.step_key, status: s.status, output_keys: s.output ? Object.keys(s.output) : [] })),
      slither_runs: await q("SELECT count(*)::int AS n FROM workflow_steps WHERE workflow_run_id = $1 AND step_key = 'slither_scan'", [runId]),
      apex_shadow_steps: await q("SELECT count(*)::int AS n FROM workflow_steps WHERE workflow_run_id = $1 AND step_key = 'apex_shadow'", [runId]),
      foundry_steps: await q("SELECT count(*)::int AS n FROM workflow_steps WHERE workflow_run_id = $1 AND step_key = 'foundry_validate'", [runId]),
      dossier_evaluators: [...new Set(entries.flatMap((e: any) => (e.evaluations ?? []).map((v: any) => `${v.evaluator}:${v.outcome}`)))],
      dossier_entry_keys: entries[0] ? Object.keys(entries[0]) : [],
    };

    // ------------------------------------------------------------------------------------------------ per-engine accounting (run evidence only)
    const analyze = steps.find((s: any) => s.step_key === "analyze_structure")?.output ?? {};
    const challenge = steps.find((s: any) => s.step_key === "challenge_leads")?.output ?? {};
    const smap = (analyze.structural_map ?? { contracts: [] }) as { contracts: Array<{ file: string; name: string; kind: string; functions: Array<{ name: string; declared_in?: string }> }> };
    const examined = { files: [...new Set(smap.contracts.map((c) => c.file))].sort(), contracts: smap.contracts.map((c) => `${c.file}:${c.kind} ${c.name}`),
      functions: smap.contracts.flatMap((c) => c.functions.map((f) => `${c.name}.${f.name}${f.declared_in && f.declared_in !== c.name ? ` (declared in ${f.declared_in})` : ""}`)) };
    mkdirSync(join(outDir, "engines"), { recursive: true });
    writeFileSync(join(outDir, "engines", "structural-examined.json"), `${JSON.stringify(examined, null, 2)}\n`);
    const evals = await q("SELECT ev.hypothesis_id, ev.evaluator_id, ev.outcome FROM hypothesis_evaluations ev WHERE ev.workflow_run_id = $1", [runId]).catch((e) => [{ error: (e as Error).message }]);
    const byEvaluator: Record<string, number> = {}; for (const v of evals as any[]) if (v.evaluator_id) { const k = `${v.evaluator_id}:${v.outcome}`; byEvaluator[k] = (byEvaluator[k] ?? 0) + 1; }
    const entryRows = entries.map((e: any) => ({ hypothesis_id: e.hypothesis_id, class: e.class, function: e.function, generator: e.generator, status: e.status, verdict: e.assessment?.verdict, scope: e.scope_status,
      spans: e.evidence.map((x: any) => `${x.path}:${x.lines}`), evaluators: (e.evaluations ?? []).map((v: any) => `${v.evaluator}:${v.outcome}`), corroboration: { same_family: e.corroboration?.same_family, cross_family: e.corroboration?.cross_family } }));
    writeFileSync(join(outDir, "engines", "dossier-entries.json"), `${JSON.stringify(entryRows, null, 2)}\n`);
    const stepCount = async (key: string) => Number((await q("SELECT count(*)::int AS n FROM workflow_steps WHERE workflow_run_id = $1 AND step_key = $2", [runId, key]))[0].n);
    evidence.engine_accounting_run = {
      structural: { step: "analyze_structure", step_rows: await stepCount("analyze_structure"), derived_by: analyze.derived_by, analyzer: analyze.analyzer, files: examined.files.length, contracts: analyze.contracts, functions: analyze.functions,
        problems: analyze.problems, hypotheses: analyze.hypotheses, hypothesis_ids: analyze.hypothesis_ids, protocol_model_counts: analyze.protocol_model_counts, examined: "engines/structural-examined.json" },
      challenge: { step: "challenge_leads", step_rows: await stepCount("challenge_leads"), derived_by: challenge.derived_by, leads: challenge.leads, evaluations_recorded: challenge.evaluations_recorded, reentrancy_verdicts: challenge.reentrancy_verdicts,
        unresolved: challenge.unresolved, evaluations_by_evaluator_outcome: byEvaluator },
      dossier: { entries: entries.length, generators: [...new Set(entries.map((e: any) => e.generator))], multi_engine: dossier.investigation_summary?.multi_engine, independent_generation: dossier.investigation_summary?.independent_generation,
        cross_family_corroborations: entries.filter((e: any) => (e.corroboration?.cross_family ?? 0) > 0).length, by_assessment: dossier.investigation_summary?.by_assessment, entries_file: "engines/dossier-entries.json" },
      step_rows_for_other_engines: { slither_scan: await stepCount("slither_scan"), apex_shadow: await stepCount("apex_shadow"), foundry_validate: await stepCount("foundry_validate"), weirdness_questions: await stepCount("weirdness_questions"),
        weirdness_challenge: await stepCount("weirdness_challenge"), specialist_review: await stepCount("specialist_review"), specialist_challenge: await stepCount("specialist_challenge"), independent_challenge: await stepCount("independent_challenge"), acquire_dependencies: await stepCount("acquire_dependencies") },
      tools_present_in_this_environment: Object.fromEntries(["slither", "solc", "forge", "anvil"].map((b) => [b, spawnSync("sh", ["-c", `command -v ${b}`]).status === 0])),
    };
    evidence.engine_status_api = { status: (await api("GET", "/v1/engine/status")).json, components: (await api("GET", "/v1/engine/components")).json };

    // ------------------------------------------------------------------------------------------------ 13. the hub's Operations view
    const progress = await api("GET", `/v1/research/runs/${runId}/progress`);
    evidence.operations_progress = { status: progress.status, body: progress.json };
    const tShots = Date.now();
    const { chromium } = await import("playwright-core");
    const exe = existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined;
    const browser = await chromium.launch({ ...(exe ? { executablePath: exe } : {}), args: ["--no-sandbox", `--host-resolver-rules=MAP ${HUB_HOST} 127.0.0.1`] });
    const shots: string[] = [];
    try {
      for (const [label, width, height, mobile] of [["desktop", 1440, 900, false], ["phone", 390, 844, true]] as const) {
        const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile, reducedMotion: "reduce" });
        await ctx.addInitScript((t) => sessionStorage.setItem("agentsmith.hub.token", t), operatorToken);
        const page = await ctx.newPage();
        for (const [name, hash] of [["operations-run", `#/operations?run=${runId}`], ["operations-decoy-refused", `#/operations?run=${decoyRun}`], ["control", "#/control"]] as const) {
          await page.goto(`${hubOrigin}/hub/${hash}`); await page.reload();
          await page.waitForSelector(".content .view, .content .home-grid", { timeout: 15_000 });
          await page.waitForFunction(() => !document.querySelector(".state-loading"), undefined, { timeout: 15_000 });
          await page.waitForTimeout(500);
          const file = `${label}-${name}.png`; await page.screenshot({ path: join(outDir, "screenshots", file), fullPage: !mobile }); shots.push(file);
          if (!mobile) { const top = `${label}-${name}-top.png`; await page.screenshot({ path: join(outDir, "screenshots", top) }); shots.push(top); }
          if (name === "operations-run") { const text = await page.textContent(".content"); evidence.operations_view_mentions_run = { run_id_shown: (text ?? "").includes(runId.slice(0, 8)), programme_shown: (text ?? "").toLowerCase().includes("rehearsal") }; }
        }
        await ctx.close();
      }
    } finally { await browser.close(); }
    record({ name: "hub Operations view screenshots (Playwright, operator token)", entry: `chromium -> ${hubOrigin}/hub/#/operations?run=<run>`, exit_code: 0, expected_exit: 0, ok: true, ms: Date.now() - tShots, outputs: { screenshots: shots.map((s) => `screenshots/${s}`), progress_http: progress.status } });

    // ------------------------------------------------------------------------------------------------ 14. cleanup W6: revoke the token
    await cliStep("W6: revoke the run's token (worker-token-main revoke)", "apps/api/src/worker-token-main.js", ["revoke", "--token-id", tok.tokenId, "--by", "operator (rehearsal)", "--reason", "rehearsal finished"], dbEnv, (r) => ({ stderr: r.stderr.trim() }));
    const apiNet = apiProc.net().filter((e) => e.ev === "connect");
    evidence.api_network = { distinct_targets: [...new Set(apiNet.map((e) => `${e.host ?? e.path}:${e.port ?? ""}`))] };
    evidence.fake_service_requests = tlsHits.map((h) => `${h.method} ${h.host}${h.path} -> ${h.status}`);
    evidence.loopback_github_backend_hits = gh.hits.length;

    // ------------------------------------------------------------------------------------------------ SIDE RUN (not the production result)
    // Weirdness v0 is not part of the production step plan (local development only; its identity row is a DRAFT). To show what it would
    // contribute, its two steps are appended to the FINISHED rehearsal run on this throwaway database and executed in-process in direct
    // mode, exactly as scripts/local-research-demo.ts --weirdness does. Everything above was recorded before this point.
    {
      const tS = Date.now(); const side: Record<string, unknown> = { label: "SIDE RUN, development entry point (scripts/local-research-demo.ts --weirdness path), NOT the production-configured rehearsal" };
      try {
        const before = (await api("GET", `/v1/research/snapshots/${snap.id}/dossier`)).json;
        await db.query(readFileSync(join(ROOT, "db", "drafts", "w0-weirdness-identity", "w0_weirdness_identity.sql"), "utf8"));
        const { appendWeirdness, processWeirdnessQuestionsStep, processWeirdnessChallengeStep, WEIRDNESS_QUESTIONS_STEP, WEIRDNESS_CHALLENGE_STEP } = await import("../apps/api/src/engine/weirdness/steps.js");
        const { WorkflowWorker } = await import("../apps/api/src/worker.js");
        const c = await db.connect();
        try { await c.query("BEGIN"); await appendWeirdness(c, runId, "rehearsal side run (weirdness v0, development)"); await c.query("COMMIT"); } catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); }
        const w = new WorkflowWorker(db, "rehearsal-weirdness-side-run", 1800, 1);
        const ctx = { pool: db, worker: w, workerId: "rehearsal-weirdness-side-run", env: { PATH: base.PATH } };
        const s1 = await w.claimNext([WEIRDNESS_QUESTIONS_STEP], runId); if (!s1) fail("weirdness_questions not claimable");
        await processWeirdnessQuestionsStep(ctx, s1);
        const s2 = await w.claimNext([WEIRDNESS_CHALLENGE_STEP], runId); if (!s2) fail("weirdness_challenge not claimable");
        await processWeirdnessChallengeStep(ctx, s2);
        const out = async (k: string) => (await q("SELECT status, output FROM workflow_steps WHERE workflow_run_id = $1 AND step_key = $2", [runId, k]))[0];
        const qs = await out(WEIRDNESS_QUESTIONS_STEP); const ch = await out(WEIRDNESS_CHALLENGE_STEP);
        const questions = (qs.output.questions ?? []) as Array<{ hypothesis_id: string; question: { rule: string; function_id: string; class: string; challenge_as: string | null; file: string; line: number }; investigation: { relation: string; same_statement: Array<{ hypothesis_id: string; generator: string; class: string }>; same_function: Array<{ hypothesis_id: string; generator: string; class: string }> } }>;
        const after = (await api("GET", `/v1/research/snapshots/${snap.id}/dossier`)).json;
        const ids = new Set(questions.map((x) => x.hypothesis_id));
        Object.assign(side, { status: "completed", questions_step: qs.status, challenge_step: ch.status, considered: qs.output.considered, questions: questions.length,
          question_list: questions.map((x) => ({ hypothesis_id: x.hypothesis_id, rule: x.question.rule, function: x.question.function_id, class: x.question.class, challenge_as: x.question.challenge_as, at: `${x.question.file}:${x.question.line}`, relation_to_structural_leads: x.investigation.relation, same_statement_as: x.investigation.same_statement, same_function_as: x.investigation.same_function })),
          evaluations: ch.output.evaluations, foundry: ch.output.foundry,
          dossier_before: { entries: before.entries?.length, multi_engine: before.investigation_summary?.multi_engine }, dossier_after: { entries: after.entries?.length, multi_engine: after.investigation_summary?.multi_engine,
            weirdness_entries: (after.entries ?? []).filter((e: any) => ids.has(e.hypothesis_id)).length, experimental: after.findings?.summary?.experimental ?? after.findings?.experimental ?? null } });
        writeFileSync(join(outDir, "engines", "weirdness-side-run.json"), `${JSON.stringify(side, null, 2)}\n`);
      } catch (e) { Object.assign(side, { status: "failed", error: scrub((e as Error).message) }); }
      side.ms = Date.now() - tS; evidence.side_run_weirdness = side;
      record({ name: "SIDE RUN (not production): Weirdness v0 appended to the finished run, direct mode, in-process", entry: "library: engine/weirdness/steps.ts (as scripts/local-research-demo.ts --weirdness)", exit_code: side.status === "completed" ? 0 : 1, expected_exit: 0, ok: side.status === "completed", ms: side.ms as number, outputs: { questions: side.questions ?? null, file: "engines/weirdness-side-run.json", error: side.error ?? null } });
    }

    // ------------------------------------------------------------------------------------------------ the database was up throughout
    const pmEnd = (await adminPool.query<{ t: Date }>("SELECT pg_postmaster_start_time() AS t")).rows[0]!.t.toISOString();
    assert("Postgres was not restarted during the rehearsal (the run is valid)", pmEnd === pmStart, `postmaster start ${pmStart} -> ${pmEnd}`);
    evidence.result = "PASS";
  } catch (error) {
    evidence.result = "FAIL"; evidence.error = scrub((error as Error).stack ?? String(error));
    console.error(scrub(String((error as Error).stack ?? error)));
    process.exitCode = 1;
  } finally {
    for (const c of cleanups) { try { await c(); } catch { /* best effort */ } }
    writeEvidence();
  }
}

if (process.argv.includes("--inner")) await inner();
else await outer();
