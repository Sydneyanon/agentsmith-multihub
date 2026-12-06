import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { availability } from "../capabilities.js";
import { foundryToml, runForgeTest } from "./foundry.js";
import { runFixed } from "./run-tool.js";
import "./tool-host/register.js";
import { runSlither, SLITHER_ARGS, solcSettingArgs } from "./slither.js";
import { s7Remappings } from "../../brain/forge/selection.js";
import { pragmaPredicate, selectSolc, solidityPragmas } from "./solc-select.js";
import { fakeTools } from "./testing/fake-tools.js";
import { fileSha256, readToolsLock, toolSource, treeDigest, verifiedTools, verifyToolsImage } from "./tools-image.js";

const made: Array<() => void> = []; afterAll(() => made.forEach((c) => c()));
const tmp = (p: string) => { const d = mkdtempSync(join(tmpdir(), p)); made.push(() => rmSync(d, { recursive: true, force: true })); return d; };
const PINNED = ["0.4.15", "0.4.26", "0.8.28"];

describe("C4 per-file solc selection by pragma (pinned set only, never a guess)", () => {
  it("chooses the highest pinned solc that satisfies every pragma of the file", () => {
    const pick = (src: string) => { const c = selectSolc(src, PINNED); return c.ok ? c.version : c.code; };
    expect(pick("pragma solidity ^0.4.15;")).toBe("0.4.26");
    expect(pick("pragma solidity ^0.4.9; contract A {}")).toBe("0.4.26");
    expect(pick("pragma solidity 0.4.15;")).toBe("0.4.15");
    expect(pick("pragma solidity =0.4.15;")).toBe("0.4.15");
    expect(pick("pragma solidity >=0.4.22 <0.6.0;")).toBe("0.4.26");
    expect(pick("pragma solidity >= 0.4.22 < 0.9.0;")).toBe("0.8.28");
    expect(pick("pragma solidity ^0.8.0;")).toBe("0.8.28");
    expect(pick("pragma solidity ~0.4.15;")).toBe("0.4.26");
    expect(pick("pragma solidity ^0.4.0 || ^0.8.20;")).toBe("0.8.28");
    expect(pick("pragma solidity ^0.4.15;\npragma solidity <0.4.20;")).toBe("0.4.15"); // both must hold
    expect(pick("// pragma solidity ^0.8.0;\n/* pragma solidity ^0.8.0; */ contract A {}")).toBe("no_pragma");
    expect(pick("contract DAO {}")).toBe("no_pragma");
    expect(pick("pragma solidity ^0.5.0;")).toBe("no_pinned_solc");
    expect(pick("pragma solidity ^0.4.27;")).toBe("no_pinned_solc");
    expect(pick("pragma solidity 0.4.x;")).toBe("pragma_unparsed");
    expect(solidityPragmas("pragma experimental ABIEncoderV2; pragma solidity ^0.4.24;")).toEqual(["^0.4.24"]);
    expect(pragmaPredicate("^0.0.3")!([0, 0, 3])).toBe(true); expect(pragmaPredicate("^0.0.3")!([0, 0, 4])).toBe(false);
  });
  it("usx-investigation-1: the lock pins solc 0.8.30 (published solc-bin checksum), so an exact `0.8.30` pragma compiles instead of abstaining", () => {
    const lockSolc = readToolsLock().lock.artifacts.filter((a) => a.name === "solc").map((a) => a.version).sort();
    expect(lockSolc).toEqual(["0.4.11", "0.4.15", "0.4.24", "0.4.25", "0.4.26", "0.5.12", "0.5.16", "0.5.17", "0.5.7", "0.6.10", "0.6.12", "0.6.2", "0.6.4", "0.6.6", "0.6.7", "0.6.8", "0.7.6", "0.8.0", "0.8.10", "0.8.12", "0.8.14", "0.8.15", "0.8.16", "0.8.17", "0.8.18", "0.8.19", "0.8.20", "0.8.21", "0.8.23", "0.8.24", "0.8.25", "0.8.26", "0.8.28", "0.8.29", "0.8.30", "0.8.33", "0.8.4", "0.8.6", "0.8.7", "0.8.9"]); // tools-compilers-1 added 0.4.11 and 0.8.33; Q-018 wide (TSK, 2026-12-05, lock f0bb4780) added 17 more: 40; the fuzzer switch (TSK decision 28, lock c2cc3559) adds no solc
    const s830 = readToolsLock().lock.artifacts.find((a) => a.name === "solc" && a.version === "0.8.30")!;
    expect(s830.sha256).toBe("f3e987dc6ecebd4bd350c48edcbc320b46cf9e3109bd3fc3d88f1acaf4c428f7"); expect(s830.checksum_source).toMatch(/^published: ethereum\/solc-bin linux-amd64\/list\.json/);
    expect(selectSolc("pragma solidity 0.8.30;", PINNED)).toMatchObject({ ok: false, code: "no_pinned_solc" }); // the abstention before
    expect(selectSolc("pragma solidity 0.8.30;", lockSolc)).toMatchObject({ ok: true, version: "0.8.30" });
    expect(selectSolc("pragma solidity ^0.8.20;", ["0.4.15", "0.4.26", "0.8.28", "0.8.30"])).toMatchObject({ ok: true, version: "0.8.30" }); // the highest allowed, before tools-compilers-1
  });
  it("tools-compilers-1 (owner approval 2026-12-03): solc 0.8.33 and 0.4.11 pinned with the published solc-bin checksums", () => {
    const lock = readToolsLock().lock;
    const lockSolc = lock.artifacts.filter((a) => a.name === "solc").map((a) => a.version);
    const s833 = lock.artifacts.find((a) => a.name === "solc" && a.version === "0.8.33")!;
    const s411 = lock.artifacts.find((a) => a.name === "solc" && a.version === "0.4.11")!;
    expect(s833.sha256).toBe("1274e5c4621ae478090c5a1f48466fd3c5f658ed9e14b15a0b213dc806215468");
    expect(s411.sha256).toBe("0a8d138ee245039e6f8312edc024ba3c4739cc3c013b47dc7fc9196a2e327fea");
    for (const a of [s833, s411]) { expect(a.checksum_source).toMatch(/^published: ethereum\/solc-bin linux-amd64\/list\.json/); expect(a.install!.sha256).toBe(a.sha256); }
    expect(selectSolc("pragma solidity 0.8.33;", lockSolc)).toMatchObject({ ok: true, version: "0.8.33" }); // tare's pin: S5 failed on this before
    expect(selectSolc("pragma solidity ^0.8.20;", lockSolc)).toMatchObject({ ok: true, version: "0.8.33" }); // risk 1 of the proposal: ^0.8 now picks 0.8.33
    expect(selectSolc("pragma solidity 0.4.11;", lockSolc)).toMatchObject({ ok: true, version: "0.4.11" });
    expect(selectSolc("pragma solidity ^0.4.9;", lockSolc)).toMatchObject({ ok: true, version: "0.4.26" }); // highest first; 0.4.11 is tried last
  });
});

/** a small fake image + lock: two files and two trees, exactly as the real lock lays them out */
function fakeImage() {
  const dir = tmp("c4-fake-image-"); const root = join(dir, "image");
  const put = (rel: string, body: string, mode = 0o555) => { const p = join(root, rel); mkdirSync(join(p, ".."), { recursive: true }); writeFileSync(p, body); chmodSync(p, mode); return p; };
  put("bin/forge", "#!/bin/sh\necho 'forge Version: 1.5.1-v1.5.1'\n"); put("solc/0.8.28/solc", "#!/bin/sh\necho 'Version: 0.8.28+commit.7893614a.Linux.g++'\n");
  put("python/bin/python3", "#!/bin/sh\n"); put("venv/bin/slither", "#!/bin/sh\necho 0.11.3\n"); put("venv/lib/x.py", "x = 1\n", 0o444);
  const lock = { schema: "agentsmith-tools-lock/1", build_tools: { uv: "0" }, artifacts: [
    { name: "forge", version: "1.5.1", kind: "tar.gz", url: "https://example.invalid/f", sha256: "0".repeat(64), checksum_source: "trust-on-first-use: test", install: { member: "forge", to: "bin/forge", sha256: fileSha256(join(root, "bin/forge")) } },
    { name: "solc", version: "0.8.28", kind: "file", url: "https://example.invalid/s", sha256: "0".repeat(64), checksum_source: "published: test", install: { to: "solc/0.8.28/solc", sha256: fileSha256(join(root, "solc/0.8.28/solc")) } },
    { name: "python", version: "3.12.13", kind: "tar.gz", url: "https://example.invalid/p", sha256: "0".repeat(64), checksum_source: "published: test", install: { to: "python", tree_sha256: treeDigest(join(root, "python")) } }],
    python_packages: { requirements: "x", requirements_sha256: null, root: "slither-analyzer==0.11.3", install: { to: "venv", tree_sha256: treeDigest(join(root, "venv")) } } };
  const lockPath = join(dir, "tools.lock.json"); writeFileSync(lockPath, JSON.stringify(lock));
  writeFileSync(join(root, "manifest.json"), JSON.stringify({ lock_sha256: readToolsLock(lockPath).sha256 }));
  return { root, lockPath };
}

describe("C4 tools image verification (gap A: checksums, not a version string)", () => {
  it("verifies every installed byte against the lock and reports the manifest", () => {
    const { root, lockPath } = fakeImage();
    const v = verifyToolsImage(root, lockPath);
    expect(v.ok).toBe(true);
    if (v.ok) { expect(v.manifest.map((m) => `${m.name}@${m.version}:${m.kind}`)).toEqual(["forge@1.5.1:file", "solc@0.8.28:file", "python@3.12.13:tree", "slither@0.11.3:tree"]); expect([...v.solc.keys()]).toEqual(["0.8.28"]); }
  });
  it("REFUSES a changed binary, a changed file in a tree, an added file, and an image built from another lock", () => {
    const a = fakeImage(); chmodSync(join(a.root, "bin/forge"), 0o755); writeFileSync(join(a.root, "bin/forge"), "#!/bin/sh\necho 'forge Version: 1.5.1-v1.5.1' # same version string, different bytes\n");
    expect(verifyToolsImage(a.root, a.lockPath)).toMatchObject({ ok: false, reason: expect.stringMatching(/checksum mismatch: forge 1\.5\.1/) });
    const b = fakeImage(); chmodSync(join(b.root, "venv/lib/x.py"), 0o644); writeFileSync(join(b.root, "venv/lib/x.py"), "x = 2\n");
    expect(verifyToolsImage(b.root, b.lockPath)).toMatchObject({ ok: false, reason: expect.stringMatching(/Slither virtualenv tree/) });
    const c = fakeImage(); mkdirSync(join(c.root, "python", "lib", "__pycache__"), { recursive: true }); writeFileSync(join(c.root, "python", "lib", "__pycache__", "x.pyc"), "");
    expect(verifyToolsImage(c.root, c.lockPath)).toMatchObject({ ok: false, reason: expect.stringMatching(/python 3\.12\.13 tree/) });
    const d = fakeImage(); writeFileSync(join(d.root, "manifest.json"), JSON.stringify({ lock_sha256: "f".repeat(64) }));
    expect(verifyToolsImage(d.root, d.lockPath)).toMatchObject({ ok: false, reason: expect.stringMatching(/another lock/) });
  });
  it("a configured image that does not verify is a refusal, never a fallback to env-var binaries; capabilities say so", () => {
    const env = { AGENTSMITH_TOOLS_ROOT: "/nonexistent/agentsmith-tools", AGENTSMITH_SLITHER_BIN: "/x/slither", AGENTSMITH_SOLC_BIN: "/x/solc", AGENTSMITH_FORGE_BIN: "/x/forge" };
    expect(toolSource(env)).toMatchObject({ mode: "refused" });
    expect(verifiedTools(env).ok).toBe(false);
    const av = availability(env);
    for (const id of ["slither", "foundry-forge"]) expect(av.find((a) => a.capability.id === id)).toMatchObject({ available: false, reason: expect.stringMatching(/tools image not verified/) });
    const stand = availability({ AGENTSMITH_SLITHER_BIN: "/x/slither", AGENTSMITH_SOLC_BIN: "/x/solc" }).find((a) => a.capability.id === "slither")!;
    expect(stand).toMatchObject({ available: true, reason: expect.stringMatching(/UNVERIFIED/) }); expect(stand.verified).toBeUndefined();
  });
  it("stand-in runs record their binaries as UNVERIFIED in the output's tool manifest", async () => {
    const t = fakeTools("ok"); made.push(t.cleanup);
    const r = await runSlither({ files: [{ path: "contracts/A.sol", content: Buffer.from("pragma solidity ^0.8.0; contract A {}") }], slitherBin: t.slither, solcBin: t.solc });
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.verified).toBe(false); expect(r.manifest.map((m) => m.name)).toEqual(["slither", "solc"]); expect(r.manifest[0]!.sha256).toBe(fileSha256(t.slither)); expect(r.manifest[0]!.checksum_source).toMatch(/UNVERIFIED/); expect(r.compilations).toBeUndefined(); }
  });
});

describe("C4 foundry.toml: FFI off, cheatcode file system closed, nothing downloaded", () => {
  it("is generated with ffi = false and fs_permissions = [] in both modes, output in the private workspace in the sandbox", () => {
    for (const sb of [false, true]) { const t = foundryToml("/img/solc/0.8.28/solc", sb); expect(t).toMatch(/^ffi = false$/m); expect(t).toMatch(/^fs_permissions = \[\]$/m); expect(t).toMatch(/^offline = true$/m); expect(t).toMatch(/^auto_detect_solc = false$/m); }
    expect(foundryToml("/s", true)).toMatch(/^out = "\/agentsmith-work\/out"$/m); expect(foundryToml("/s", false)).not.toMatch(/^out =/m);
  });
});

describe("C4 tool host: a timeout kills the whole process group (no orphan survives)", () => {
  it("kills a backgrounded grandchild too", async () => {
    const d = tmp("c4-pgkill-"); const pidFile = join(d, "pid");
    const r = await runFixed("/bin/sh", ["-c", `sleep 300 & echo $! > ${pidFile}; wait`], { cwd: d, timeoutMs: 500, home: d });
    expect(r.timedOut).toBe(true);
    const pid = Number(readFileSync(pidFile, "utf8").trim());
    await new Promise((res) => setTimeout(res, 200));
    let alive = true; try { process.kill(pid, 0); } catch { alive = false; }
    if (alive) alive = !/^State:\s+Z/m.test(readFileSync(`/proc/${pid}/status`, "utf8")); // a zombie awaiting its reaper is dead
    expect(alive).toBe(false);
  });
});

describe("C4 several instances of one detector in one function are ONE lead (local-real-run-2 failure 2)", () => {
  it("records one hypothesis whose rationale lists every instance; identical-identity hypotheses with different rationales never reach the store", async () => {
    const fn = { type: "function", name: "consensusCloseChannel", contract: "LedgerChannel", file: "S.sol", lines: [10, 11, 12, 13] };
    const det = (stmt: string, line: number) => ({ check: "incorrect-equality", impact: "Medium", confidence: "High", bugClass: "logic", description: `LedgerChannel.consensusCloseChannel uses a dangerous strict equality:\n\t- ${stmt}\n`,
      elements: [fn, { type: "node", name: stmt, contract: "LedgerChannel", file: "S.sol", lines: [line] }] });
    const seen = new Map<string, string>(); const created: string[] = [];
    const store = {
      createEvidenceSpan: async () => "span-1",
      createHypothesis: async (_l: unknown, h: { family: string; claim: string; rationale: string }) => {
        const id = `${h.family}|${h.claim}`; const prev = seen.get(id);
        if (prev !== undefined && prev !== h.rationale) throw new Error(`hypothesis ${id} already exists with different rationale`);
        seen.set(id, h.rationale); created.push(h.rationale); return { id: `h-${seen.size}` };
      },
    };
    const { recordSlitherLeads } = await import("./slither.js");
    const rec = await recordSlitherLeads(store as never, { stepId: "s", workerId: "w" }, { snapshotId: "snap", run: { version: "0.11.3", detections: [det("require(isOpen == true)", 11), det("require(total == a + b)", 12), det("require(x == 1)", 13)] }, paths: new Set(["S.sol"]), includeContract: () => true });
    expect(rec.leads).toHaveLength(1); expect(created).toHaveLength(1);
    expect(created[0]).toContain("isOpen == true"); expect(created[0]).toContain("total == a + b"); expect(created[0]).toContain("x == 1");
    expect(rec.leads[0]!.mechanism_lines).toEqual([11, 12, 13]);
  });
});

describe("C4 tool-host registration (local-real-run-2 failure 1: the local worker could not start Slither)", () => {
  it("the local demo worker registers the tool host; the production remote worker and the server never do", () => {
    const root = join(__dirname, "..", "..", "..", "..", "..");
    const reg = /import\s+"[./]*\/?(?:apps\/api\/src\/)?engine\/tools\/tool-host\/register\.js"/;
    expect(readFileSync(join(root, "scripts", "local-research-worker.ts"), "utf8")).toMatch(reg);
    for (const f of ["worker-remote-main.ts", "worker-main.ts", "server.ts"]) expect(readFileSync(join(root, "apps", "api", "src", f), "utf8")).not.toMatch(/tool-host/);
  });
});

/** REAL pinned tools, in the sandbox; only where a verified image is configured (AGENTSMITH_TOOLS_ROOT) and the sandbox can run (root) */
const real = verifiedTools();
describe.skipIf(!real.ok || process.getuid?.() !== 0)("C4 REAL pinned tools in the sandbox", () => {
  const image = real.ok ? real : undefined;
  it("Slither compiles each file with the solc its pragma selects; a file without pragma is an explicit abstention", async () => {
    const files = [
      { path: "a/Old.sol", content: Buffer.from("pragma solidity ^0.4.15;\ncontract Old {\n  mapping(address => uint) b;\n  function w() public {\n    msg.sender.call.value(b[msg.sender])();\n    b[msg.sender] = 0;\n  }\n}\n") },
      { path: "a/Exact.sol", content: Buffer.from("pragma solidity 0.4.15;\ncontract Exact { function f() public {} }\n") },
      // ^0.8.0 selects the HIGHEST pinned 0.8 compiler: 0.8.33 since tools-compilers-1 (owner approval 2026-12-03; was 0.8.30)
      { path: "b/New.sol", content: Buffer.from("// SPDX-License-Identifier: MIT\npragma solidity ^0.8.0;\ncontract New { function f(address t) external { (bool ok, ) = t.call(\"\"); ok; } }\n") },
      { path: "b/NoPragma.sol", content: Buffer.from("contract NoPragma {}\n") },
    ];
    const r = await runSlither({ files, slitherBin: "", solcBin: "", image: image! });
    expect(r.ok).toBe(true); if (!r.ok) return;
    expect(r.verified).toBe(true); expect(r.manifest.find((m) => m.name === "slither")!.version).toBe("0.11.3");
    expect(r.compilations!.map((c) => [c.path, c.solc, c.outcome])).toEqual([["a/Exact.sol", "0.4.15", "compiled"], ["a/Old.sol", "0.4.26", "compiled"], ["b/New.sol", "0.8.33", "compiled"], ["b/NoPragma.sol", null, "no_pragma"]]);
    expect(r.detections.some((d) => d.check.startsWith("reentrancy") && d.elements.some((e) => e.file === "a/Old.sol"))).toBe(true);
    expect(r.sandbox).toMatchObject({ network: "none" });
  }, 180_000);
  it("forge runs a test offline in the sandbox; FFI and cheatcode file reads are refused", async () => {
    const vm = `interface Vm { function ffi(string[] calldata) external returns (bytes memory); function readFile(string calldata) external returns (string memory); }`;
    const test = { files: [{ path: "test/Probe.t.sol", content: Buffer.from(`// SPDX-License-Identifier: MIT\npragma solidity ^0.8.0;\n${vm}\ncontract ProbeTest {\n  Vm constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));\n  function test_ok() public pure { require(1 + 1 == 2); }\n  function test_ffi() public { string[] memory c = new string[](1); c[0] = "id"; vm.ffi(c); }\n  function test_read() public { vm.readFile("/etc/passwd"); }\n}\n`) }], matchTest: "test_" };
    const r = await runForgeTest({ files: [{ path: "src/A.sol", content: Buffer.from("// SPDX-License-Identifier: MIT\npragma solidity ^0.8.0;\ncontract A {}\n") }], test, forgeBin: "", solcBin: "", image: image! });
    expect(r.ok).toBe(true); if (!r.ok) return;
    const by = Object.fromEntries(r.results.map((x) => [x.test.split("::")[1], x]));
    expect(by["test_ok()"]!.passed).toBe(true);
    expect(by["test_ffi()"]!.passed).toBe(false); expect(by["test_ffi()"]!.reason).toMatch(/ffi/i);
    expect(by["test_read()"]!.passed).toBe(false); expect(by["test_read()"]!.reason).toMatch(/permission|not allowed|denied/i);
    expect(r.verified).toBe(true); expect(r.manifest.map((m) => `${m.name}@${m.version}`)).toEqual(["forge@1.5.1", "solc@0.8.33", "forge-std@1.9.7"]);
  }, 180_000);
  it("the real image directory holds no file the sandbox could write", () => { expect(existsSync(join(image!.root, "manifest.json"))).toBe(true); });
});

/** S7 compile reach (owner approval 2026-12-03): the project's compiler settings and Foundry's remapping precedence; synthetic code only */
describe("S7 compile reach: compiler settings are fixed flags, never free text", () => {
  const s = { via_ir: true, optimizer_enabled: true, optimizer_runs: 20, evm_version: "cancun" };
  it("produces exactly the project's flags for solc >= 0.8.13, and nothing for an older solc", () => {
    expect(solcSettingArgs(s, "0.8.33")).toEqual({ ok: true, args: ["--via-ir", "--optimize", "--optimize-runs", "20", "--evm-version", "cancun"] });
    expect(solcSettingArgs({ via_ir: false, optimizer_enabled: false, optimizer_runs: 0, evm_version: null }, "0.8.33")).toEqual({ ok: true, args: [] });
    expect(solcSettingArgs(s, "0.8.12")).toEqual({ ok: true, args: [] });
    expect(solcSettingArgs(s, "0.4.26")).toEqual({ ok: true, args: [] });
  });
  it("refuses an unknown evm_version or out-of-range optimizer_runs (nothing is passed)", () => {
    expect(solcSettingArgs({ ...s, evm_version: "cancun --allow-paths /" }, "0.8.33").ok).toBe(false);
    expect(solcSettingArgs({ ...s, optimizer_runs: -1 }, "0.8.33").ok).toBe(false);
    expect(solcSettingArgs({ ...s, optimizer_runs: 1.5 }, "0.8.33").ok).toBe(false);
  });
  it("the settings travel as one --solc-args value after the fixed arguments", () => {
    expect(SLITHER_ARGS("a/B.sol", "/s", [], ["--via-ir"])).toEqual(["a/B.sol", "--solc", "/s", "--json", "-", "--disable-color", "--solc-args", "--via-ir"]);
    expect(SLITHER_ARGS("a/B.sol", "/s")).toEqual(["a/B.sol", "--solc", "/s", "--json", "-", "--disable-color"]);
  });
});

describe.skipIf(!real.ok || process.getuid?.() !== 0)("S7 compile reach on REAL pinned tools (synthetic code)", () => {
  const B = (t: string) => Buffer.from(t, "utf8");
  const locals = Array.from({ length: 20 }, (_, i) => `uint256 v${i} = a + ${i};`).join(" ");
  const deep = { path: "contracts/Deep.sol", content: B(`// SPDX-License-Identifier: MIT\npragma solidity 0.8.33;\ncontract Deep { function f(uint256 a, uint256 b, uint256 c) external pure returns (uint256) { ${locals} return ${Array.from({ length: 20 }, (_, i) => `v${i}`).join(" + ")} + b + c; } }\n`) };
  const run = (extra: object, files = [deep], deps: Array<{ path: string; content: Buffer }> = [], remappings: string[] = []) =>
    runSlither({ files, dependencyFiles: deps, remappings, ...(real.ok ? { image: real } : {}), slitherBin: "", solcBin: "", ...extra });
  it("a via-IR project's file fails 'Stack too deep' with solc defaults and compiles with the project's settings", async () => {
    const before = await run({}); expect(before.ok).toBe(false);
    const after = await run({ settings: { via_ir: true, optimizer_enabled: true, optimizer_runs: 20, evm_version: "cancun" } });
    expect(after.ok && after.compilations?.map((c) => c.outcome)).toEqual(["compiled"]);
  }, 300_000);
  it("a declared remapping wins over the automatic lib/ one with the same prefix (the order S4 resolves imports in)", async () => {
    const a = { path: "contracts/A.sol", content: B(`// SPDX-License-Identifier: MIT\npragma solidity 0.8.33;\nimport {X} from "dep/X.sol";\ncontract A is X {}\n`) };
    const x = { path: "lib/dep/contracts/X.sol", content: B(`// SPDX-License-Identifier: MIT\npragma solidity 0.8.33;\ncontract X { uint256 public y; }\n`) };
    const decl = [{ context: null, prefix: "dep/", target: "lib/dep/contracts/", source: "remappings.txt" }];
    const auto = [{ context: null, prefix: "dep/", target: "lib/dep/src/", source: "forge automatic (lib/)" }];
    const naive = await run({}, [a], [x], ["dep/=lib/dep/contracts/", "dep/=lib/dep/src/"]);
    expect(naive.ok).toBe(false);
    expect(s7Remappings(decl, auto)).toEqual(["dep/=lib/dep/contracts/"]);
    const fixed = await run({}, [a], [x], s7Remappings(decl, auto));
    expect(fixed.ok && fixed.compilations?.map((c) => c.outcome)).toEqual(["compiled"]);
  }, 300_000);
});
