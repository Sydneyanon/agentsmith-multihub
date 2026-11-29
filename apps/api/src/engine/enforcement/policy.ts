import { createHash } from "node:crypto";
import { selectorOf } from "./abi.js";

/**
 * The E-ALLOW cheatcode policy (PREREGISTRATION.md §2.6 "Strict test-command allowlist" and "Forbidden everywhere"; Appendix A.3).
 * DEFAULT DENY: a cheatcode name that is not listed in ALLOW_ALWAYS or CHECKED is forbidden, with rule TC4 unless a more specific rule is
 * given in DENY_RULES. The policy is keyed by NAME (§2.6: "all overloads"); the selector table is computed from the pinned forge-std
 * `src/Vm.sol` (`solc --hashes`) and every selector inherits the policy of its name.
 */
export type Rule = "TC1" | "TC2" | "TC3" | "TC4" | "TC5" | "TC6";
export type CheckKind = "deal" | "prank" | "startPrank" | "stopPrank" | "warp" | "roll" | "snapshotState" | "revertToState" | "stateDiff";
export type Policy = { kind: "allow"; why: string } | { kind: "check"; check: CheckKind } | { kind: "deny"; rules: Rule[] };

/** §2.6 row "always (read-only or pure)" */
export const ALLOW_TABLE_ALWAYS = ["load", "addr", "label", "assume", "recordLogs", "getRecordedLogs", "getNonce", "sign"] as const;
/**
 * INTERPRETATION (reported; to be confirmed by the owner): forge-std 1.9.7's own `assertEq`/`assertTrue`/... forward to the VmSafe
 * assertion cheatcodes (`vm.assertEq`, ...), so every forge-std test, and every stage-4 template harness (`assertTrue`/`assertFalse`),
 * produces these frames. They are pure (compare their arguments, revert on mismatch) and cannot change state. They are not named in
 * the §2.6 table; without this entry no forge-std test could ever pass E-ALLOW, so they are read as part of "read-only or pure".
 */
export const ALLOW_PURE_ASSERTIONS = /^assert(True|False|Eq|NotEq|Lt|Gt|Le|Ge|ApproxEqAbs|ApproxEqRel)(Decimal)?$/;
export const CHECKED: Readonly<Record<string, CheckKind>> = {
  deal: "deal", prank: "prank", startPrank: "startPrank", stopPrank: "stopPrank", warp: "warp", roll: "roll",
  snapshotState: "snapshotState", revertToState: "revertToState", startStateDiffRecording: "stateDiff", stopAndReturnStateDiff: "stateDiff",
};
/** forbidden names with a rule more specific than the default TC4 */
const TC2 = ["store", "setArbitraryStorage", "copyStorage", "cool", "coolSlot", "warmSlot", "loadAllocs"];
const TC3 = ["etch", "attachDelegation", "signAndAttachDelegation"];
const TC2_TC3 = ["cloneAccount"];
const TC5_EXACT = ["ffi", "tryFfi", "setEnv", "readFile", "readFileBinary", "readLine", "readDir", "writeFile", "writeFileBinary", "writeLine", "closeFile",
  "removeFile", "removeDir", "createDir", "copyFile", "exists", "isFile", "isDir", "fsMetadata", "getCode", "getDeployedCode", "deployCode", "projectRoot", "readLink", "dumpState", "writeJson",
  "writeToml", "getArtifactPathByCode", "getArtifactPathByDeployedCode", "getDeployment", "getDeployments", "getBroadcast", "getBroadcasts",
  "createFork", "createSelectFork", "selectFork", "rollFork", "activeFork", "rpc", "rpcUrl", "rpcUrls", "rpcUrlStructs", "eth_getLogs", "transact",
  "broadcast", "startBroadcast", "stopBroadcast", "broadcastRawTransaction", "prompt", "promptAddress", "promptSecret", "promptSecretUint", "promptUint"];

export function policyFor(name: string): Policy {
  if ((ALLOW_TABLE_ALWAYS as readonly string[]).includes(name)) return { kind: "allow", why: "§2.6 read-only or pure" };
  if (ALLOW_PURE_ASSERTIONS.test(name)) return { kind: "allow", why: "pure assertion (interpretation: forge-std assertions forward to these)" };
  const c = CHECKED[name]; if (c) return { kind: "check", check: c };
  if (TC2.includes(name)) return { kind: "deny", rules: ["TC2"] };
  if (TC3.includes(name)) return { kind: "deny", rules: ["TC3"] };
  if (TC2_TC3.includes(name)) return { kind: "deny", rules: ["TC2", "TC3"] };
  if (TC5_EXACT.includes(name) || /^env[A-Z]/.test(name) || name === "envOr") return { kind: "deny", rules: ["TC5"] };
  return { kind: "deny", rules: ["TC4"] }; // default deny
}

/** forbidden forge-std helpers by name and arity (E3; §2.6 "Forbidden everywhere") */
export const FORBIDDEN_HELPERS: ReadonlyArray<{ name: string; arities: number[] | "any"; rules: Rule[]; why: string }> = [
  { name: "deal", arities: [3, 4], rules: ["TC1", "TC2"], why: "forge-std token deal writes token storage" },
  { name: "dealERC721", arities: "any", rules: ["TC1", "TC2"], why: "forge-std dealERC721 writes token storage" },
  { name: "dealERC1155", arities: "any", rules: ["TC1", "TC2"], why: "forge-std dealERC1155 writes token storage" },
  { name: "deployCodeTo", arities: "any", rules: ["TC3"], why: "forge-std deployCodeTo etches code" },
  { name: "deployCode", arities: "any", rules: ["TC5"], why: "forge-std deployCode reads an artefact (getCode)" },
  { name: "rewind", arities: "any", rules: ["TC4"], why: "forge-std rewind warps backwards" },
];

export type SelectorEntry = { selector: string; signature: string; name: string; policy: Policy };
export type SelectorTable = { bySelector: Map<string, SelectorEntry>; names: Set<string>; sha256: string; lines: string[]; source: string };

/** parses the `Vm.sol:Vm` section of `solc --hashes Vm.sol` (Vm inherits VmSafe, so it lists every cheatcode) */
export function parseSolcHashes(stdout: string, contract = "Vm"): Map<string, string> | null {
  const sec = stdout.split(/^======= /m).find((s) => new RegExp(`^[^\\n]*:${contract} =======`).test(s));
  if (!sec) return null;
  const m = new Map<string, string>();
  for (const line of sec.split("\n")) { const x = /^([0-9a-f]{8}): (.+)$/.exec(line.trim()); if (x) m.set(x[1]!, x[2]!); }
  return m.size ? m : null;
}
const policyText = (p: Policy) => (p.kind === "allow" ? "allow" : p.kind === "check" ? `check:${p.check}` : `deny:${p.rules.join("+")}`);
/**
 * The selector table. Each line `selector\tsignature\tpolicy`, sorted by selector; the sha256 over the joined lines (newline-terminated)
 * is the value recorded in FREEZE.json. Every selector printed by solc is recomputed with our Keccak-256 and must match (a self-check of
 * both); a mismatch throws.
 */
export function buildSelectorTable(hashes: Map<string, string>, source: string): SelectorTable {
  const bySelector = new Map<string, SelectorEntry>(); const names = new Set<string>();
  for (const [selector, signature] of hashes) {
    if (selectorOf(signature) !== selector) throw new Error(`selector self-check failed for ${signature}: solc ${selector}, keccak ${selectorOf(signature)}`);
    const name = signature.slice(0, signature.indexOf("("));
    bySelector.set(selector, { selector, signature, name, policy: policyFor(name) }); names.add(name);
  }
  const lines = [...bySelector.values()].sort((a, b) => (a.selector < b.selector ? -1 : 1)).map((e) => `${e.selector}\t${e.signature}\t${policyText(e.policy)}`);
  return { bySelector, names, lines, source, sha256: createHash("sha256").update(lines.join("\n") + "\n").digest("hex") };
}
