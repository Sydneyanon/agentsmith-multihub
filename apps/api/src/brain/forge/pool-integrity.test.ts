import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Heldout5 amendment 2, safeguards G3 and G4 (eval/heldout5/AMENDMENT-2-APPROVAL.md): the protected brief and the rule texts that
 * separate the development pool from the blind pool are pinned byte for byte. Changing any of them fails here; a change is a new,
 * dated file, never an edit.
 */
const ROOT = resolve(import.meta.dirname, "../../../../..");
const PINNED: Record<string, string> = {
  "eval/heldout5/BRIEF.md": "03a463dcf16e298b75faf03a6ed5aef5058d74fba02757cb1602039b1eb46030",
  "eval/heldout5/AMENDMENT-1-PROPOSED.md": "82d77c2bd03ad1d87ffacf9ecf87efc2aedcd7ed0814c9f0ec2af454e9ef79c4",
  "eval/heldout5/AMENDMENT-2-PROPOSED.md": "90552ce57ffac80804a3e548c5c637b234ecf70238957fe91a0a86261181c764",
  "eval/dev-pool/POOL.md": "3213cb724e85367290e279301308cff768a055be58110620fe3ddd51785cb05b",
  "eval/dev-pool/AMENDMENT-S1-1.md": "33a583dde28bfc1f035d9727613ce5c29060a1ee6fb4ef9840f7ba291063fee6", // owner approval 2026-12-03
};

describe("pool separation: protected texts are pinned (amendment 2, G3 and G4)", () => {
  for (const [path, sha] of Object.entries(PINNED)) {
    it(`${path} is byte-identical to the approved text`, () => {
      expect(createHash("sha256").update(readFileSync(join(ROOT, path))).digest("hex")).toBe(sha);
    });
  }
  it("the approval record names the exact approved amendment text", () => {
    expect(readFileSync(join(ROOT, "eval/heldout5/AMENDMENT-2-APPROVAL.md"), "utf8")).toContain(PINNED["eval/heldout5/AMENDMENT-2-PROPOSED.md"]);
  });
});
