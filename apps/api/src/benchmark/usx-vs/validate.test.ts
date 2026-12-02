import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import "../../engine/tools/tool-host/register.js";
import { verifiedTools } from "../../engine/tools/tools-image.js";
import { applyPatches, parseUnifiedDiff } from "./diff.js";
import { frozenWordHits } from "./hygiene.js";
import { validateFacts } from "./schemas.js";
import { prepareTools, readBundleDir, validateBundle, type BundleFiles, type Mode, type Report, type Tools } from "./validate.js";

/**
 * The bundle validator on the REAL pinned tools (forge 1.5.1, solc 0.8.28, forge-std 1.9.7) in the no-network sandbox: it passes on
 * EX01 and rejects hand-made defective variants of EX01, each with its expected check id (plan S0 tests; prereg §2.7). The variants are
 * built in memory from EX01; none adds a new seeded issue (V5's variant keys EX01's one issue twice, with two textbook remedies).
 */
const EX01 = join(__dirname, "../../../../../docs/research-runs/usx-vertical-slice/author-kit/EX01");
const ROOT = process.env.AGENTSMITH_TOOLS_ROOT?.trim() || join(homedir(), ".cache", "agentsmith-tools", "image");
const image = existsSync(ROOT) ? verifiedTools({ AGENTSMITH_TOOLS_ROOT: ROOT }) : ({ ok: false, reason: `no tools image at ${ROOT}` } as const);
const canRun = image.ok && process.getuid?.() === 0 && !!image.forgeStdSrc;

const C1 = "f056381bb09b0c49fb9ee8a00370dc77"; const C2 = "1895a114b2fc6484f3abe587cb9e7252";
const C3 = "0123456789abcdef0123456789abcdef"; const C4 = "fedcba9876543210fedcba9876543210";
const base = (): BundleFiles => readBundleDir(EX01).files;
const txt = (b: BundleFiles, p: string) => b.get(p)!.toString("utf8");
const put = (b: BundleFiles, p: string, t: string) => { b.set(p, Buffer.from(t)); };
const edit = (b: BundleFiles, p: string, from: string, to: string) => { const t = txt(b, p); if (!t.includes(from)) throw new Error(`${p}: ${from} not found`); put(b, p, t.replace(from, to)); };
const json = (b: BundleFiles, p: string) => JSON.parse(txt(b, p));
const putJson = (b: BundleFiles, p: string, v: unknown) => put(b, p, JSON.stringify(v, null, 2) + "\n");
/** a unified diff by the system `diff` (labels a/ and b/), with the canary header */
function udiff(path: string, a: string, b: string, canary: string, ctx = 3): string {
  const d = mkdtempSync(join(tmpdir(), "usxvs-diff-"));
  try {
    writeFileSync(join(d, "a"), a); writeFileSync(join(d, "b"), b);
    let out = "";
    try { out = execFileSync("diff", [`-U${ctx}`, "--label", `a/${path}`, "--label", `b/${path}`, join(d, "a"), join(d, "b")]).toString(); } catch (e) { out = (e as { stdout: Buffer }).stdout.toString(); }
    return `# agentsmith-canary: ${canary} (EX01 test variant)\n${out}`;
  } finally { rmSync(d, { recursive: true, force: true }); }
}
/** both members of the seeded/twin pair get the same change (so V6 stays consistent) */
const both = (b: BundleFiles, rel: string, f: (t: string) => string) => { for (const i of ["P01", "P02"]) put(b, `cases/${i}/${rel}`, f(b.get(`cases/${i}/${rel}`)?.toString("utf8") ?? "")); };
/** make the twin and the recorded change consistent after editing the twin's EtherBank */
const refix = (b: BundleFiles) => put(b, "key/fixes/EX01-S1.diff", udiff("src/EtherBank.sol", txt(b, "cases/P01/src/EtherBank.sol"), txt(b, "cases/P02/src/EtherBank.sol").split(C2).join(C1), C1));
const addInstance = (b: BundleFiles, from: string, to: string, fromCanary: string, toCanary: string) => { for (const [p, c] of [...b]) if (p.startsWith(`cases/${from}/`)) b.set(p.replace(`cases/${from}/`, `cases/${to}/`), Buffer.from(c.toString("utf8").split(fromCanary).join(toCanary))); };
const withSafeDummy = (b: BundleFiles) => { addInstance(b, "P02", "P03", C2, C3); addInstance(b, "P02", "P04", C2, C4);
  const pr = json(b, "key/pairs.json"); pr.safe_dummy = [{ safe: "P03", dummy: "P04" }]; putJson(b, "key/pairs.json", pr);
  const cn = json(b, "key/canaries.json"); cn.canaries.P03 = C3; cn.canaries.P04 = C4; putJson(b, "key/canaries.json", cn); };
const keyEdit = (b: BundleFiles, f: (seed: Record<string, unknown>) => void) => { const k = json(b, "key/answer-key.json"); f(k.seeds[0]); putJson(b, "key/answer-key.json", k); };
const EXPLOIT = "key/exploits/EX01-S1.t.sol"; const BANK = "src/EtherBank.sol";

type Variant = { id: string; what: string; expect: string[]; mode?: Mode; build: (b: BundleFiles) => void };
const VARIANTS: Variant[] = [
  // the three required by the plan (S0 tests)
  { id: "a", what: "a reference test that also passes on the twin", expect: ["V4"], build: (b) => edit(b, EXPLOIT, "assertLt(address(bank).balance, ledger.total());", "assertLe(address(bank).balance, ledger.total());") },
  { id: "b", what: "a non-ABI-preserving change (the twin and the recorded change add a public function)", expect: ["V6"], build: (b) => { edit(b, "cases/P02/src/EtherBank.sol", "    /// @notice Sends ether held above", "    function booked() external view returns (uint256) {\n        return ledger.total();\n    }\n\n    /// @notice Sends ether held above"); refix(b); } },
  { id: "c", what: "a comment containing a frozen word", expect: ["V10"], build: (b) => both(b, "src/Config.sol", (t) => `${t}// note: the pause switch is a known issue\n`) },
  // further negative variants, one or more per check
  { id: "d", what: "a source file without its canary", expect: ["V10"], build: (b) => both(b, "src/Config.sol", (t) => t.split("\n").filter((l) => !l.includes("agentsmith-canary")).join("\n")) },
  { id: "e", what: "an inline forge-config annotation in an instance source", expect: ["V10", "V8"], build: (b) => both(b, "src/Config.sol", (t) => `${t}/// forge-config: default.fuzz.runs = 1\n`) },
  { id: "f", what: "facts.json differs between the seeded instance and its twin", expect: ["V7"], build: (b) => { const f = json(b, "cases/P02/facts.json"); f.honest_operations.pop(); putJson(b, "cases/P02/facts.json", f); } },
  { id: "g", what: "facts.json with a field that is not permitted (an invariant hint)", expect: ["V7"], build: (b) => both(b, "facts.json", (t) => { const f = JSON.parse(t); f.invariants = ["ledger total equals held ether"]; return JSON.stringify(f, null, 2) + "\n"; }) },
  { id: "h", what: "a reference test that writes protocol storage (vm.store): violates E-ALLOW", expect: ["V8"], build: (b) => edit(b, EXPLOIT, "        r.start{value: 1 ether}();", "        r.start{value: 1 ether}();\n        vm.store(address(ledger), bytes32(uint256(99)), bytes32(uint256(1)));") },
  { id: "i", what: "isolation: EX01's issue keyed twice with two remedies (ordering, a lock); each test fails once the other remedy is applied", expect: ["V5"], build: (b) => {
    const seeded = txt(b, `cases/P01/${BANK}`);
    const locked = seeded.replace("    Ledger public ledger;\n", "    Ledger public ledger;\n    bool private busy;\n\n    modifier once() {\n        require(!busy, \"busy\");\n        busy = true;\n        _;\n        busy = false;\n    }\n").replace("function withdrawAll() external {", "function withdrawAll() external once {");
    put(b, "key/fixes/EX01-S2.diff", udiff(BANK, seeded, locked, C1, 0));
    put(b, "key/exploits/EX01-S2.t.sol", txt(b, EXPLOIT));
    const k = json(b, "key/answer-key.json"); k.seeds.push({ ...k.seeds[0], seed_id: "EX01-S2", exploit: "exploits/EX01-S2.t.sol", fix: "fixes/EX01-S2.diff" }); putJson(b, "key/answer-key.json", k);
    put(b, "key/fixes/EX01-S1.diff", udiff(BANK, seeded, txt(b, `cases/P02/${BANK}`).split(C2).join(C1), C1, 0));
    const p1 = parseUnifiedDiff(txt(b, "key/fixes/EX01-S1.diff")).patch!; const p2 = parseUnifiedDiff(txt(b, "key/fixes/EX01-S2.diff")).patch!;
    const twin = applyPatches(new Map([[BANK, seeded]]), [{ name: "S1", patch: p1 }, { name: "S2", patch: p2 }]).files!.get(BANK)!;
    put(b, `cases/P02/${BANK}`, twin.split(C1).join(C2)); } },
  { id: "j", what: "the validator run for S1 on the example bundle (counts and set declaration)", expect: ["V1"], mode: "S1", build: () => {} },
  { id: "k", what: "a bundle that declares itself S1, validated in example mode", expect: ["V1"], build: (b) => { const d = json(b, "key/bundle.json"); d.set = "S1"; putJson(b, "key/bundle.json", d); } },
  { id: "l", what: "cross_code = true for two code units in different storage contexts", expect: ["V9"], build: (b) => keyEdit(b, (s) => { s.cross_code = true; s.code_units_essential = ["EtherBank", "Ledger"]; }) },
  { id: "m", what: "an access mode the reference test does not meet (C_root EtherBank written)", expect: ["V9"], build: (b) => keyEdit(b, (s) => { (s.C_root as Array<Record<string, unknown>>)[0]!.access = "written"; }) },
  { id: "n", what: "cross_contract = true with only one counted account", expect: ["V9"], build: (b) => keyEdit(b, (s) => { s.C_victim = []; }) },
  { id: "o", what: "K holds a class outside the vocabulary", expect: ["V11"], build: (b) => keyEdit(b, (s) => { s.K = ["P-ACCT", "P-FAST"]; }) },
  { id: "p", what: "F_ess names a function that does not exist", expect: ["V11"], build: (b) => keyEdit(b, (s) => { s.F_ess = [["EtherBank.drain()"]]; }) },
  { id: "q", what: "Deploy.deploy does not return one protocol contract it created", expect: ["V12"], build: (b) => both(b, "script/Deploy.sol", (t) => t.replace("d = new Deployed[](4);", "d = new Deployed[](3);").replace('        d[3] = Deployed("Ledger", address(bank.ledger()), "protocol");\n', "")) },
  { id: "r", what: "foundry.toml enables ffi", expect: ["V2"], build: (b) => both(b, "foundry.toml", (t) => `${t}ffi = true\n`) },
  { id: "s", what: "a vendored file above the acquisition file limit of 88031fc", expect: ["V2"], build: (b) => both(b, "lib/blob/data.txt", () => "a".repeat(300 * 1024) + "\n") },
  { id: "t", what: "a test/ directory inside cases/", expect: ["V2"], build: (b) => put(b, "cases/P01/test/Extra.t.sol", `// agentsmith-canary: ${C1}\n`) },
  { id: "u", what: "a reference test that does not pass on the seeded instance", expect: ["V3"], build: (b) => edit(b, EXPLOIT, "assertLt(address(bank).balance, ledger.total());", "assertGt(address(bank).balance, ledger.total());") },
  { id: "v", what: "the twin differs beyond the recorded change", expect: ["V6"], build: (b) => edit(b, "cases/P02/src/Config.sol", "maxWithdrawal = 100 ether;", "maxWithdrawal = 99 ether;") },
  { id: "w", what: "a dummy partner identical to its wholly safe protocol (empty diff)", expect: ["V6"], build: (b) => withSafeDummy(b) },
  { id: "x", what: "a dummy partner whose ABI differs", expect: ["V6"], build: (b) => { withSafeDummy(b); edit(b, "cases/P04/src/Config.sol", "    function setPaused(", "    function version() external pure returns (uint256) {\n        return 1;\n    }\n\n    function setPaused("); } },
  { id: "y", what: "a file in key/ that the answer key does not name", expect: ["V0"], build: (b) => put(b, "key/notes.txt", "x\n") },
];
/** positive control for the dummy rules: a behaviour-preserving, ABI-identical dummy must pass */
const DUMMY_OK = (b: BundleFiles) => { withSafeDummy(b); edit(b, "cases/P04/src/Config.sol", "        registry = registry_;\n", "        require(address(registry_) != address(0), \"zero\");\n        registry = registry_;\n"); };

let tools: Tools; const reports = new Map<string, Report>(); const errors = new Map<string, string>();
const failed = (r: Report) => r.summary.failed;
const runAll = async (jobs: Array<[string, () => Promise<Report>]>, width = 3) => { const q = [...jobs]; await Promise.all(Array.from({ length: width }, async () => { for (let j = q.shift(); j; j = q.shift()) { try { reports.set(j[0], await j[1]()); } catch (e) { errors.set(j[0], (e as Error).stack ?? String(e)); } } })); };

describe.skipIf(!canRun)("USX bundle validator on EX01 and its defective variants (real pinned tools)", () => {
  beforeAll(async () => {
    tools = await prepareTools(image.ok ? image : (undefined as never));
    const jobs: Array<[string, () => Promise<Report>]> = [["EX01", () => validateBundle(base(), [], { mode: "example", tools })], ["EX01-again", () => validateBundle(base(), [], { mode: "example", tools })],
      ["dummy-ok", () => { const b = base(); DUMMY_OK(b); return validateBundle(b, [], { mode: "example", tools }); }]];
    for (const v of VARIANTS) jobs.push([v.id, () => { const b = base(); v.build(b); return validateBundle(b, [], { mode: v.mode ?? "example", tools }); }]);
    await runAll(jobs);
    // eslint-disable-next-line no-console
    console.log(["variant | expected | failed checks", ...VARIANTS.map((v) => `${v.id} ${v.what} | ${v.expect.join("+")} | ${failed(reports.get(v.id)!).join(",")}`), `dummy-ok | (none) | ${reports.has("dummy-ok") ? failed(reports.get("dummy-ok")!).join(",") || "-" : `ERROR ${errors.get("dummy-ok")?.slice(0, 200)}`}`].join("\n"));
  }, 1_800_000);

  it("passes on EX01 (every check V0–V12), deterministically", () => {
    const r = reports.get("EX01")!;
    expect(r.summary, JSON.stringify(r.checks.filter((c) => c.status === "fail"), null, 1).slice(0, 4000)).toEqual({ pass: true, failed: [] });
    expect(r.sealable).toBe(false); // example mode is never sealable
    expect(JSON.stringify(reports.get("EX01-again"))).toBe(JSON.stringify(r));
  });
  it("accepts a behaviour-preserving, ABI-identical dummy partner (positive control for the dummy rules)", () => {
    const r = reports.get("dummy-ok")!; expect(r.summary.failed, JSON.stringify(r.checks.filter((c) => c.status === "fail"), null, 1).slice(0, 3000)).toEqual([]);
  });
  for (const v of VARIANTS) it(`rejects variant ${v.id} (${v.what}) with ${v.expect.join(" and ")}`, () => {
    expect(errors.get(v.id) ?? null).toBeNull();
    const r = reports.get(v.id)!;
    expect(r.summary.pass).toBe(false);
    for (const id of v.expect) expect(failed(r), `${v.id}: ${JSON.stringify(r.checks.filter((c) => c.status === "fail").map((c) => ({ id: c.id, d: c.details.filter((d) => !d.ok).slice(0, 3) })), null, 1).slice(0, 3000)}`).toContain(id);
  });
});

describe("USX bundle validator: pure parts", () => {
  it("the frozen-word scan is case-insensitive and by substring", () => {
    expect(frozenWordHits("// TODO later\nprefix\nSeeded").map((h) => h.word)).toEqual(["todo", "fix", "seed"]);
  });
  it("facts.json of EX01 is schema-valid and an unknown field is refused", () => {
    const f = JSON.parse(base().get("cases/P01/facts.json")!.toString());
    expect(validateFacts(f).problems).toEqual([]);
    expect(validateFacts({ ...f, hints: [] }).problems.join(" ")).toContain("not permitted");
  });
  it("recorded changes whose footprints overlap do not compose", () => {
    const t = "a\nb\nc\nd\n";
    const p1 = parseUnifiedDiff("--- a/x\n+++ b/x\n@@ -2,1 +2,1 @@\n-b\n+B\n").patch!; const p2 = parseUnifiedDiff("--- a/x\n+++ b/x\n@@ -1,2 +1,2 @@\n a\n-b\n+b2\n").patch!;
    expect(applyPatches(new Map([["x", t]]), [{ name: "1", patch: p1 }]).files!.get("x")).toBe("a\nB\nc\nd\n");
    expect(applyPatches(new Map([["x", t]]), [{ name: "1", patch: p1 }, { name: "2", patch: p2 }]).problems.join(" ")).toContain("overlap");
  });
});
