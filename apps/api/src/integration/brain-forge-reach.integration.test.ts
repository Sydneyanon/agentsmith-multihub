import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { REACH_QUALIFICATIONS } from "../brain/forge/qualification-reach.generated.js";
import { QUALIFICATIONS } from "../brain/forge/qualification.generated.js";
import { qualifyReach } from "../../../../scripts/forge-reach-suite.js";
import { qualifyWithEngines, SUITES } from "../brain/forge/qualify.js";
import "../engine/tools/tool-host/register.js"; // tests are an allowed tool entry point; production builds contain no host
import { verifyToolsImage } from "../engine/tools/tools-image.js";

vi.setConfig({ testTimeout: 1_800_000 });
const ROOT = resolve(import.meta.dirname, "../../../..");
const image = verifyToolsImage(process.env["AGENTSMITH_TOOLS_ROOT"]?.trim() || join(homedir(), ".cache", "agentsmith-tools", "image"));
/** Why the tests below are skipped here, when they are: they need real forge, solc and Slither from a VERIFIED tools image. */
export const SKIP_REASON = image.ok ? null : `skipped: no verified tools image (${image.reason})`;
if (SKIP_REASON) console.log(`[forge-reach] ${SKIP_REASON}`);

/** The Forge's generated records that need tools are re-run here and must equal the committed ones (nothing is edited by hand). */
describe.skipIf(!image.ok)("Forge records generated with the tools image match a fresh run", () => {
  it("S-X-STATE-SEQUENCE (reach @2 vs @1, real forge, structural and Slither flags) equals qualification-reach.generated.ts", async () => {
    if (!image.ok) return;
    expect(await qualifyReach(ROOT, image)).toEqual(REACH_QUALIFICATIONS[0]);
  });
  it("S-H2-STATE with Slither's flags equals qualification.generated.ts", async () => {
    if (!image.ok) return;
    const fresh = []; for (const s of SUITES) fresh.push(await qualifyWithEngines(ROOT, s, image));
    expect(fresh).toEqual(QUALIFICATIONS);
  });
});
