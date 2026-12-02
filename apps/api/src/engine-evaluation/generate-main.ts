import { writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildRegistry, renderRegistryModule } from "./extract.js";

/** Regenerates registry.generated.ts from the committed evaluation records (run from the repository: `npm run engine:evidence`). */
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../../..");
const registry = buildRegistry(root);
writeFileSync(join(here, "registry.generated.ts"), renderRegistryModule(registry));
console.log(`engine evidence registry: ${registry.measurements.length} measurements from committed records`);
