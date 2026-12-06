import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ch1Prompt, hu1Prompt, readTemplate } from "./prompt.js";
import { CH1_TEMPLATE_SHA256 } from "./sentinel-ch1.js";
import { HU1_TEMPLATE_SHA256 } from "./sentinel-hu1.js";

const REPO = fileURLToPath(new URL("../..", import.meta.url)).replace(/\/$/, "");
const read = <T>(p: string) => JSON.parse(readFileSync(join(REPO, p), "utf8")) as T;

describe("the committed prompts carry the template and the inputs only (C5, U6)", () => {
  it("every built CH-1 case renders with the pinned template and names no case, entry, version path or truth", () => {
    // the manifest is committed, the inputs are not (BUSL): without the generated inputs there is nothing to render
    const dir = join(REPO, "eval/brief/CH-1/inputs"); if (!existsSync(join(dir, "manifest.json")) || !existsSync(join(dir, "001"))) return;
    const cases = read<{ cases: Array<{ order: number; entry: string; truth: string }> }>("eval/brief/CH-1/cases.json").cases;
    for (const m of read<{ cases: Array<{ order: number; refused: string | null }> }>("eval/brief/CH-1/inputs/manifest.json").cases) {
      if (m.refused) continue; const c = cases.find((x) => x.order === m.order)!;
      const r = ch1Prompt(join(dir, String(m.order).padStart(3, "0")), readTemplate("ch1"));
      expect(r.template_sha256).toBe(CH1_TEMPLATE_SHA256);
      expect(r.prompt).not.toContain(c.entry); expect(r.prompt).not.toMatch(/_vulnerable\.sol|_fixed\.sol|false-alarm|<yes>|__mut/);
    }
  });
  it("every built HU-1 run renders with the pinned template and names no case id or label", () => {
    const dir = join(REPO, "eval/brief/HU-1/inputs"); if (!existsSync(join(dir, "manifest.json")) || !existsSync(join(dir, "001"))) return;
    const cases = read<{ cases: Array<{ order: number; id: string; runs: string[] }> }>("eval/brief/HU-1/cases.json").cases;
    for (const c of cases) for (const v of c.runs) {
      const r = hu1Prompt(join(dir, String(c.order).padStart(3, "0"), v), readTemplate("hu1"));
      expect(r.template_sha256).toBe(HU1_TEMPLATE_SHA256); expect(r.prompt).not.toContain(c.id); expect(r.prompt).not.toMatch(/<yes>|<report>/);
    }
  });
});
