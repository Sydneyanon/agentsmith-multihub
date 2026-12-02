import { writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildReplay, renderReplayModule } from "./replay.js";

/** Regenerates replay.generated.ts from the committed rehearsal record (`npm run mission:replay`). */
const here = dirname(fileURLToPath(import.meta.url));
writeFileSync(join(here, "replay.generated.ts"), renderReplayModule(buildReplay(resolve(here, "../../../.."))));
console.log("mission replay regenerated");
