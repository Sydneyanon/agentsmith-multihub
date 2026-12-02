import { createServer } from "node:http";
import { Pool } from "pg";
import { config } from "./config.js";
import { buildApp } from "./app.js";
import { buildPoolConfig, stderrWarning } from "./db-config.js";
import { runRoleGuard } from "./db-roles.js";
import { API_APP_NAME } from "./engine-status.js";
import { GitHubSource, githubSourceFromEnv } from "./acquisition/github-source.js";
import { readGitHubAuth } from "./net/github-auth.js";
import { collectionWatchdogSettings, startCollectionWatchdog } from "./bounties/watchdog.js";

const pool = config.databaseUrl ? new Pool(buildPoolConfig(process.env, { max: 5, onWarning: stderrWarning, applicationName: API_APP_NAME })) : undefined;

export function buildServer() {
  return buildApp({ pool, apiBearerToken: config.apiBearerToken, hubAllowedHosts: config.hubAllowedHosts, trustedProxyCidrs: config.trustedProxyCidrs, logLevel: config.logLevel, engineInfo: { dataKind: config.dataKind },
    // option D: the internal worker API answers ONLY on its private listener's port, never on the public one
    ...(config.workerApi.enabled ? { workerApi: workerApiOptions() } : {}) });
}

/** Option D: the API's OWN read-only GitHub source (D2), and the configured quotas and analysis limits (D1, D3, D4). */
function workerApiOptions() {
  const w = config.workerApi;
  // tests only: GitHubSource itself refuses testOrigins unless NODE_ENV=test
  const github = w.githubTestOrigin
    ? new GitHubSource({ testOrigins: { api: w.githubTestOrigin, archive: [w.githubTestOrigin] }, ...(readGitHubAuth(process.env).token ? { token: readGitHubAuth(process.env).token! } : {}) })
    : githubSourceFromEnv();
  return { privateListenerPort: w.port, github, quotas: w.quotas, compute: w.compute, ...(w.rateLimit ? { rateLimit: w.rateLimit } : {}) };
}

const app = buildServer();
// An idle client killed by the database (restart, auto-pause) must not crash the process with an unhandled event.
pool?.on("error", (error) => app.log.error({ err: error }, "idle database client error"));
try {
  await app.listen({ host: config.host, port: config.port });
  if (config.workerApi.enabled) {
    if (config.workerApi.port === config.port) throw new Error("WORKER_API_PORT must differ from PORT: the worker API is served on its own private listener");
    // Same application, second socket: bound to the private (6PN) address on a port no [[services]] entry exposes publicly.
    const internal = createServer((req, res) => app.server.emit("request", req, res));
    await new Promise<void>((resolve, reject) => { internal.once("error", reject); internal.listen(config.workerApi.port, config.workerApi.host, () => resolve()); });
    app.log.info({ host: config.workerApi.host, port: config.workerApi.port }, "internal worker API listening on the private listener only");
  }
  // Collection watchdog (off unless BOUNTY_COLLECTION_WATCHDOG=true): runs a collection only when no run has started for 90 minutes,
  // under the collector's own advisory lock, so a scheduled collector machine that Fly refuses to start does not stop collection.
  const watchdog = collectionWatchdogSettings(process.env);
  if (pool && watchdog.enabled) {
    // the timer is unref()'d, so it never keeps the process alive; hooks cannot be added once the server is listening
    startCollectionWatchdog(pool, watchdog, { info: (o, m) => app.log.info(o, m), error: (o, m) => app.log.error(o, m) });
  }
  if (config.environment === "production" && config.hubAllowedHosts.length === 0) app.log.warn("HUB_ALLOWED_HOSTS is not set: any Host header is served in production");
  // After listening and not awaited: an unreachable or paused database must never delay or prevent boot (liveness and honest readiness first).
  if (pool && config.environment === "production") {
    void runRoleGuard(pool, {
      require: config.requireRestrictedDbRole,
      warn: (m) => app.log.warn(m),
      fatal: (m) => {
        app.log.fatal(m);
        setTimeout(() => process.exit(1), 5000).unref(); // never wait indefinitely for in-flight requests
        void app.close().finally(() => process.exit(1));
      },
    });
  }
} catch (error) {
  app.log.error(error);
  await app.close();
  process.exit(1);
}
