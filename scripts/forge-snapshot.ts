/** Rewrites apps/web/test/fixtures/forge.json from forgeView() (forge.test.ts holds the two equal). `npx tsx scripts/forge-snapshot.ts` */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { forgeView } from "../apps/api/src/brain/forge/forge.js";
writeFileSync(fileURLToPath(new URL("../apps/web/test/fixtures/forge.json", import.meta.url)), JSON.stringify(forgeView(), null, 2) + "\n");
