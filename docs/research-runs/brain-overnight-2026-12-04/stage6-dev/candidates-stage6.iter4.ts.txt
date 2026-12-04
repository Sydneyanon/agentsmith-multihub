/**
 * Stage 6 DEVELOPMENT candidates (overnight 2026-12-04). MEASUREMENT ONLY: not registered in registry.ts, never evidence, never promoted by
 * any result. They exist because the investigation of the 35 versions no engine flagged (overnight/unflagged-dev18.json) found two
 * Foundry gaps on the Library development half:
 *
 *   T-ARITH@1c  arithmetic   B1: nothing reproduces an attacker inflating its own balance through wrap-around; the frozen T-OVF-WRAP@1 only
 *                            runs on a lead and no engine produces arithmetic leads.
 *   T-RAND@2c   randomness   T-RAND@1c bets only 1 / 0.1 / 0.01 ether, so games with an exact small stake (EtherLotto: 10 wei) never accept
 *                            a bet; it also only varies the block 8 times. T-RAND@2c widens the stakes and the block/timestamp contexts.
 *
 * Both reuse the Stage 5 harness conventions (original creation bytecode, constructor policy, realistic block, revert-to-state controls,
 * two forge runs that must agree). The Stage 5 file is frozen and is not modified; T-RAND@1c stays as registered.
 */
import { CHEATCODE_ALLOW, FUNDING_WEI } from "./registry.js";
import { cheatcodesUsed, type AbiEntry } from "./template-author.js";
import type { ForgeResult } from "./derive.js";
import { ctorArgs, MAX_ANCHORS, observeS5, REALISTIC_BLOCK } from "./candidates-stage5.js";

export const STAGE6_CANDIDATES = {
  "T-ARITH@1c": {
    class: "arithmetic",
    oracle: "O-INFLATE@1c: after one attacker call with a wrapping input, a storage word keyed by the attacker (mapping slots 0..15) holds >= 2^255 and differs from every input value the attacker passed (a wrap credited it, the input did not)",
    preconditions: "constructor inputs covered by CTOR_POLICY; a non-view anchor whose inputs are uint256 (all set to the same value V) and/or address (the attacker, then a third party: dev iteration 2, after sb-arithmetic-token showed a self-transfer cancels its own wrap); V in {1, 2, 2^255, 2^256-1, (2^256-1)/1e18+1}",
    vulnerable: "an unchecked subtraction or addition on the attacker's own entry wraps to an impossible balance",
    fixed: "checked arithmetic (SafeMath, solc >= 0.8 outside unchecked) reverts every wrapping call: weakens",
    controls: "C-PRE: no attacker-keyed word is >= 2^255 before the call; C-ZERO: the same anchor with V = 0 does not produce one (else oracle_fires_in_control); a wrap in a plain slot (0..15) without an attacker-keyed credit is reported as mechanism_without_impact, never as support",
  },
  "T-RAND@2c": {
    class: "bad-randomness",
    oracle: "O-RAND@1c (unchanged): an attacker contract that reverts every losing bet ends with more ether than it started with",
    preconditions: "as T-RAND@1c, with stakes {1 wei, 10 wei, 100 wei, 1 gwei, 0.01, 0.1, 1 ether} (the first the contract accepts is the bet) and 32 block contexts (number +1..+32, timestamp +13 s each, prevrandao per context); every probe call forwards capped gas (dev iteration 3: a 0.4 assert burns all forwarded gas, sb-time-manipulation-ether-lotto)",
    vulnerable: "as T-RAND@1c", fixed: "as T-RAND@1c", controls: "a constant-guess plain bet is run in all 32 contexts independently of the attack (dev iteration 2); if it wins in every one the oracle is not evidence",
  },
} as const;
export type CandidateId6 = keyof typeof STAGE6_CANDIDATES;
export const STAGE6_CHEATCODES = [...CHEATCODE_ALLOW, "roll", "warp", "prevrandao"] as const;
export const RAND2_STAKES = ["1", "10", "100", "1 gwei", "0.01 ether", "0.1 ether", "1 ether"] as const;
export const RAND2_CONTEXTS = 32;
export const ARITH_VALUES = ["1", "2", "2**255", "type(uint256).max", "type(uint256).max / 1e18 + 1"] as const;

const isPayable = (e: AbiEntry) => e.stateMutability === "payable" || e.payable === true;
const isView = (e: AbiEntry) => e.stateMutability === "view" || e.stateMutability === "pure" || e.constant === true;
const SAFE = /^[A-Za-z_][A-Za-z0-9_]{0,100}$/;
const sig = (e: AbiEntry) => `${e.name}(${(e.inputs ?? []).map((i) => i.type).join(",")})`;
const sel = (e: AbiEntry) => `bytes4(keccak256("${sig(e)}"))`;
const intOf = (t: string) => /^(u?int)(\d{0,3})$/.exec(t);
const functions = (abi: readonly AbiEntry[]) => abi.filter((e) => e.type === "function" && e.name && SAFE.test(e.name));
const ctorPayable = (abi: readonly AbiEntry[]) => { const c = abi.find((e) => e.type === "constructor"); return !!c && isPayable(c); };

export type Anchor6 = { anchor: string; key: string };
export type Authored6 = { ok: true; content: string; anchors: Anchor6[]; observations: string[]; capped: number } | { ok: false; code: "abstained"; reason: string };
export type Derived6 = { key: string; anchor: string; outcome: "supports" | "weakens" | "inconclusive"; code: string; observations: Record<string, boolean | null> };

const HELPERS = `contract Plain {
    receive() external payable {}
    function act(address t, bytes calldata d, uint256 v) external returns (bool ok) { (ok, ) = t.call{value: v, gas: 1_000_000}(d); }
}
contract Guesser {
    receive() external payable {}
    function bet(address t, bytes calldata d, uint256 v) external {
        uint256 b = address(this).balance;
        (bool ok, ) = t.call{value: v, gas: 1_000_000}(d);
        require(ok && address(this).balance > b, "lost");
    }
    function play(address t, bytes[] calldata ds, uint256 v) external returns (bool won) {
        for (uint256 i = 0; i < ds.length && !won; i++) { try this.bet{gas: 1_500_000}(t, ds[i], v) { won = true; } catch {} }
    }
}
`;
const BASE6 = (bytecode: string, payableCtor: boolean, args: string) => `    bytes internal constant CODE = hex"${bytecode}";
    address internal constant DEPLOYER = address(uint160(0xD0D0));
    address internal constant ATTACKER = address(uint160(0xA77AC));
    address internal constant HONEST = address(uint160(0x4011E5));
    function _fund() internal { vm.roll(${REALISTIC_BLOCK.number}); vm.warp(${REALISTIC_BLOCK.timestamp}); vm.deal(DEPLOYER, ${FUNDING_WEI}); vm.deal(ATTACKER, ${FUNDING_WEI}); vm.deal(HONEST, ${FUNDING_WEI}); }
    function _create(uint256 v) internal returns (address t) { bytes memory c = ${args ? `abi.encodePacked(CODE, ${args})` : "CODE"}; vm.prank(DEPLOYER); assembly { t := create(v, add(c, 0x20), mload(c)) } if (t.code.length == 0) t = address(0); }
    function _deploy() internal returns (address t) { t = _create(0);${payableCtor ? " if (t == address(0)) t = _create(1 ether);" : ""} }
    function _call(address from, address t, bytes memory d, uint256 v) internal returns (bool ok) { if (from.balance < v) return false; vm.prank(from); (ok, ) = t.call{value: v, gas: 3_000_000}(d); }   // capped: a 0.4 assert/throw burns all forwarded gas
    function _try(address from, address t, bytes memory d, uint256 v) internal returns (bool ok) { uint256 s = vm.snapshotState(); ok = _call(from, t, d, v); vm.revertToState(s); }
`;
const tests = (keys: readonly string[], obs: readonly string[]) => keys.flatMap((k) => obs.map((o) => `    function test_${k}_${o}_yes() public { assertTrue(_o_${k}().${o}); }
    function test_${k}_${o}_no() public { assertFalse(_o_${k}().${o}); }`)).join("\n");

export function authorStage6(id: CandidateId6, input: { file: string; contract: string; abi: AbiEntry[]; bytecode: string; compiler: string }): Authored6 {
  if (!/^[0-9a-f]+$/.test(input.bytecode) || input.bytecode.length < 2) return { ok: false, code: "abstained", reason: "no creation bytecode (abstract contract, interface or library)" };
  const args = ctorArgs(input.abi); if (args === null) return { ok: false, code: "abstained", reason: "the constructor takes a parameter type outside the policy (address, integer, bool)" };
  const fns = functions(input.abi); const count = new Map<string, number>(); for (const f of fns) count.set(f.name!, (count.get(f.name!) ?? 0) + 1);
  const single = (f: AbiEntry) => count.get(f.name!) === 1;
  const anchors: Anchor6[] = []; let obs: string[] = []; let body = ""; let total = 0;
  if (id === "T-ARITH@1c") {
    const ok = (f: AbiEntry) => !isView(f) && single(f) && (f.inputs ?? []).some((i) => i.type === "uint256") && (f.inputs ?? []).every((i) => i.type === "uint256" || i.type === "address");
    const outs = fns.filter(ok);
    if (!outs.length) return { ok: false, code: "abstained", reason: "no non-view function whose inputs are uint256 (and address) only" };
    obs = ["deployed", "preHuge", "accepted", "zeroHuge", "inflated", "wrapped"]; total = outs.length;
    body = `    function _attackerHuge(address t, uint256 v) internal view returns (bool h) { for (uint256 i = 0; i < 16; i++) { uint256 x = uint256(vm.load(t, keccak256(abi.encode(ATTACKER, i)))); if (x >= 2**255 && x != v) h = true; } }
    function _plainHuge(address t) internal view returns (uint256 n) { for (uint256 i = 0; i < 16; i++) if (uint256(vm.load(t, bytes32(i))) >= 2**255) n++; }
` + outs.slice(0, MAX_ANCHORS).map((a, k) => {
      anchors.push({ anchor: sig(a), key: `k${k}` });
      const call = (v: string) => `abi.encodeWithSelector(${sel(a)}${(a.inputs ?? []).length ? ", " + (a.inputs ?? []).map((i) => (i.type === "address" ? "who" : `uint256(${v})`)).join(", ") : ""})`;
      return `    function _an${k}(uint256 v, address who) internal pure returns (bytes memory) { return ${call("v")}; }
    function _o_k${k}() internal returns (Obs memory o) {
        _fund();
        address t = _deploy(); if (t == address(0)) return o; o.deployed = true;
        o.preHuge = _attackerHuge(t, type(uint256).max - 7);                                              // C-PRE
        { uint256 s = vm.snapshotState(); if (_call(ATTACKER, t, _an${k}(0, HONEST), 0)) o.zeroHuge = _attackerHuge(t, 0); vm.revertToState(s); }   // C-ZERO
        uint256[5] memory vs = [uint256(${ARITH_VALUES.join("), uint256(")})];
        uint256 p0 = _plainHuge(t);
        address[2] memory who = [ATTACKER, HONEST];                                                        // address inputs: the attacker itself, then a third party
        for (uint256 w = 0; w < 2; w++) for (uint256 j = 0; j < 5; j++) {
            uint256 s = vm.snapshotState();
            if (_call(ATTACKER, t, _an${k}(vs[j], who[w]), 0)) { o.accepted = true; if (_attackerHuge(t, vs[j])) o.inflated = true; if (_plainHuge(t) > p0) o.wrapped = true; }
            vm.revertToState(s);
        }
    }`;
    }).join("\n");
  } else {
    const outs = fns.filter((f) => isPayable(f) && single(f) && ((f.inputs ?? []).length === 0 || ((f.inputs ?? []).length === 1 && (f.inputs![0]!.type === "bool" || !!intOf(f.inputs![0]!.type)))));
    if (!outs.length) return { ok: false, code: "abstained", reason: "no payable function with no input or one integer or bool input (a bet)" };
    obs = ["deployed", "accepted", "won", "allWin"]; total = outs.length;
    const nS = RAND2_STAKES.length;
    body = outs.slice(0, MAX_ANCHORS).map((a, k) => {
      anchors.push({ anchor: sig(a), key: `k${k}` });
      const t0 = (a.inputs ?? [])[0]?.type; const u = t0 ? intOf(t0) : null;
      const guess = !t0 ? "abi.encodeWithSelector(SEL)" : t0 === "bool" ? "abi.encodeWithSelector(SEL, g % 2 == 1)" : `abi.encodeWithSelector(SEL, ${u![1]}${u![2] || "256"}(${u![1] === "int" ? "int256(g)" : "g"}))`;
      const n = !t0 ? 1 : t0 === "bool" ? 2 : 256;
      return `    function _bets${k}() internal pure returns (bytes[] memory ds) { bytes4 SEL = ${sel(a)}; ds = new bytes[](${n}); for (uint256 g = 0; g < ${n}; g++) ds[g] = ${guess}; }
    function _o_k${k}() internal returns (Obs memory o) {
        _fund();
        address t = _deploy(); if (t == address(0)) return o; o.deployed = true;
        uint256[${nS}] memory st = [uint256(${RAND2_STAKES.join("), uint256(")})];
        bytes[] memory ds = _bets${k}();
        bool[${nS}] memory okS; uint256 v0 = 0;                                                            // every stake the contract accepts (iteration 4: not only the smallest)
        for (uint256 j = 0; j < ${nS}; j++) { okS[j] = _try(HONEST, t, ds[0], st[j]); if (okS[j] && v0 == 0) v0 = st[j]; }
        o.accepted = v0 > 0;
        for (uint256 j = 0; j < ${nS}; j++) if (okS[j]) { _call(HONEST, t, ds[ds.length - 1], st[j]); _call(HONEST, t, ds[0], st[j]); }   // an honest player funds the pot at each accepted stake
        o.allWin = _ctl${k}(t, ds, okS, st); o.won = _atk${k}(t, ds, okS, st);
    }
    function _ctl${k}(address t, bytes[] memory ds, bool[${nS}] memory okS, uint256[${nS}] memory st) internal returns (bool) {   // control over ALL contexts, independent of the attack
        uint256 constantWins = 0; uint256 n0 = block.number; uint256 ts0 = block.timestamp;
        for (uint256 c = 0; c < ${RAND2_CONTEXTS}; c++) {
            uint256 s = vm.snapshotState(); vm.roll(n0 + c + 1); vm.warp(ts0 + 13 * (c + 1)); vm.prevrandao(keccak256(abi.encode(c)));
            if (_ctlWin${k}(t, ds[0], okS, st)) constantWins++;
            vm.revertToState(s);
        }
        return constantWins == ${RAND2_CONTEXTS};
    }
    function _ctlWin${k}(address t, bytes memory d, bool[${nS}] memory okS, uint256[${nS}] memory st) internal returns (bool w) {
        for (uint256 j = 0; j < ${nS} && !w; j++) if (okS[j]) { uint256 s2 = vm.snapshotState(); Plain p = new Plain(); vm.deal(address(p), 5 ether); uint256 pb = address(p).balance; w = p.act(t, d, st[j]) && address(p).balance > pb; vm.revertToState(s2); }
    }
    function _atk${k}(address t, bytes[] memory ds, bool[${nS}] memory okS, uint256[${nS}] memory st) internal returns (bool won) {
        uint256 n0 = block.number; uint256 ts0 = block.timestamp;
        for (uint256 c = 0; c < ${RAND2_CONTEXTS} && !won; c++) {
            vm.roll(n0 + c + 1); vm.warp(ts0 + 13 * (c + 1)); vm.prevrandao(keccak256(abi.encode(c)));
            Guesser x = new Guesser(); vm.deal(address(x), 5 ether); uint256 b0 = address(x).balance;
            for (uint256 j = 0; j < ${nS} && !won; j++) if (okS[j]) { uint256 s3 = vm.snapshotState(); won = x.play(t, ds, st[j]) && address(x).balance > b0; if (!won) vm.revertToState(s3); }
        }
    }`;
    }).join("\n");
  }
  const name = `S6_${id.replace(/[^A-Za-z0-9]/g, "_")}`;
  const content = `// SPDX-License-Identifier: UNLICENSED
// CANDIDATE ${id} (Stage 6 development, MEASUREMENT ONLY, not registered, never evidence). Target: ${input.file}:${input.contract}, ORIGINAL creation bytecode (${input.compiler}).
pragma solidity 0.8.28;
import {Test} from "forge-std/Test.sol";

${HELPERS}
contract ${name} is Test {
${BASE6(input.bytecode, ctorPayable(input.abi), args)}    struct Obs { ${obs.map((o) => `bool ${o};`).join(" ")} }
${body}
${tests(anchors.map((a) => a.key), obs)}
}
`;
  const bad = cheatcodesUsed(content).filter((c) => !(STAGE6_CHEATCODES as readonly string[]).includes(c));
  if (bad.length) return { ok: false, code: "abstained", reason: `cheatcodes outside the allow-list: ${bad.join(", ")}` };
  return { ok: true, content, anchors, observations: obs, capped: Math.max(0, total - anchors.length) };
}

export function deriveS6(id: CandidateId6, a: Anchor6, run1: readonly ForgeResult[], run2: readonly ForgeResult[], names: readonly string[], toolsVerified: boolean): Derived6 {
  const o = observeS5(run1, a.key, names); const o2 = observeS5(run2, a.key, names);
  const r = (outcome: Derived6["outcome"], code: string): Derived6 => ({ key: a.key, anchor: a.anchor, outcome: outcome === "supports" && !toolsVerified ? "inconclusive" : outcome, code: outcome === "supports" && !toolsVerified ? "tool_unverified" : code, observations: o });
  if (JSON.stringify(o) !== JSON.stringify(o2)) return r("inconclusive", "non_deterministic");
  if (o["deployed"] !== true || names.some((n) => o[n] === null)) return r("inconclusive", "harness_failed");
  if (id === "T-ARITH@1c") {
    if (o["preHuge"] || o["zeroHuge"]) return r("inconclusive", "oracle_fires_in_control");
    if (!o["accepted"]) return r("weakens", "mechanism_rejected_by_contract");
    if (o["inflated"]) return r("supports", "oracle_fired");
    if (o["wrapped"]) return r("inconclusive", "mechanism_without_impact");
    return r("weakens", "consequence_not_demonstrated");
  }
  if (!o["accepted"]) return r("inconclusive", "attack_not_executed");
  if (o["allWin"]) return r("inconclusive", "oracle_fires_in_control");
  return o["won"] ? r("supports", "oracle_fired") : r("weakens", "consequence_not_demonstrated");
}
