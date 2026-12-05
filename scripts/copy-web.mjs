// Copies the static hub files next to the compiled client: dist/web/index.html and dist/web/assets/styles.css.
import { cp, mkdir } from "node:fs/promises";
await mkdir("dist/web/assets", { recursive: true });
await cp("apps/web/public/index.html", "dist/web/index.html");
await cp("apps/web/public/styles.css", "dist/web/assets/styles.css");
await cp("apps/web/public/bounties.html", "dist/web/bounties.html");
await cp("apps/web/public/bounties.css", "dist/web/assets/bounties.css");
await cp("apps/web/public/tv.css", "dist/web/assets/tv.css");
await cp("apps/web/public/readiness-tv.css", "dist/web/assets/readiness-tv.css");
await cp("apps/web/public/live-tv.css", "dist/web/assets/live-tv.css");
console.log("copied hub static files to dist/web");
