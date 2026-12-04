import { readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { verifyToolsImage } from "../../engine/tools/tools-image.js";
import {
  allPass, autoLibRemappings, checkCompiler, checkDependencies, checkEnginesCanAnalyse, checkLicence, checkNotACopy, checkNotSeen, s7Remappings, candidateCodeIn, S1_ADMIN_RECORDS, SELECTION_VERSION, checkRealCode,
  codeLines, declaredScope, importGraph, inScopeProduction, licenceOfText, poolHalf, poolOrder, repositoryKey, searchNames, sha256Hex, slitherCompileCheck, spdxIds, type CheckResult, type Remap,
} from "./selection.js";

const ROOT = resolve(import.meta.dirname, "../../../../..");
/** Q-020: the only exemption from the split guard (no other file may be added; the regexes are unchanged) */
const GRANDFATHERED = { path: "scripts/brain-cycle/experiments.ts", sha256: "d0ddce832ab561ffc5c9ec2c7b96866305a09cc937d0c4fb423eb09b777765c0" } as const;
const PINNED = ["0.4.15", "0.4.26", "0.8.28", "0.8.30"];
/** a synthetic production contract of `n` code lines */
const contract = (name: string, n: number, head = "// SPDX-License-Identifier: MIT\npragma solidity ^0.8.20;\n") =>
  `${head}contract ${name} {\n${Array.from({ length: n }, (_, i) => `    uint256 public v${i};`).join("\n")}\n    function set(uint256 x) external { v0 = x; }\n}\n`;

describe("the split: poolHalf is the only place it is computed", () => {
  it("normalises scheme, host, .git, trailing slashes and case to one key and one half", () => {
    const forms = ["crytic/not-so-smart-contracts", "Crytic/Not-So-Smart-Contracts", "https://github.com/crytic/not-so-smart-contracts", "https://github.com/crytic/not-so-smart-contracts.git",
      "crytic/not-so-smart-contracts/", "github.com/CRYTIC/not-so-smart-contracts.git/", "  http://www.github.com/crytic/not-so-smart-contracts  "];
    for (const f of forms) expect(poolHalf(f)).toEqual({ key: "crytic/not-so-smart-contracts", half: "4", side: "development" });
  });
  it("fixed known-hash vectors (sha256 of the lowercase key)", () => {
    expect(sha256Hex("crytic/not-so-smart-contracts")).toBe("4930e7f925d78511af3f85a420501fcf0b9bcd7febfdfff4ba7c1c5a546046fc");
    expect(poolHalf("crytic/not-so-smart-contracts").half).toBe("4");
    expect(sha256Hex("sunweb3sec/defivulnlabs")).toBe("d473ef22170ded27d14e88533782b3deeaf28a176b430a17241a342003bb9180");
    expect(poolHalf("SunWeb3Sec/DeFiVulnLabs")).toEqual({ key: "sunweb3sec/defivulnlabs", half: "d", side: "reserved" });
    expect(poolHalf("smartbugs/smartbugs-curated").half).toBe("3");
  });
  it("refuses anything that is not exactly owner/repo", () => {
    for (const bad of ["", "crytic", "crytic/a/b", "https://gitlab.com/a/b", "a b/c", "../x", "owner/..", "/owner/repo", "owner//repo"]) expect(() => repositoryKey(bad), bad).toThrow(/owner\/repo|string/);
  });
  it("no other file computes a sha256 of a repository name for the split", () => {
    const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.name === "node_modules" || e.name.startsWith(".") ? []
      : e.isDirectory() ? files(join(d, e.name)) : /\.(ts|mts|mjs|js|sh|py)$/.test(e.name) ? [join(d, e.name)] : []);
    // a sha256 taken of a repository-name-like value, or the first hex digit taken of any sha256, or the shell equivalent
    const ofName = /(?:\.update|sha256Hex|sha256)\(\s*[\w.]*(?:repo|repository|fullName|full_name|owner|repositoryKey)\b/i;
    const firstDigit = /(?:digest\(\s*["']hex["']\s*\)|hexdigest\(\))\s*(?:\[0\]|\.charAt\(0\)|\.slice\(0,\s*1\)|\.substring\(0,\s*1\)|\[:1\])/;
    const shell = /sha256sum[^\n]*(?:cut -c ?1(?![-\d])|head -c ?1(?!\d))/;
    const offenders = ["apps", "scripts", "deploy", "db"].flatMap((d) => files(join(ROOT, d))).map((f) => relative(ROOT, f))
      .filter((f) => f !== "apps/api/src/brain/forge/selection.ts" && f !== "apps/api/src/brain/forge/selection.test.ts")
      .filter((f) => { const t = readFileSync(join(ROOT, f), "utf8"); return ofName.test(t) || firstDigit.test(t) || shell.test(t); })
      // Q-020 (TSK, 2026-12-05): exactly one grandfathered file, by path AND full sha256. The frozen stage 3-5 grader splits library ENTRY ids,
      // not repository names; it is pinned by scripts/brain-cycle/prereg/stage{3,4,5}-experiments-1.frozen.json. Any change to its bytes fails here again.
      .filter((f) => !(f === GRANDFATHERED.path && sha256Hex(readFileSync(join(ROOT, f))) === GRANDFATHERED.sha256));
    expect(offenders).toEqual([]);
    // the search does find the one place that computes it, and the usual ways of writing it elsewhere
    expect(firstDigit.test(readFileSync(join(ROOT, "apps/api/src/brain/forge/selection.ts"), "utf8"))).toBe(true);
    expect(ofName.test('createHash("sha256").update(fullName)')).toBe(true); expect(shell.test("printf %s \"$k\" | sha256sum | cut -c1")).toBe(true);
  });
});

describe("S1 amendment S1-1: administrative records that only name a candidate (owner approval 2026-12-03)", () => {
  const sol = [{ path: "src/Vault.sol", text: "// SPDX-License-Identifier: MIT\npragma solidity 0.8.33;\nimport {X} from \"./X.sol\";\ncontract Vault {\n  function sweep(address to) external onlyOwner { token.transfer(to, balance); }\n  return true;\n}\n" }];
  const lock = "deploy/tools/tools.lock.json";
  it("the exempt list is closed and exact; the version names the amendment; exposure.json, used.json and eval/ are not on it", () => {
    expect(S1_ADMIN_RECORDS).toEqual(["deploy/tools/tools.lock.json", "docs/proposals/tools-compilers-1.md", "docs/agentsmith-brain-execution-record.md"]);
    expect(S1_ADMIN_RECORDS.some((p) => p.startsWith("eval/"))).toBe(false);
      });
  it("candidateCodeIn finds a code line of the candidate in a record (whitespace ignored) and ignores pragma, import, comments and short lines", () => {
    expect(candidateCodeIn("needed for acme/vault: pragma solidity 0.8.33; return true;", sol)).toEqual([]);
    expect(candidateCodeIn("```\nfunction sweep(address to)   external onlyOwner {  token.transfer(to, balance); }\n```", sol)).toEqual(["function sweep(address to) external onlyOwner { token.transfer(to, balance); }"]);
  });
  it("a hit in a listed record with no candidate code is exempt and recorded with its sha256; S1 passes", () => {
    const r = checkNotSeen("acme/vault", { exposureText: "{}", used: { used: [] }, hits: [lock], admin: [{ path: lock, sha256: "ab".repeat(32), codeLines: [] }] });
    expect(r.pass).toBe(true); expect(r.reason).toContain(`exempt under amendment S1-1 (named only, no candidate code): ${lock} sha256 ${"ab".repeat(32)}`);
  });
  it("a listed record that carries candidate code is NOT exempt", () => {
    const r = checkNotSeen("acme/vault", { exposureText: "{}", used: { used: [] }, hits: [lock], admin: [{ path: lock, sha256: "00".repeat(32), codeLines: ["contract Vault {"] }] });
    expect(r.pass).toBe(false); expect(r.reason).toMatch(/carries 1 line\(s\) of the candidate's code/);
  });
  it("a file not on the list is never exempt, even with an admin entry claiming no code", () => {
    const r = checkNotSeen("acme/vault", { exposureText: "{}", used: { used: [] }, hits: ["docs/notes.md"], admin: [{ path: "docs/notes.md", sha256: "11".repeat(32), codeLines: [] }] });
    expect(r.pass).toBe(false); expect(r.reason).toMatch(/named in 1 file/);
  });
  it("exposure.json and used.json still fail regardless of the exemption", () => {
    const admin = [{ path: lock, sha256: "ab".repeat(32), codeLines: [] }];
    expect(checkNotSeen("acme/vault", { exposureText: "acme/vault", used: { used: [] }, hits: [lock], admin }).pass).toBe(false);
    expect(checkNotSeen("acme/vault", { exposureText: "{}", used: { used: [{ repository: "acme/vault" }] }, hits: [lock], admin }).pass).toBe(false);
  });
  it("the amendment changes nothing about the split: poolHalf is untouched", () => {
    expect(poolHalf("acme/vault")).toMatchObject({ half: "2", side: "development" }); // same value as before the amendment
  });
});

describe("S1 not seen", () => {
  const files = [{ path: "docs/a.md", text: "we used Acme/Vault-X once" }, { path: "eval/heldout2/x.md", text: "acme/vault-x" }, { path: "eval/dev-pool/pool.json", text: "acme/vault-x" }, { path: "b.ts", text: "nothing" }];
  it("passes when the name appears nowhere (sealed folders and the pool record are not searched)", () => {
    expect(searchNames(files, "other/vault-y")).toEqual([]);
    expect(checkNotSeen("other/vault-y", { exposureText: "{}", used: { used: [] }, hits: [] }).pass).toBe(true);
  });
  it("fails on a name in this repository, in exposure.json, or in used.json; the name without the organisation counts too", () => {
    expect(searchNames(files, "acme/vault-x")).toEqual(["docs/a.md"]);
    expect(searchNames([{ path: "c.md", text: "the vault-x code" }], "someone/vault-x")).toEqual(["c.md"]);
    expect(checkNotSeen("acme/vault-x", { exposureText: "{}", used: { used: [] }, hits: ["docs/a.md"] })).toMatchObject({ id: "S1", pass: false });
    expect(checkNotSeen("acme/vault-x", { exposureText: "corpus acme/vault-x@abc", used: { used: [] }, hits: [] }).reason).toMatch(/exposure\.json/);
    expect(checkNotSeen("acme/vault-x", { exposureText: "{}", used: { used: [{ repository: "https://github.com/Acme/Vault-X.git" }] }, hits: [] }).reason).toMatch(/used\.json/);
  });
});

describe("S2 not a copy", () => {
  const seen = [{ source: "seen/repo@1", digests: new Map([[sha256Hex("contract A {}"), "A.sol"]]) }];
  it("passes with no shared digest and a non-fork", () => {
    const r = checkNotACopy([{ path: "B.sol", sha256: sha256Hex("contract B {}") }], seen, { fork: false, parent: null, source: null, method: "test" });
    expect(r).toMatchObject({ id: "S2", pass: true }); expect(r.reason).toMatch(/not a fork/);
  });
  it("fails on a byte-identical file", () => {
    expect(checkNotACopy([{ path: "x/A.sol", sha256: sha256Hex("contract A {}") }], seen)).toMatchObject({ pass: false, reason: expect.stringMatching(/byte-identical.*seen\/repo@1:A\.sol/) });
  });
  it("fails on a fork, on an upstream in the reserved half, and on a seen upstream", () => {
    expect(checkNotACopy([], seen, { fork: true, parent: null, source: null, method: "test" }).reason).toMatch(/fork/);
    expect(checkNotACopy([], seen, { fork: false, parent: "SunWeb3Sec/DeFiVulnLabs", source: null, method: "test" }).reason).toMatch(/reserved half/);
    expect(checkNotACopy([], seen, { fork: false, parent: "crytic/not-so-smart-contracts", source: null, method: "test" }, (r) => repositoryKey(r) === "crytic/not-so-smart-contracts").reason).toMatch(/is seen/);
  });
});

describe("scope and S3 real contract code", () => {
  const tree = ["p/contracts/A.sol", "p/contracts/B.sol", "p/test/T.sol", "p/contracts/mocks/M.sol", "p/contracts/Out.sol"];
  it("reads the declared scope from scope.txt or the README scope section, stopping at out of scope", () => {
    expect(declaredScope(tree, null, "./p/contracts/A.sol\np/contracts/B.sol\nREADME.md\n")).toEqual({ paths: ["p/contracts/A.sol", "p/contracts/B.sol"], source: "scope.txt" });
    const readme = "# Details\nsee p/contracts/Out.sol\n# Audit scope\n- [p/contracts/A.sol](p/contracts/A.sol)\n- https://github.com/o/r/blob/main/p/contracts/B.sol\n### Files out of scope\n- p/contracts/Out.sol\n";
    expect(declaredScope(tree, readme, null)).toEqual({ paths: ["p/contracts/A.sol", "p/contracts/B.sol"], source: "README scope section" });
    expect(declaredScope(tree, "# nothing", null)).toBeNull();
  });
  it("passes with 5 production files and 500 lines; counts code lines only", () => {
    expect(codeLines("// c\n/* a\n b */\n\nx;\n  y; // z\n")).toBe(2);
    const fs = Array.from({ length: 5 }, (_, i) => ({ path: `src/C${i}.sol`, text: contract(`C${i}`, 100) }));
    expect(checkRealCode(fs, "all production files")).toMatchObject({ id: "S3", pass: true });
  });
  it("fails on test-only scope, too few files or too few lines", () => {
    const s = inScopeProduction(tree, null); expect(s.production).toEqual(["p/contracts/A.sol", "p/contracts/B.sol", "p/contracts/Out.sol"]); expect(s.excluded).toEqual({ test_directory: 1, mock: 1 });
    expect(checkRealCode([{ path: "a.sol", text: contract("A", 900) }], "x").pass).toBe(false);
    expect(checkRealCode(Array.from({ length: 6 }, (_, i) => ({ path: `C${i}.sol`, text: contract(`C${i}`, 10) })), "x").reason).toMatch(/at least 5 files and 500 lines/);
  });
});

describe("S4 dependencies", () => {
  const fsys: Record<string, string> = {
    "src/A.sol": 'import "./B.sol";\nimport {X} from "@oz/token/X.sol";\nimport "forge-std/Test.sol";\nimport "src/B.sol";\n',
    "src/B.sol": "contract B {}", "lib/openzeppelin-contracts/contracts/token/X.sol": 'import "./Y.sol";', "lib/forge-std/src/Test.sol": "", "src/C.sol": 'import "solmate/tokens/ERC20.sol";',
  };
  const read = (p: string) => fsys[p] ?? null; const exists = (p: string) => p in fsys;
  const declared: Remap[] = [{ context: null, prefix: "@oz/", target: "lib/openzeppelin-contracts/contracts/", source: "remappings.txt" }];
  const auto = autoLibRemappings(Object.keys(fsys));
  it("forge's automatic lib remappings", () => {
    expect(auto.map((r) => `${r.prefix}=${r.target}`)).toEqual(["forge-std/=lib/forge-std/src/", "openzeppelin-contracts/=lib/openzeppelin-contracts/"]);
  });
  it("passes when every import of an in-scope file resolves (relative, declared, automatic, project root)", () => {
    const g = importGraph(["src/A.sol"], read, exists, declared, auto);
    expect(g.unresolved).toEqual([]); expect(g.unresolvedTransitive).toEqual([{ file: "lib/openzeppelin-contracts/contracts/token/X.sol", import: "./Y.sol" }]);
    expect(g.closure).toEqual(["lib/forge-std/src/Test.sol", "lib/openzeppelin-contracts/contracts/token/X.sol", "src/A.sol", "src/B.sol"]);
    expect(checkDependencies(g, "test")).toMatchObject({ id: "S4", pass: true });
  });
  it("fails on an import nothing provides", () => {
    const g = importGraph(["src/C.sol"], read, exists, declared, auto);
    expect(checkDependencies(g, "test")).toMatchObject({ pass: false, reason: expect.stringMatching(/src\/C\.sol -> solmate/) });
  });
});

describe("S5 compiler", () => {
  it("passes when every pragma admits a pinned solc", () => {
    const r = checkCompiler([{ path: "a.sol", text: "pragma solidity ^0.8.20;" }, { path: "b.sol", text: "pragma solidity >=0.4.15 <0.5.0;" }], PINNED);
    expect(r).toMatchObject({ id: "S5", pass: true, versions: ["0.4.26", "0.8.30"] });
  });
  it("fails (lesson L10) when a pragma admits none, or has no pragma", () => {
    expect(checkCompiler([{ path: "a.sol", text: "pragma solidity 0.8.24;" }], PINNED)).toMatchObject({ pass: false, reason: expect.stringMatching(/no_pinned_solc.*L10|L10.*no_pinned_solc/) });
    expect(checkCompiler([{ path: "a.sol", text: "contract A {}" }], PINNED).reason).toMatch(/no_pragma/);
  });
});

describe("S6 licence", () => {
  it("reads SPDX expressions and LICENSE texts", () => {
    expect(spdxIds("(MIT OR Apache-2.0)")).toEqual(["MIT", "Apache-2.0"]); expect(spdxIds("GPL-3.0-or-later")).toEqual(["GPL-3.0"]);
    expect(licenceOfText("Business Source License 1.1\nLicensor: x")).toBe("BUSL-1.1"); expect(licenceOfText("MIT License\nPermission is hereby granted, free of charge, to any person")).toBe("MIT");
    expect(licenceOfText("All rights reserved.")).toBe("unrecognised");
  });
  it("passes on allowed SPDX identifiers, or a LICENSE file covering files without one", () => {
    expect(checkLicence([{ path: "a.sol", text: "// SPDX-License-Identifier: BUSL-1.1\n" }, { path: "b.sol", text: "// SPDX-License-Identifier: GPL-2.0-or-later\n" }], [])).toMatchObject({ id: "S6", pass: true });
    expect(checkLicence([{ path: "a.sol", text: "contract A {}" }], [{ path: "LICENSE", text: "Apache License, Version 2.0" }]).pass).toBe(true);
  });
  it("fails on UNLICENSED, on no licence at all, and on an unrecognised LICENSE", () => {
    expect(checkLicence([{ path: "a.sol", text: "// SPDX-License-Identifier: UNLICENSED\n" }], [])).toMatchObject({ pass: false, reason: expect.stringMatching(/UNLICENSED/) });
    expect(checkLicence([{ path: "a.sol", text: "contract A {}" }], []).pass).toBe(false);
    expect(checkLicence([{ path: "a.sol", text: "// SPDX-License-Identifier: MIT\n" }, { path: "b.sol", text: "x" }], []).pass).toBe(false);
    expect(checkLicence([{ path: "a.sol", text: "// SPDX-License-Identifier: MIT\n" }], [{ path: "LICENSE", text: "proprietary" }]).reason).toMatch(/unrecognised/);
  });
});

describe("S7 engines can analyse it (pass/fail only; no lead is kept)", () => {
  const good = [{ path: "src/A.sol", text: contract("A", 3) }];
  const ok = async () => ({ pass: true, reason: "compiled" }); const no = async () => ({ pass: false, reason: "compile_failed: x" });
  it("passes when the structural model builds and the compile check passes", async () => {
    expect(await checkEnginesCanAnalyse(good, [], [], ok)).toMatchObject({ id: "S7", pass: true });
  });
  it("fails on a compile failure, on a parse failure, and when Slither cannot be run", async () => {
    expect(await checkEnginesCanAnalyse(good, [], [], no)).toMatchObject({ pass: false, reason: "Slither: compile_failed: x" });
    expect((await checkEnginesCanAnalyse([{ path: "src/B.sol", text: "pragma solidity ^0.8.0;\ncontract B { function f( external { }\n" }], [], [], ok)).reason).toMatch(/structural analyzer/);
    expect(await checkEnginesCanAnalyse(good, [], [], null)).toMatchObject({ pass: false, reason: expect.stringMatching(/NOT RUN/) });
  });
  const root = process.env.AGENTSMITH_TOOLS_ROOT?.trim() || join(homedir(), ".cache", "agentsmith-tools", "image");
  const image = verifyToolsImage(root);
  it.skipIf(!image.ok)("with the verified tools image: real Slither compiles a good file and refuses a broken one (skipped without the image)", async () => {
    if (!image.ok) return;
    await import("../../engine/tools/tool-host/register.js"); // tests may start the pinned tools (run-tool.ts)
    const check = slitherCompileCheck(image, 120_000);
    expect(await check({ inScope: good, dependencies: [], remappings: [] })).toMatchObject({ pass: true });
    const bad = await check({ inScope: [{ path: "src/C.sol", text: "pragma solidity ^0.8.0;\ncontract C { function f() external { undefinedThing(); } }\n" }], dependencies: [], remappings: [] });
    expect(bad.pass).toBe(false);
  }, 300_000);
});

describe("order and selection", () => {
  it("orders by contest end, newest first, then name; selects only when S1 to S7 all pass", () => {
    expect(poolOrder([{ repository: "b/x", contest_end: "2026-07-01" }, { repository: "a/y", contest_end: "2026-07-01" }, { repository: "c/z", contest_end: "2026-08-01" }]).map((c) => c.repository)).toEqual(["c/z", "a/y", "b/x"]);
    const all: CheckResult[] = ["S1", "S2", "S3", "S4", "S5", "S6", "S7"].map((id) => ({ id: id as CheckResult["id"], pass: true, reason: "" }));
    expect(allPass(all)).toBe(true); expect(allPass(all.slice(0, 6))).toBe(false); expect(allPass([...all.slice(0, 6), { id: "S7", pass: false, reason: "" }])).toBe(false);
  });
});

describe("S7 remapping precedence (owner approval 2026-12-03)", () => {
  const d = (prefix: string, target: string, context: string | null = null) => ({ context, prefix, target, source: "remappings.txt" });
  const a = (prefix: string, target: string) => ({ context: null, prefix, target, source: "forge automatic (lib/)" });
  it("keeps every declared remapping, adds an automatic one only for a prefix nobody declared, and strips ./", () => {
    expect(s7Remappings([d("safe/", "lib/safe/contracts/")], [a("safe/", "lib/safe/src/"), a("solmate/", "lib/solmate/src/")])).toEqual(["safe/=lib/safe/contracts/", "solmate/=lib/solmate/src/"]);
    expect(s7Remappings([d("x/", "./lib/x/")], [])).toEqual(["x/=lib/x/"]);
  });
  it("a context-limited declaration does not hide the automatic remapping for other files", () => {
    expect(s7Remappings([d("safe/", "lib/safe/contracts/", "src/")], [a("safe/", "lib/safe/src/")])).toEqual(["src/:safe/=lib/safe/contracts/", "safe/=lib/safe/src/"]);
  });
  it("the selection version records the change", () => { expect(SELECTION_VERSION).toBe("dev-pool-selection/3"); });
});
