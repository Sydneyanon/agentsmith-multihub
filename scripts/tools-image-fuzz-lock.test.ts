import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TOOLS_LOCK_PATH } from "../apps/api/src/engine/tools/tools-image.js";
import { sideBySideRefusal } from "./tools-image-lock.js";
import { FIXTURES, medusaConfig, sandboxScript, shq, verdict } from "./calibration/fuzz-smoke.js";

// FUZZ-TOOLS (eval/brief/FUZZ-TOOLS/README.md): the previous active lock plus Medusa and Echidna, at its own image root (image-fuzz).
// Switched (TSK decision 28): the fuzzer lock is now the active lock byte for byte; the previous lock (Q-018 wide, f0bb4780, image-q018) is kept for rollback.
const FUZZ = join(TOOLS_LOCK_PATH, "..", "tools.lock.fuzz.json");
const PREV = join(TOOLS_LOCK_PATH, "..", "tools.lock.f0bb-previous.json");
const WIDE = join(TOOLS_LOCK_PATH, "..", "tools.lock.q018-wide.json");
const PREV_SHA = "f0bb47807d03b37256843db86fb6725990e721ef28ab17429c71f860c19724a6";
const FUZZ_SHA = "c2cc35596b688304b13f637caf0b2c45da463cae7e43cb880e3158cf32269bac";
type Raw = { image_root: string; image_root_note: string; artifacts: Array<{ name: string; version: string; kind: string; url: string; sha256: string | null; checksum_source: string; note?: string; install: { member?: string; to: string; sha256?: string; tree_sha256?: string | null } }>; python_packages: { install: { tree_sha256: string | null } } };
const ADDED = [
  { name: "medusa", version: "1.5.1", url: "https://github.com/crytic/medusa/releases/download/v1.5.1/medusa-linux-x64.tar.gz", sha256: "ddfe1517ae9028ef9fc331b00f5a6a9d5406f3fcd11a715d60c6b6fb3e4546d3",
    install: { member: "medusa", to: "bin/medusa", sha256: "86e54c586e49e6bf9676f448218e10475afacb0a8bd5ca1aea234f66db7169d6" }, workflow: "https://github.com/crytic/medusa/.github/workflows/ci.yml@refs/tags/v1.5.1" },
  { name: "echidna", version: "2.4.0", url: "https://github.com/crytic/echidna/releases/download/v2.4.0/echidna-2.4.0-x86_64-linux.tar.gz", sha256: "a77a90501dd6269e12807156e9d409b160ce0c87fbb36fe323a896a4fb7a2d1d",
    install: { member: "echidna", to: "bin/echidna", sha256: "a3f1ff5116839965524af797702c1fa4e57793ece8d9cd5365c0381fea1a6da4" }, workflow: "https://github.com/crytic/echidna/.github/workflows/release.yml@refs/tags/v2.4.0" },
];

describe("FUZZ-TOOLS lock (deploy/tools/tools.lock.fuzz.json)", () => {
  const active = JSON.parse(readFileSync(PREV, "utf8")) as Raw; // the previous active lock (f0bb4780)
  const fuzz = JSON.parse(readFileSync(FUZZ, "utf8")) as Raw;
  const key = (a: Raw["artifacts"][number]) => `${a.name}@${a.version}`;

  it("is now the active lock, byte for byte (TSK decision 28); the previous lock is kept as f0bb4780 (the Q-018 wide lock)", () => {
    expect(readFileSync(TOOLS_LOCK_PATH, "utf8")).toBe(readFileSync(FUZZ, "utf8"));
    expect(createHash("sha256").update(readFileSync(TOOLS_LOCK_PATH)).digest("hex")).toBe(FUZZ_SHA);
    expect(createHash("sha256").update(readFileSync(PREV)).digest("hex")).toBe(PREV_SHA);
    expect(readFileSync(PREV, "utf8")).toBe(readFileSync(WIDE, "utf8"));
  });
  it("rollback: the previous lock keeps its own image root (image-q018), which the active lock never installs into", () => {
    expect(active.image_root).toBe("/root/.cache/agentsmith-tools/image-q018");
    expect(sideBySideRefusal(PREV, TOOLS_LOCK_PATH, active.image_root, fuzz.image_root)).toBeNull();
  });
  it("is the previous active lock plus only Medusa and Echidna, at its own image root; nothing else changes", () => {
    const activeKeys = new Set(active.artifacts.map(key));
    for (const a of active.artifacts) expect(fuzz.artifacts.find((w) => key(w) === key(a))).toEqual(a);
    expect(fuzz.artifacts.filter((a) => !activeKeys.has(key(a))).map(key)).toEqual(["medusa@1.5.1", "echidna@2.4.0"]);
    expect(fuzz.artifacts.length).toBe(active.artifacts.length + 2);
    expect(fuzz.image_root).toBe("/root/.cache/agentsmith-tools/image-fuzz");
    expect(fuzz.image_root).not.toBe(active.image_root);
    expect(fuzz.image_root_note.startsWith(active.image_root_note)).toBe(true);
    expect(sideBySideRefusal(FUZZ, PREV, fuzz.image_root, active.image_root)).toBeNull();
    expect(fuzz.python_packages.install.tree_sha256).toMatch(/^[0-9a-f]{64}$/); // recorded on the first build at image-fuzz, reproduced by a second
    const strip = (r: Raw) => ({ ...r, image_root: null, image_root_note: null, artifacts: r.artifacts.filter((a) => activeKeys.has(key(a))), python_packages: { ...r.python_packages, install: { ...r.python_packages.install, tree_sha256: null } } });
    expect(strip(fuzz)).toEqual(strip(active));
  });
  it("pins each fuzzer by exact version, the archive sha256 its release's Sigstore bundle signs, and the installed binary's sha256", () => {
    for (const want of ADDED) {
      const a = fuzz.artifacts.find((x) => x.name === want.name)!;
      expect(a.version).toMatch(/^\d+\.\d+\.\d+$/); expect(a.version).toBe(want.version);
      expect(a.kind).toBe("tar.gz"); expect(a.url).toBe(want.url); expect(a.url.startsWith(`https://github.com/crytic/${want.name}/releases/download/v${want.version}/`)).toBe(true);
      expect(a.sha256).toBe(want.sha256); expect(a.install).toEqual(want.install);
      expect(a.checksum_source).toMatch(/^published: the Sigstore bundle published with the release/);
      expect(a.checksum_source).toContain(want.workflow);
    }
  });
  it("every artifact of the lock is pinned by a hash", () => {
    for (const a of fuzz.artifacts) {
      if (a.kind === "git") { expect(a.install.tree_sha256).toMatch(/^[0-9a-f]{64}$/); continue; }
      expect(a.sha256).toMatch(/^[0-9a-f]{64}$/);
      if (a.install.tree_sha256 !== undefined) expect(a.install.tree_sha256).toMatch(/^[0-9a-f]{64}$/); else expect(a.install.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
  });
  it("the lock file hash is the one the README reports", () => {
    expect(createHash("sha256").update(readFileSync(FUZZ)).digest("hex")).toBe(FUZZ_SHA);
  });
});

describe("fuzz-smoke runner (pure parts)", () => {
  it("has one fixture that must break and one that must hold", () => {
    expect(FIXTURES.map((f) => [f.contract, f.expected])).toEqual([["CapBroken", "failed"], ["CapHolds", "passed"]]);
  });
  it("reads the verdict from the output AND the exit code (Medusa 7 = failed, Echidna 1 = failed)", () => {
    expect(verdict("medusa", "⇾ [FAILED] Property Test: CapBroken.property_count_within_cap()", 7)).toBe("failed");
    expect(verdict("medusa", "⇾ [PASSED] Property Test: CapHolds.property_count_within_cap()", 0)).toBe("passed");
    expect(verdict("medusa", "⇾ [PASSED] Property Test: CapHolds.property_count_within_cap()", 2)).toBe("error"); // a crash after a pass line
    expect(verdict("medusa", "panic: runtime error", 2)).toBe("error");
    expect(verdict("echidna", "echidna_count_within_cap: failed!💥  \n  Reason: ReturnFalse", 1)).toBe("failed");
    expect(verdict("echidna", "echidna_count_within_cap: passing\n", 0)).toBe("passed");
    expect(verdict("echidna", "Cannot use seed with timeout", 1)).toBe("error");
  });
  it("runs from a writable copy of the snapshot, with the pinned solc ahead of the virtualenv's solc-select shim", () => {
    const s = sandboxScript({ tool: "echidna", bin: "/img/bin/echidna", solcPath: "/img/solc/0.8.28/solc", venvBin: "/img/venv/bin", file: "A.sol", contract: "A" });
    expect(s).toContain("cp -R /agentsmith-snapshot/. /agentsmith-work/p/");
    expect(s).toContain("PATH='/img/solc/0.8.28':'/img/venv/bin':/usr/bin:/bin");
    expect(s).toMatch(/exec '\/img\/bin\/echidna' 'A.sol' '--contract' 'A' .*'--seed' '1'/);
    expect(s).not.toContain("--timeout");
    expect(medusaConfig("A.sol", "A", "/img/solc/0.8.28/solc").compilation.platformConfig).toEqual({ target: "A.sol", solcVersion: "", exportDirectory: "", args: ["--solc", "/img/solc/0.8.28/solc"] });
    expect(shq("a'b")).toBe(`'a'\\''b'`);
  });
});
