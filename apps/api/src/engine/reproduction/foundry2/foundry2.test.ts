import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { registerToolHost, SANDBOX_SNAPSHOT, type Exec, type ExecOpts } from "../../tools/run-tool.js";
import type { VerifiedTools } from "../../tools/tools-image.js";
import { compileProject } from "./compile.js";
import { applyRemappings, configSettings, detectLayout, FOUNDRY_ENGINE_2, importsOf, packageOf, parseRemapping, planSolc, projectRemappings, resolveClosure, settingsArgs, type SourceFile } from "./project.js";
import { runProjectReproduction } from "./run.js";

/**
 * FOUNDRY/2 candidate: layout, remappings, import closure, solc choice and the compile invocation, on synthetic projects (no corpus
 * data). The real-tool measurement is scripts/foundry2/measure.mts (eval/brief/FOUNDRY-2/). Here solc is a recording stand-in.
 */
const F = (path: string, src: string): SourceFile => ({ path, content: Buffer.from(src) });
const sol = (pragma: string, body = "", imports: string[] = []) => `// SPDX-License-Identifier: MIT\npragma solidity ${pragma};\n${imports.map((i) => `import "${i}";`).join("\n")}\n${body}\n`;
const units = (r: ReturnType<typeof resolveClosure>) => (r.ok ? r.units.map((u) => `${u.unit}=${u.path}`) : r.abstain.code);

describe("foundry/2 layout detection", () => {
  it("finds the nearest config above the target: Foundry, Hardhat, Truffle, else plain", () => {
    const files = [F("foundry.toml", "[profile.default]\nlibs = ['lib', 'deps']\n"), F("pkg/hardhat.config.ts", "export default {}"), F("pkg/contracts/A.sol", ""), F("old/truffle-config.js", ""), F("old/contracts/B.sol", ""), F("src/C.sol", ""), F("x/D.sol", "")];
    expect(detectLayout(files, "pkg/contracts/A.sol")).toEqual({ kind: "hardhat", root: "pkg", configFiles: ["pkg/hardhat.config.ts"], libs: [] });
    expect(detectLayout(files, "old/contracts/B.sol").kind).toBe("truffle");
    expect(detectLayout(files, "src/C.sol")).toEqual({ kind: "foundry", root: "", configFiles: ["foundry.toml"], libs: ["lib", "deps"] });
    expect(detectLayout([F("x/D.sol", "")], "x/D.sol")).toEqual({ kind: "plain", root: "", configFiles: [], libs: [] });
  });
  it("reads compiler settings from foundry.toml and (without executing it) from a Hardhat config", () => {
    const fy = [F("foundry.toml", `[profile.default]\nsolc_version = "0.8.19"\noptimizer = true\noptimizer_runs = 999\nvia_ir = true\nevm_version = "paris"\n[profile.ci]\nsolc = "0.8.4"\n`), F("src/A.sol", "")];
    expect(configSettings(fy, detectLayout(fy, "src/A.sol"))).toMatchObject({ solc: ["0.8.19"], optimizer: true, optimizerRuns: 999, viaIr: true, evmVersion: "paris" });
    const hh = [F("hardhat.config.js", `module.exports = { solidity: { compilers: [{ version: "0.8.10", settings: { optimizer: { enabled: true, runs: 200 } } }, { version: '0.6.12' }] } } // version: "9.9.9"`), F("contracts/A.sol", "")];
    expect(configSettings(hh, detectLayout(hh, "contracts/A.sol"))).toMatchObject({ solc: ["0.8.10", "0.6.12"], optimizer: true, optimizerRuns: 200, viaIr: null });
  });
});

describe("foundry/2 remappings and imports", () => {
  it("parses remapping lines with and without a context", () => {
    expect(parseRemapping("@oz/=lib/oz/contracts/", "caller")).toEqual({ context: "", prefix: "@oz/", target: "lib/oz/contracts/", origin: "caller" });
    expect(parseRemapping("src/:x/=lib/x/", "caller")).toEqual({ context: "src/", prefix: "x/", target: "lib/x/", origin: "caller" });
    expect(parseRemapping("# comment", "caller")).toBeNull();
    expect(parseRemapping("noequals", "caller")).toBeNull();
  });
  it("explicit remappings win over Foundry's lib auto-remappings; a lib's own remappings.txt is rebased", () => {
    const files = [F("foundry.toml", `[profile.default]\nremappings = [\n  "solmate/=lib/solmate/src/",\n]\n`), F("remappings.txt", "@oz/=lib/openzeppelin-contracts/contracts/\n"),
      F("lib/openzeppelin-contracts/contracts/A.sol", ""), F("lib/solmate/src/B.sol", ""), F("lib/forge-std/src/Test.sol", ""), F("lib/forge-std/lib/ds-test/src/test.sol", ""),
      F("lib/v3/remappings.txt", "core/=lib/core/src/\n"), F("lib/v3/contracts/C.sol", ""), F("src/T.sol", "")];
    const r = projectRemappings(files, detectLayout(files, "src/T.sol")).map((x) => `${x.prefix}=${x.target}:${x.origin}`);
    expect(r).toEqual(["@oz/=lib/openzeppelin-contracts/contracts/:remappings.txt", "solmate/=lib/solmate/src/:foundry.toml", "forge-std/=lib/forge-std/src/:foundry-lib",
      "ds-test/=lib/forge-std/lib/ds-test/src/:foundry-lib", "openzeppelin-contracts/=lib/openzeppelin-contracts/:foundry-lib", "core/=lib/v3/lib/core/src/:foundry-lib", "v3/=lib/v3/:foundry-lib"]);
    expect(r.filter((x) => x.startsWith("solmate/"))).toHaveLength(1); // foundry.toml's, not the auto one
  });
  it("extracts every import form and ignores commented imports", () => {
    expect(importsOf(`import "a.sol";\nimport {X, Y as Z} from './b.sol';\nimport * as M from "../c.sol";\nimport "d.sol" as D;\n// import "e.sol";\n/* import "f.sol"; */`)).toEqual(["a.sol", "./b.sol", "../c.sol", "d.sol"]);
  });
  it("applies the longest context, then the longest prefix", () => {
    const rs = [{ context: "", prefix: "@oz/", target: "a/", origin: "caller" as const }, { context: "", prefix: "@oz/token/", target: "b/", origin: "caller" as const }, { context: "src/v2/", prefix: "@oz/", target: "c/", origin: "caller" as const }];
    expect(applyRemappings("@oz/token/X.sol", "src/A.sol", rs).unit).toBe("b/X.sol");
    expect(applyRemappings("@oz/token/X.sol", "src/v2/A.sol", rs).unit).toBe("c/token/X.sol");
    expect(applyRemappings("other/X.sol", "src/A.sol", rs)).toEqual({ unit: "other/X.sol", remapping: null });
    expect(packageOf("@openzeppelin/contracts/x.sol")).toBe("@openzeppelin/contracts"); expect(packageOf("solmate/x.sol")).toBe("solmate"); expect(packageOf("x.sol")).toBeNull();
  });
});

describe("foundry/2 import closure", () => {
  it("Hardhat: npm packages under node_modules, relative imports inside packages, only the target's closure", () => {
    const files = [F("hardhat.config.js", ""), F("contracts/A.sol", sol("^0.8.0", "contract A {}", ["@oz/contracts/B.sol", "./lib/C.sol"])), F("contracts/lib/C.sol", sol("^0.8.0", "contract C {}")),
      F("node_modules/@oz/contracts/B.sol", sol("^0.8.0", "contract B {}", ["./D.sol"])), F("node_modules/@oz/contracts/D.sol", sol("^0.8.0")), F("node_modules/@oz/contracts/Unused.sol", sol("^0.8.0")), F("contracts/Other.sol", sol("^0.8.0"))];
    const r = resolveClosure(files, "contracts/A.sol");
    expect(units(r)).toEqual(["contracts/A.sol=contracts/A.sol", "contracts/lib/C.sol=contracts/lib/C.sol", "node_modules/@oz/contracts/B.sol=node_modules/@oz/contracts/B.sol", "node_modules/@oz/contracts/D.sol=node_modules/@oz/contracts/D.sol"]);
    expect(r.ok && r.remappings).toEqual([{ context: "", prefix: "@oz/contracts/", target: "node_modules/@oz/contracts/", origin: "node_modules" }]);
  });
  it("a project in a sub-directory: units are named from its root; root-relative imports resolve; hoisted node_modules become __outside__", () => {
    const files = [F("pkg/hardhat.config.js", ""), F("pkg/contracts/A.sol", sol("^0.8.0", "", ["contracts/B.sol", "@oz/x/E.sol"])), F("pkg/contracts/B.sol", sol("^0.8.0")), F("node_modules/@oz/x/E.sol", sol("^0.8.0"))];
    const r = resolveClosure(files, "pkg/contracts/A.sol");
    expect(units(r)).toEqual(["__outside__/node_modules/@oz/x/E.sol=node_modules/@oz/x/E.sol", "contracts/A.sol=pkg/contracts/A.sol", "contracts/B.sol=pkg/contracts/B.sol"]);
    expect(r.ok && r.remappings[0]).toMatchObject({ prefix: "@oz/x/", target: "__outside__/node_modules/@oz/x/" });
  });
  it("plain layout: rooted where the imports resolve (a project kept in a sub-directory, no config)", () => {
    const files = [F("repo/contracts/A.sol", sol("^0.8.0", "", ["contracts/B.sol"])), F("repo/contracts/B.sol", sol("^0.8.0"))];
    const r = resolveClosure(files, "repo/contracts/A.sol");
    expect(r.ok && r.root).toBe("repo"); expect(r.ok && r.layout.kind).toBe("plain");
  });
  it("Foundry: lib auto-remappings resolve `forge-std/` and `solmate/`", () => {
    const files = [F("foundry.toml", "[profile.default]\n"), F("src/A.sol", sol("^0.8.0", "", ["solmate/tokens/ERC20.sol"])), F("lib/solmate/src/tokens/ERC20.sol", sol(">=0.8.0"))];
    expect(units(resolveClosure(files, "src/A.sol"))).toEqual(["lib/solmate/src/tokens/ERC20.sol=lib/solmate/src/tokens/ERC20.sol", "src/A.sol=src/A.sol"]);
  });
  it("plain layout with a lib/ directory (a Foundry repository without its foundry.toml): lib auto-remappings still apply", () => {
    const files = [F("src/Staking.sol", sol("^0.8.0", "", ["solmate/tokens/ERC721.sol"])), F("lib/solmate/src/tokens/ERC721.sol", sol(">=0.8.0"))];
    const r = resolveClosure(files, "src/Staking.sol");
    expect(r.ok && r.remappings).toEqual([{ context: "", prefix: "solmate/", target: "lib/solmate/src/", origin: "foundry-lib" }]);
  });
  it("names what is missing, what climbs out of the project, and a missing target; nothing is fetched", () => {
    const miss = resolveClosure([F("contracts/A.sol", sol("^0.8.0", "", ["../libraries/L.sol", "@uniswap/v2-core/I.sol"]))], "contracts/A.sol");
    expect(miss.ok).toBe(false);
    if (!miss.ok) { expect(miss.abstain.code).toBe("import_unresolved"); expect(miss.abstain.reason).toContain("../libraries/L.sol"); expect(miss.abstain.reason).toContain("@uniswap/v2-core/I.sol"); }
    const esc = resolveClosure([F("hardhat.config.js", ""), F("contracts/A.sol", sol("^0.8.0", "", ["../../up.sol"]))], "contracts/A.sol");
    expect(!esc.ok && esc.abstain.code).toBe("import_escapes_project");
    expect(units(resolveClosure([], "x.sol"))).toBe("target_missing");
  });
  it("a workspace package of the same repository resolves through its package.json name (monorepo, no node_modules link)", () => {
    const files = [F("projects/core/contracts/A.sol", sol("^0.8.0", "", ["@acme/library/contracts/Float.sol"])), F("projects/library/package.json", JSON.stringify({ name: "@acme/library" })), F("projects/library/contracts/Float.sol", sol("^0.8.0")), F("package.json", "{\"name\": \"@acme/library\"}")];
    const r = resolveClosure(files, "projects/core/contracts/A.sol");
    expect(r.ok && r.remappings).toEqual([{ context: "", prefix: "@acme/library/", target: "projects/library/", origin: "workspace" }]);
  });
  it("an import whose case differs from the file (built on a case-insensitive disk) resolves and is recorded", () => {
    const r = resolveClosure([F("contracts/A.sol", sol("^0.8.0", "", ["./interfaces/ivault.sol"])), F("contracts/interfaces/IVault.sol", sol("^0.8.0"))], "contracts/A.sol");
    expect(r.ok && r.caseFolded).toEqual([{ import: "./interfaces/ivault.sol", unit: "contracts/interfaces/ivault.sol", path: "contracts/interfaces/IVault.sol" }]);
  });
});

describe("foundry/2 solc choice over the whole closure", () => {
  const pinned = ["0.4.26", "0.6.12", "0.8.4", "0.8.9", "0.8.12", "0.8.19", "0.8.33"];
  it("every closure file's pragma must hold; the config's version first, then the highest", () => {
    const s = [{ unit: "A.sol", text: sol("^0.8.0") }, { unit: "I.sol", text: sol(">=0.8.4 <0.8.20") }];
    expect(planSolc(s, pinned)).toMatchObject({ ok: true, candidates: ["0.8.19", "0.8.12", "0.8.9", "0.8.4"], preferred: null });
    expect(planSolc(s, pinned, ["0.8.9"])).toMatchObject({ ok: true, candidates: ["0.8.9", "0.8.19", "0.8.12", "0.8.4"], preferred: "0.8.9" });
  });
  it("tells a version the lock lacks from a real conflict, naming the files", () => {
    const np = planSolc([{ unit: "A.sol", text: sol("0.8.13") }], pinned);
    expect(!np.ok && np.abstain.code).toBe("solc_not_pinned"); expect(!np.ok && np.abstain.reason).toContain("0.8.13");
    const pc = planSolc([{ unit: "A.sol", text: sol("0.8.12") }, { unit: "interfaces/IERC20.sol", text: sol("0.8.9") }], pinned);
    expect(!pc.ok && pc.abstain.code).toBe("pragma_conflict"); expect(!pc.ok && pc.abstain.reason).toContain("interfaces/IERC20.sol (0.8.9)");
    expect(!planSolc([{ unit: "A.sol", text: "contract A {}" }], pinned).ok).toBe(true);
    const un = planSolc([{ unit: "A.sol", text: sol("^0.8.0 || what") }], pinned); expect(!un.ok && un.abstain.code).toBe("pragma_unparsed");
  });
  it("settings become flags only where that solc has them", () => {
    const s = { solc: [], optimizer: true, optimizerRuns: 200, viaIr: true, evmVersion: "london", source: "foundry.toml" };
    expect(settingsArgs(s, "0.8.19")).toEqual({ args: ["--optimize", "--optimize-runs", "200", "--via-ir", "--evm-version", "london"], skipped: [] });
    expect(settingsArgs(s, "0.8.4").skipped).toEqual(["via_ir (solc 0.8.4 has no --via-ir)"]);
    expect(settingsArgs(s, "0.4.15").skipped).toHaveLength(2);
  });
});

// ------------------------------------------------------------------------------------------------ compile invocation (recording solc)
type Call = { bin: string; args: string[]; files: string[] };
const listFiles = (dir: string, root = dir): string[] => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? listFiles(p, root) : [relative(root, p)]; }).sort();
function fakeSolc(reply: (c: Call) => Partial<Exec>): Call[] {
  const calls: Call[] = [];
  registerToolHost({ execFixed: async (bin: string, args: readonly string[], opts: ExecOpts) => {
    const c = { bin, args: [...args], files: listFiles(opts.cwd) }; calls.push(c);
    return { exitCode: 0, signal: null, stdout: "", stderr: "", timedOut: false, spawnError: null, durationMs: 1, ...reply(c) };
  } });
  return calls;
}
const image: VerifiedTools = { ok: true, root: "/img", lockSha256: "0".repeat(64), slitherBin: "/img/slither", forgeBin: "/img/forge", solc: new Map([["0.8.6", "/img/solc-0.8.6"], ["0.8.19", "/img/solc-0.8.19"], ["0.8.33", "/img/solc-0.8.33"]]),
  manifest: [{ name: "solc", version: "0.8.6", sha256: "a".repeat(64), kind: "file", checksum_source: "x" }, { name: "solc", version: "0.8.19", sha256: "b".repeat(64), kind: "file", checksum_source: "x" }, { name: "solc", version: "0.8.33", sha256: "c".repeat(64), kind: "file", checksum_source: "x" }] };
const project = [F("hardhat.config.js", ""), F("contracts/Vault.sol", sol(">=0.8.0 <0.8.20", "contract Vault { function f() external {} }", ["@oz/contracts/Ownable.sol"])), F("node_modules/@oz/contracts/Ownable.sol", sol("^0.8.0", "contract Ownable {}")), F("contracts/Unrelated.sol", sol("^0.8.0")), F("README.md", "x")];
const ok = (key: string) => ({ stdout: JSON.stringify({ contracts: { [key]: { abi: [{ type: "function", name: "f", inputs: [], outputs: [], stateMutability: "nonpayable" }], bin: "6080" } } }) });
afterEach(() => registerToolHost(null));

describe("foundry/2 compileProject (recording solc stand-in)", () => {
  it("compiles ONLY the closure, with the inferred remapping, --allow-paths on the snapshot mount and the closure's solc", async () => {
    const calls = fakeSolc(() => ok("contracts/Vault.sol:Vault"));
    const r = await compileProject({ files: project, path: "contracts/Vault.sol", contract: "Vault", image });
    expect(r.ok).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.bin).toBe("/img/solc-0.8.19"); // highest pinned allowed by BOTH files' pragmas (0.8.33 is excluded by the target)
    expect(calls[0]!.args).toEqual(["@oz/contracts/=node_modules/@oz/contracts/", "--allow-paths", SANDBOX_SNAPSHOT, "--combined-json", "abi,bin", "contracts/Vault.sol"]);
    expect(calls[0]!.files).toEqual(["contracts/Vault.sol", "node_modules/@oz/contracts/Ownable.sol"]);
    if (r.ok) { expect(r.project.engine).toBe(FOUNDRY_ENGINE_2); expect(r.project.layout.kind).toBe("hardhat"); expect(r.project.closure.map((u) => u.unit)).toEqual(["contracts/Vault.sol", "node_modules/@oz/contracts/Ownable.sol"]); expect(r.bytecode).toBe("6080"); }
  });
  it("a compiler error is `compile_error` with the first error line; at most three solc versions are tried", async () => {
    const files = [F("contracts/A.sol", sol("^0.8.0", "contract A {}"))];
    const calls = fakeSolc(() => ({ exitCode: 1, stderr: "Warning: x\nTypeError: Undeclared identifier.\n --> contracts/A.sol:3:1:\n" }));
    const r = await compileProject({ files, path: "contracts/A.sol", contract: "A", image });
    expect(calls.map((c) => c.bin)).toEqual(["/img/solc-0.8.33", "/img/solc-0.8.19", "/img/solc-0.8.6"]);
    expect(!r.ok && r.abstain.code).toBe("compile_error"); expect(!r.ok && r.abstain.reason).toContain("TypeError: Undeclared identifier.");
  });
  it("`Stack too deep` is retried with the optimizer, then with via-IR where the solc has it, and recorded", async () => {
    const files = [F("contracts/A.sol", sol("0.8.19", "contract A {}"))];
    const calls = fakeSolc((c) => (c.args.includes("--via-ir") ? ok("contracts/A.sol:A") : { exitCode: 1, stderr: "CompilerError: Stack too deep. Try compiling with --via-ir\n" }));
    const r = await compileProject({ files, path: "contracts/A.sol", contract: "A", image });
    expect(calls.map((c) => c.args.filter((a) => a === "--optimize" || a === "--via-ir"))).toEqual([[], ["--optimize"], ["--optimize", "--via-ir"]]);
    expect(r.ok && r.project.stack_retry).toBe("optimize+via-ir");
    const old = [F("contracts/A.sol", sol("0.8.6", "contract A {}"))];
    const c2 = fakeSolc((c) => (c.args.includes("--optimize") ? ok("contracts/A.sol:A") : { exitCode: 1, stderr: "CompilerError: Stack too deep when compiling inline assembly\n" }));
    const r2 = await compileProject({ files: old, path: "contracts/A.sol", contract: "A", image });
    expect(c2).toHaveLength(2); expect(r2.ok && r2.project.stack_retry).toBe("optimize");
  });
  it("a contract the target does not declare is `contract_not_found`, listing what it declares", async () => {
    fakeSolc(() => ok("contracts/Vault.sol:Vault"));
    const r = await compileProject({ files: project, path: "contracts/Vault.sol", contract: "Nope", image });
    expect(!r.ok && r.abstain).toMatchObject({ code: "contract_not_found" }); expect(!r.ok && r.abstain.reason).toContain("Vault");
  });
  it("abstains before any tool run when the closure cannot be built or no pinned solc fits", async () => {
    const calls = fakeSolc(() => ok("x"));
    const a = await compileProject({ files: [F("contracts/A.sol", sol("^0.8.0", "", ["@missing/pkg/X.sol"]))], path: "contracts/A.sol", contract: "A", image });
    expect(!a.ok && a.abstain.code).toBe("import_unresolved");
    const b = await compileProject({ files: [F("contracts/A.sol", sol("0.8.13"))], path: "contracts/A.sol", contract: "A", image });
    expect(!b.ok && b.abstain.code).toBe("solc_not_pinned");
    expect(calls).toHaveLength(0);
  });
  it("a target that still links an external library abstains as library_link_required, not the author's input_invalid", async () => {
    const placeholder = `__$${"a".repeat(34)}$__`;
    fakeSolc(() => ({ stdout: JSON.stringify({ contracts: { "contracts/Vault.sol:Vault": { abi: [], bin: `6080${placeholder}00` } } }) }));
    const r = await runProjectReproduction({ files: project, anchor: { file: "contracts/Vault.sol", contract: "Vault", function: "f" }, cls: "access-control", image });
    expect(r).toMatchObject({ status: "abstained", reached: "author", abstention: { code: "library_link_required" } });
  });
  it("runProjectReproduction carries foundry/2's own abstention code, never old_solidity_not_compiled", async () => {
    fakeSolc(() => ok("x"));
    const r = await runProjectReproduction({ files: [F("contracts/A.sol", sol("0.8.13"))], anchor: { file: "contracts/A.sol", contract: "A", function: "f" }, cls: "access-control", image });
    expect(r).toMatchObject({ engine: FOUNDRY_ENGINE_2, status: "abstained", reached: "compile", abstention: { code: "solc_not_pinned" } });
    expect(r.compile && "failure" in r.compile && r.compile.failure.code).toBe("compile_failed");
  });
});
