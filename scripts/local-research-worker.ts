/**
 * LOCAL DEMONSTRATION ONLY (scripts/local-research-demo.ts starts it). The option-D remote worker (WORKER_STORE=api, no database credential,
 * a run-scoped token read from WORKER_API_TOKEN_FILE), identical to apps/api/src/worker-remote-main.ts except for ONE thing: its repository
 * source is the UNCHANGED production GitHubSource pointed at a loopback GitHub stand-in (LOCAL_GITHUB_STANDIN_ORIGIN), because the session
 * proxy refuses api.github.com and codeload.github.com. GitHubSource refuses such origins unless NODE_ENV=test.
 */
// LOCAL tools worker: this entry point may start the pinned tools (C4: the verified image, in the sandbox) for the optional slither_scan
// stage. The production remote worker (worker-remote-main.ts) does NOT register a tool host (A39), so there the stage abstains.
import "../apps/api/src/engine/tools/tool-host/register.js";
import { GitHubSource } from "../apps/api/src/acquisition/github-source.js";
import { WorkerApiClient } from "../apps/api/src/worker-api-client.js";
import { EXIT_REMOTE_CONFIG, EXIT_RUN_CANCELLED, EXIT_TOKEN_REJECTED, remoteWorkerSettings, runRemoteResearchWorker } from "../apps/api/src/worker-remote.js";
import { redactWorkerTokens } from "../apps/api/src/worker-tokens.js";

const log = (level: string, msg: string, extra: Record<string, unknown> = {}) => console.log(redactWorkerTokens(JSON.stringify({ t: new Date().toISOString(), level, msg, ...extra })));
const origin = process.env.LOCAL_GITHUB_STANDIN_ORIGIN;
if (!origin) { log("fatal", "LOCAL_GITHUB_STANDIN_ORIGIN is required"); process.exit(EXIT_REMOTE_CONFIG); }
let settings: ReturnType<typeof remoteWorkerSettings>;
try { settings = remoteWorkerSettings(process.env); } catch (error) { log("fatal", "remote_worker_config_refused", { error: (error as Error).message }); process.exit(EXIT_REMOTE_CONFIG); }
const controller = new AbortController();
process.once("SIGINT", () => controller.abort());
process.once("SIGTERM", () => controller.abort());
log("info", "remote_worker_starting", { api: new URL(settings.apiUrl).origin, token_id: settings.tokenId, token_file_removed: settings.tokenFileRemoved, github: `loopback stand-in ${origin}` });
const client = new WorkerApiClient({ baseUrl: settings.apiUrl, token: settings.token });
const source = new GitHubSource({ testOrigins: { api: origin, archive: [origin] }, requestTimeoutMs: 60_000 });
const r = await runRemoteResearchWorker(client, "remote-local-demo", controller.signal, { source, approval: settings.approval, log: (level, message, fields) => log(level, message, fields ?? {}) });
log("info", "stopped", { stop: r.stop, detail: r.detail ?? null });
process.exitCode = r.stop === "token_rejected" ? EXIT_TOKEN_REJECTED : r.stop === "run_cancelled" ? EXIT_RUN_CANCELLED : r.stop === "run_finished" ? 0 : 1;
