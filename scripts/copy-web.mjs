// Copies the static hub files next to the compiled client: dist/web/index.html and dist/web/assets/styles.css.
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
await mkdir("dist/web/assets", { recursive: true });
// The build commit goes into the served shell page (Grok b06039ef #30), so a deploy is proven by content: scripts/post-deploy-check.sh
// asserts it. A commit sha only (40 hex); anything else, or no HUB_BUILD_COMMIT (a local build), stays "unbuilt".
const commit = /^[0-9a-f]{40}$/.test(process.env.HUB_BUILD_COMMIT ?? "") ? process.env.HUB_BUILD_COMMIT : "unbuilt";
const shell = await readFile("apps/web/public/index.html", "utf8");
const META = '<meta name="agentsmith-build" content="unbuilt">';
if (shell.split(META).length !== 2) throw new Error("index.html must hold the agentsmith-build meta placeholder exactly once");
await writeFile("dist/web/index.html", shell.replace(META, `<meta name="agentsmith-build" content="${commit}">`));
await cp("apps/web/public/styles.css", "dist/web/assets/styles.css");
await cp("apps/web/public/bounties.html", "dist/web/bounties.html");
await cp("apps/web/public/bounties.css", "dist/web/assets/bounties.css");
await cp("apps/web/public/tv.css", "dist/web/assets/tv.css");
await cp("apps/web/public/readiness-tv.css", "dist/web/assets/readiness-tv.css");
await cp("apps/web/public/live-tv.css", "dist/web/assets/live-tv.css");
console.log(`copied hub static files to dist/web (build ${commit === "unbuilt" ? "unbuilt" : commit.slice(0, 12)})`);
