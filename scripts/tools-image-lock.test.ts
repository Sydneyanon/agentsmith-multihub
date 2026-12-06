import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readToolsLock, TOOLS_LOCK_PATH } from "../apps/api/src/engine/tools/tools-image.js";
import { selectSolc } from "../apps/api/src/engine/tools/solc-select.js";
import { slitherSolcPlan } from "../apps/api/src/engine/tools/slither.js";
import type { VerifiedTools } from "../apps/api/src/engine/tools/tools-image.js";
import { lockArg, sideBySideRefusal } from "./tools-image-lock.js";

const WIDE = join(TOOLS_LOCK_PATH, "..", "tools.lock.q018-wide.json");
// The lock that was active before the Q-018 switch (c100185, f567d6ef), kept for comparison and rollback.
const PREV = join(TOOLS_LOCK_PATH, "..", "tools.lock.f567-previous.json");
// The lock that was active before the fuzzer switch (TSK decision 28): the Q-018 wide lock, f0bb4780, kept for rollback.
const F0BB_PREV = join(TOOLS_LOCK_PATH, "..", "tools.lock.f0bb-previous.json");
type Raw = { image_root: string; artifacts: Array<{ name: string; version: string; url: string; sha256: string | null; checksum_source: string; install: { to: string; sha256?: string; tree_sha256?: string | null } }>; python_packages: { install: { tree_sha256: string | null } } };

describe("tools-image --lock (side-by-side image, Q-018 wide)", () => {
  it("reads --lock before `--` only, resolved against the working directory", () => {
    expect(lockArg(["build", "--record-trees"], "/repo")).toBeNull();
    expect(lockArg(["--lock", "deploy/tools/x.json", "--record-trees"], "/repo")).toBe("/repo/deploy/tools/x.json");
    expect(lockArg(["--src", "/s", "--", "solc", "--lock", "y"], "/repo")).toBeNull(); // the sandboxed command's own arguments
    expect(() => lockArg(["--lock"], "/repo")).toThrow(/needs a path/);
    expect(() => lockArg(["--lock", "--record-trees"], "/repo")).toThrow(/needs a path/);
  });
  it("refuses a side-by-side lock that would install into the active image root", () => {
    expect(sideBySideRefusal("/r/a.json", "/r/a.json", "/img", "/img")).toBeNull(); // the active lock itself
    expect(sideBySideRefusal("/r/b.json", "/r/a.json", "/img-q018", "/img")).toBeNull();
    expect(sideBySideRefusal("/r/b.json", "/r/a.json", "/img/", "/img")).toMatch(/active image root/);
    expect(sideBySideRefusal("/r/b.json", "/r/a.json", undefined, "/img")).toMatch(/no absolute image_root/);
  });
});

describe("Q-018 wide lock (deploy/tools/tools.lock.q018-wide.json)", () => {
  const active = JSON.parse(readFileSync(PREV, "utf8")) as Raw; // the previous active lock
  const wide = JSON.parse(readFileSync(WIDE, "utf8")) as Raw;
  const ADDED = ["0.5.7", "0.5.12", "0.6.2", "0.6.4", "0.6.6", "0.6.7", "0.6.8", "0.6.10", "0.8.0", "0.8.6", "0.8.7", "0.8.12", "0.8.14", "0.8.16", "0.8.21", "0.8.24", "0.8.29"];
  it("was the active lock from the Q-018 switch (TSK 2026-12-05) to the fuzzer switch (TSK decision 28); kept byte for byte as f0bb-previous for rollback; its own previous lock is kept as f567d6ef", () => {
    expect(readFileSync(TOOLS_LOCK_PATH, "utf8")).not.toBe(readFileSync(WIDE, "utf8")); // the active lock is now the fuzzer lock (tools-image-fuzz-lock.test.ts)
    expect(readFileSync(F0BB_PREV, "utf8")).toBe(readFileSync(WIDE, "utf8"));
    expect(createHash("sha256").update(readFileSync(PREV)).digest("hex")).toBe("f567d6ef9c68e842126019afd3f372747599eea2f89005799406b2c5cee3f498");
  });
  it("is the previous active lock plus 17 solc builds, at its own image root; nothing else changes", () => {
    const key = (a: Raw["artifacts"][number]) => `${a.name}@${a.version}`;
    const activeKeys = new Set(active.artifacts.map(key));
    for (const a of active.artifacts) expect(wide.artifacts.find((w) => key(w) === key(a))).toEqual(a);
    const added = wide.artifacts.filter((a) => !activeKeys.has(key(a)));
    expect(added.map((a) => a.version)).toEqual(ADDED);
    expect(wide.image_root).toBe("/root/.cache/agentsmith-tools/image-q018");
    expect(sideBySideRefusal(WIDE, PREV, wide.image_root, active.image_root)).toBeNull();
    expect(wide.python_packages.install.tree_sha256).toMatch(/^[0-9a-f]{64}$/); // recorded on the first build at image-q018, reproduced by a second
    const strip = (r: Raw) => ({ ...r, image_root: null, image_root_note: null, artifacts: r.artifacts.filter((a) => activeKeys.has(key(a))), python_packages: { ...r.python_packages, install: { ...r.python_packages.install, tree_sha256: null } } });
    expect(strip(wide)).toEqual(strip(active));
  });
  it("pins every added solc by exact version and the published solc-bin sha256, downloaded from the official GitHub release", () => {
    const list = new Map<string, string>([["0.5.7", "810c52cff29511f95c44f9a1ae2b11c04598d413d6ffa37bdb19415926fb5b37"], ["0.5.12", "70b6f0a355385c5aea26c761b2e58b3216aa564f41e4e156813be3c47a66ae9c"], ["0.6.2", "109ca8c6b92f4548e78c72a64c47c614617d7b2b5e4b6f8b9e7d654fc5186365"], ["0.6.4", "96ddd81ea7d94d6e7f1135f7b11ab1d0635ad5585ed94147f1fe39b1ab7266fb"], ["0.6.6", "5d8cd4e0cc02e9946497db68c06d56326a78ff95a21c9265cfedb819a10a539d"], ["0.6.7", "20263aa17c2e7ca8c10ecd3d4242df61db9d549bc1ddb72b9a387c0c1136c1cf"], ["0.6.8", "9f76167c78635cd048ca30e75d9dade57ea6f0d03b83384d640d5da38e8c580d"], ["0.6.10", "68c414ba78325570a34817a829b1f3c62a18985708a2509729b50f79829a374b"], ["0.8.0", "64016310a57caf1af76a3610f1f94c8848c04c9673e7fa268492e608918a4bdc"], ["0.8.6", "abd5c4f3f262bc3ed7951b968c63f98e83f66d9a5c3568ab306eac49250aec3e"], ["0.8.7", "003d75383e45212f9812d0b6add90329fd3b239e6c378d2882f61f9345896d99"], ["0.8.12", "556c3ec44faf8ff6b67933fa8a8a403abe82c978d6e581dbfec4bd07360bfbf3"], ["0.8.14", "d5b027c86c0f8fecc024d5d4f95d8ea48d8a942d79970310e342370532b502f0"], ["0.8.16", "1632786c6c1f856a4a899232ec975a12f305118f43cce90e724ed0b2eebfeee1"], ["0.8.21", "f2857a898be15c69e8de5598dcd3f3e169e94964a0ce9a0bbb1b111f145a81df"], ["0.8.24", "fb03a29a517452b9f12bcf459ef37d0a543765bb3bbc911e70a87d6a37c30d5f"], ["0.8.29", "18d418a40dc04d17656b1b5c8a7b35cfbab8942b51f38d005d5b59e8aa6637e0"]]); // all 17, from solc-bin linux-amd64/list.json (sha256 a2e356d3…)
    for (const a of wide.artifacts.filter((x) => ADDED.includes(x.version) && x.name === "solc")) {
      expect(a.url).toBe(`https://github.com/ethereum/solidity/releases/download/v${a.version}/solc-static-linux`);
      expect(a.sha256).toMatch(/^[0-9a-f]{64}$/); expect(a.install).toEqual({ to: `solc/${a.version}/solc`, sha256: a.sha256 });
      expect(a.checksum_source).toMatch(/^published: ethereum\/solc-bin linux-amd64\/list\.json \(file sha256 a2e356d3e1c3ba31fa3a9c8ec6ee258be289fdf5e1df3379fa3ab4a48e311609\), build solc-linux-amd64-v/);
      expect(a.sha256).toBe(list.get(a.version));
    }
    expect(wide.artifacts.filter((x) => ADDED.includes(x.version) && x.name === "solc").length).toBe(17);
  });
  it("no file the active lock compiles changes compiler: every added version is below the highest pinned (0.8.33)", () => {
    const wideSolc = readToolsLock(WIDE).lock.artifacts.filter((a) => a.name === "solc").map((a) => a.version);
    const activeSolc = readToolsLock(PREV).lock.artifacts.filter((a) => a.name === "solc").map((a) => a.version);
    for (const p of ["^0.8.0", ">=0.6.0 <0.8.0", "^0.6.0", "^0.5.0", "^0.4.24", ">=0.5.0", "^0.8.20"]) {
      const src = `pragma solidity ${p};`;
      expect(selectSolc(src, wideSolc)).toMatchObject({ ok: true, version: (selectSolc(src, activeSolc) as { version: string }).version });
    }
    for (const v of ADDED) expect(selectSolc(`pragma solidity ${v};`, activeSolc)).toMatchObject({ ok: false, code: "no_pinned_solc" });
    for (const v of ADDED) expect(selectSolc(`pragma solidity ${v};`, wideSolc)).toMatchObject({ ok: true, version: v });
    expect(selectSolc("pragma solidity 0.8.35;", wideSolc)).toMatchObject({ ok: false, code: "no_pinned_solc" }); // deliberately not added (RESULT.md)
  });
  it("Slither picks the added compilers from the lock it is verified against (no other version list exists)", () => {
    const img = "/root/.cache/agentsmith-tools/image-q018";
    const image = { solc: new Map(readToolsLock(WIDE).lock.artifacts.filter((a) => a.name === "solc").map((a) => [a.version, `${img}/${a.install.to}`])) } as unknown as VerifiedTools;
    const plan = slitherSolcPlan([{ path: "a/Spartan.sol", content: Buffer.from("pragma solidity 0.6.8;\ncontract A {}") }, { path: "b/New.sol", content: Buffer.from("pragma solidity ^0.8.0;\ncontract B {}") }], image);
    expect(plan.ok).toBe(true);
    if (plan.ok) {
      expect(plan.solcFor.get("a/Spartan.sol")).toEqual([`${img}/solc/0.6.8/solc`]);
      expect(plan.solcFor.get("b/New.sol")![0]).toBe(`${img}/solc/0.8.33/solc`); // unchanged first choice for ^0.8.0
      expect(plan.solcFor.get("b/New.sol")).toContain(`${img}/solc/0.8.0/solc`); // a new, lower fallback
    }
  });
  it("the lock file hash is the one RESULT.md reports", () => {
    expect(createHash("sha256").update(readFileSync(WIDE)).digest("hex")).toBe("f0bb47807d03b37256843db86fb6725990e721ef28ab17429c71f860c19724a6");
  });
});
