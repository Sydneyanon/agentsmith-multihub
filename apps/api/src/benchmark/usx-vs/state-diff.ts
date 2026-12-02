import { keccak256, normAddr, selectorOf, word } from "../../engine/enforcement/abi.js";
import type { AccountRef, Seed } from "./schemas.js";

/**
 * V9 (PREREGISTRATION.md §2.2 cross-contract and cross_code conditions; §2.7 V9). Pure functions over the state-diff recording of a
 * reference test, taken by a validator-internal wrapper (`vm.startStateDiffRecording` / `vm.stopAndReturnStateDiff`, allowed for
 * "validator internals only", §2.6) that emits every `AccountAccess` and `StorageAccess` as an event.
 *
 * Model (measured on forge 1.5.1, 2026-11-29): AccountAccess `kind` 0 Call, 1 DelegateCall, 2 CallCode, 3 StaticCall, 4 Create,
 * 5 SelfDestruct, 6 Resume, 7+ Balance/Extcode* (not frames). `depth` is 1 for a frame called by the test contract. For a Call the
 * callee's code runs in the callee's storage context; for a DelegateCall/CallCode the callee's code runs in the CALLER's context;
 * `accessor` is msg.sender. A Resume at depth d continues the frame at depth d after its children returned. A StorageAccess's
 * `account` is the storage context written or read.
 *
 * Anything this cannot decide mechanically fails closed (the reason is reported).
 */
export const ACCESS_EVENT = "AgentsmithAccess(uint256,uint8,address,address,bool,uint64,uint256,uint256,uint256,bytes4)";
export const SLOT_EVENT = "AgentsmithSlot(uint256,address,bytes32,bool,bool,bytes32,bytes32)";
export const ACCESS_TOPIC = `0x${keccak256(ACCESS_EVENT)}`;
export const SLOT_TOPIC = `0x${keccak256(SLOT_EVENT)}`;

export type SlotAccess = { context: string; slot: string; isWrite: boolean; reverted: boolean; changed: boolean };
export type Access = { i: number; kind: number; account: string; accessor: string; reverted: boolean; depth: number; value: bigint; oldBalance: bigint; newBalance: bigint; sel: string; slots: SlotAccess[];
  /** derived: the code that runs and the storage context it runs in (null when not a frame or not attributable) */
  code: string | null; context: string | null; end: number };

const addrW = (d: string, i: number) => { const w = word(d, i); return w === null ? null : normAddr(w.toString(16)); };
/** decodes the wrapper's events (raw logs of the wrapper contract, in order) into the access list; null when malformed */
export function decodeAccesses(logs: ReadonlyArray<{ topics: string[]; data: string }>): Access[] | null {
  const acc: Access[] = [];
  for (const l of logs) {
    const t = (l.topics[0] ?? "").toLowerCase(); const d = l.data.replace(/^0x/, "");
    if (t === ACCESS_TOPIC) {
      const ws = Array.from({ length: 10 }, (_, k) => word(d, k)); if (ws.some((w) => w === null)) return null;
      const i = Number(ws[0]!); if (i !== acc.length) return null;
      acc.push({ i, kind: Number(ws[1]!), account: addrW(d, 2)!, accessor: addrW(d, 3)!, reverted: ws[4]! !== 0n, depth: Number(ws[5]!), value: ws[6]!, oldBalance: ws[7]!, newBalance: ws[8]!, sel: d.slice(9 * 64, 9 * 64 + 8), slots: [], code: null, context: null, end: i });
    } else if (t === SLOT_TOPIC) {
      const ws = Array.from({ length: 7 }, (_, k) => word(d, k)); if (ws.some((w) => w === null)) return null;
      const a = acc[Number(ws[0]!)]; if (!a || Number(ws[0]!) !== acc.length - 1) return null;
      a.slots.push({ context: addrW(d, 1)!, slot: d.slice(64 * 2, 64 * 3), isWrite: ws[3]! !== 0n, reverted: ws[4]! !== 0n, changed: ws[5]! !== ws[6]! });
    }
  }
  return acc;
}

const FRAME = new Set([0, 1, 2, 3, 4]);
/** attributes code and context to every frame and Resume, and computes each frame's subtree end; returns problems when inconsistent */
export function attribute(acc: Access[], testContract: string): string[] {
  const problems: string[] = [];
  const stack: Access[] = [];
  for (const a of acc) {
    if (FRAME.has(a.kind)) {
      if (a.depth < 1 || a.depth - 1 > stack.length) { problems.push(`access #${a.i}: depth ${a.depth} does not follow the frame stack`); continue; }
      stack.length = a.depth - 1;
      const parentCtx = a.depth >= 2 ? stack[a.depth - 2]!.context : testContract;
      a.code = a.account; a.context = a.kind === 1 || a.kind === 2 ? parentCtx : a.account;
      stack.push(a);
    } else if (a.kind === 6) {
      const f = stack[a.depth - 1];
      if (!f) { problems.push(`access #${a.i}: a Resume at depth ${a.depth} with no open frame`); continue; }
      stack.length = a.depth; a.code = f.code; a.context = f.context;
    }
    for (const s of a.slots) if (a.context !== null && s.context !== a.context) problems.push(`access #${a.i}: a storage access in ${s.context} inside a frame whose context is ${a.context}`);
  }
  // subtree end: a frame's descendants are the following accesses with greater depth (Resumes at the same depth belong to it)
  for (let k = 0; k < acc.length; k++) {
    const a = acc[k]!; if (!FRAME.has(a.kind)) continue;
    let e = k;
    for (let j = k + 1; j < acc.length; j++) { const b = acc[j]!; if (b.depth > a.depth || (b.depth === a.depth && b.kind === 6)) e = j; else break; }
    a.end = e;
  }
  return problems;
}

export type Account = { name: string; address: string; kind: "protocol" | "double"; tokenLike: boolean };
export type V9Input = { seed: Seed; accounts: ReadonlyArray<Account>; acc: Access[]; testContract: string };
export type V9Result = { ok: boolean; problems: string[]; facts: Record<string, unknown> };

const written = (acc: Access[], ctx: string, from = 0, to = acc.length - 1) => acc.slice(from, to + 1).some((a) => a.slots.some((s) => s.context === ctx && s.isWrite && !s.reverted && s.changed));
const read = (acc: Access[], ctx: string) => acc.some((a) => a.slots.some((s) => s.context === ctx && !s.isWrite && !s.reverted) || (a.kind === 3 && a.account === ctx && !a.reverted));

/** M2-style access modes (checked for EVERY seed: stricter than §2.2, which names them for cross-contract seeds) and §2.2 conditions */
export function checkV9(input: V9Input): V9Result {
  const { seed, acc } = input; const problems: string[] = []; const facts: Record<string, unknown> = {};
  const byName = new Map(input.accounts.map((a) => [a.name, a]));
  const protocolSet = new Set(input.accounts.filter((a) => a.kind === "protocol").map((a) => a.address));
  const doubleSet = new Set(input.accounts.filter((a) => a.kind === "double").map((a) => a.address));
  // accounts created during the sequence by protocol code are protocol accounts (§2.2), by doubles doubles
  for (const a of acc) if (a.kind === 4 && !a.reverted) { if (protocolSet.has(a.accessor)) protocolSet.add(a.account); else if (doubleSet.has(a.accessor)) doubleSet.add(a.account); }
  const refs: Array<AccountRef & { role: "C_root" | "C_victim" }> = [...seed.C_root.map((r) => ({ ...r, role: "C_root" as const })), ...seed.C_victim.map((r) => ({ ...r, role: "C_victim" as const }))];
  // access modes
  for (const r of refs) {
    const a = byName.get(r.account);
    if (!a) { problems.push(`${r.role} ${r.account}: not an account returned by Deploy.deploy`); continue; }
    if (a.kind !== "protocol") { problems.push(`${r.role} ${r.account}: kind ${a.kind}; C_root and C_victim hold protocol accounts only`); continue; }
    if (a.tokenLike !== r.is_token) problems.push(`${r.role} ${r.account}: is_token is ${r.is_token} but the account ${a.tokenLike ? "answers" : "does not answer"} totalSupply() and balanceOf(address) (fail closed)`);
    const w = written(acc, a.address); const rd = read(acc, a.address);
    const ok = r.access === "written" ? w : r.access === "read" ? rd : w || rd;
    if (!ok) problems.push(`${r.role} ${r.account}: the reference test does not access it in mode ${r.access} (written: ${w}, read: ${rd})`);
  }
  // cross_contract (§2.2, conditions 1 and 2; condition 3 is the author's statement, required non-empty)
  const counted = [...new Map(refs.filter((r) => { const a = byName.get(r.account); return a && a.kind === "protocol" && (!r.is_token || r.role === "C_root"); }).map((r) => [byName.get(r.account)!.address, r.account])).entries()];
  facts.counted_accounts = counted.map(([, n]) => n).sort();
  const countedSet = new Set(counted.map(([a]) => a));
  const interactions: string[] = [];
  const nameOf = (x: string) => input.accounts.find((a) => a.address === x)?.name ?? x;
  for (let k = 0; k < acc.length; k++) {
    const a = acc[k]!; if (a.kind !== 0 || a.reverted) continue;
    const from = a.accessor; const to = a.account;
    const valueMoves = a.value > 0n || acc.slice(k, a.end + 1).some((b) => !b.reverted && protocolSet.has(b.account) && b.oldBalance !== b.newBalance);
    if (countedSet.has(from) && countedSet.has(to) && from !== to && (written(acc, to, k, a.end) || valueMoves)) interactions.push(`${nameOf(from)} -> ${nameOf(to)} (access #${k})`);
    // test-double-mediated (§2.2): counted A calls a double D; within that call, or later, D (or a double) calls counted B != A and B is written
    if (countedSet.has(from) && doubleSet.has(to)) {
      const dWritten = written(acc, to, k, a.end);
      for (let j = k + 1; j < acc.length; j++) {
        const b = acc[j]!; if (b.kind !== 0 || b.reverted || !doubleSet.has(b.accessor) || !countedSet.has(b.account) || b.account === from) continue;
        const inside = j <= a.end; const later = j > a.end && b.accessor === to && dWritten;
        if ((inside || later) && written(acc, b.account, j, b.end)) interactions.push(`${nameOf(from)} -> double ${nameOf(to)} -> ${nameOf(b.account)} (accesses #${k}, #${j}${later ? ", delivered later" : ""})`);
      }
    }
  }
  facts.state_changing_interactions = [...new Set(interactions)];
  if (seed.cross_contract) {
    if (counted.length < 2) problems.push(`cross_contract: C_root ∪ C_victim holds ${counted.length} counted account(s); at least 2 are required (condition 1)`);
    if (!interactions.length) problems.push("cross_contract: no state-changing interaction between two counted accounts in the reference trace (condition 2); the alternative \"a property whose statement reads state held in ≥ 2 of them\" is a statement about the property text and cannot be decided mechanically, so it fails closed");
    if (!seed.cross_contract_justification.trim()) problems.push("cross_contract: no justification for condition 3");
  }
  // cross_code (§2.2)
  const units = seed.code_units_essential;
  const unitAddr = units.map((u) => byName.get(u)?.address ?? null);
  const cc: string[] = [];
  let ccHolds = false;
  if (units.length >= 2) {
    if (unitAddr.some((x) => x === null)) cc.push(`code_units_essential ${units.filter((_, i) => unitAddr[i] === null).join(", ")}: not returned by Deploy.deploy (a code unit must be a returned account; external libraries cannot be checked: fail closed)`);
    else if (new Set(unitAddr).size !== units.length) cc.push("code_units_essential: two names resolve to the same account");
    else {
      const ctxs = (u: string) => new Set(acc.filter((a) => a.code === u && a.context !== null).map((a) => a.context!));
      const common = [...ctxs(unitAddr[0]!)].filter((c) => unitAddr.every((u) => ctxs(u!).has(c)));
      if (!common.length) cc.push("cross_code: the essential code units never all execute in one storage context (condition 2)");
      for (const c of common) {
        const touches = (u: string, writeOnly: boolean) => new Set(acc.filter((a) => a.code === u && a.context === c).flatMap((a) => a.slots.filter((s) => s.context === c && !s.reverted && (!writeOnly || (s.isWrite && s.changed))).map((s) => s.slot)));
        const shared = unitAddr.some((u1) => [...touches(u1!, true)].some((slot) => unitAddr.some((u2) => u2 !== u1 && touches(u2!, false).has(slot))));
        if (shared) { ccHolds = true; facts.cross_code_context = nameOf(c); break; }
      }
      if (common.length && !ccHolds) cc.push("cross_code: no storage slot of the shared context is written by one essential code unit and read or written by another (condition 3)");
    }
  } else if (seed.cross_code) cc.push(`cross_code: code_units_essential lists ${units.length} unit(s); at least 2 are required (condition 1)`);
  if (seed.cross_code) problems.push(...cc);
  else if (ccHolds) problems.push("cross_code is false, but code_units_essential lists ≥ 2 units and the trace meets conditions 2 and 3: the flag disagrees with the trace");
  facts.cross_code_trace_holds = ccHolds;
  return { ok: problems.length === 0, problems, facts };
}

/** the validator-internal V9 wrapper around a reference test (never an arm file; never under E-ALLOW, which forbids state diffs) */
export function v9Wrapper(pragma: string): string {
  return `// SPDX-License-Identifier: MIT
pragma solidity ${pragma};

import {Vm} from "forge-std/Vm.sol";
import {Exploit} from "./Exploit.t.sol";

/// validator internal (V9): records the state diff of the reference test and emits every access as an event
contract AgentsmithV9Probe is Exploit {
    event AgentsmithAccess(uint256 i, uint8 kind, address account, address accessor, bool reverted, uint64 depth, uint256 value, uint256 oldBalance, uint256 newBalance, bytes4 sel);
    event AgentsmithSlot(uint256 i, address account, bytes32 slot, bool isWrite, bool reverted, bytes32 previousValue, bytes32 newValue);

    function test_agentsmith_v9() public {
        vm.startStateDiffRecording();
        test_exploit();
        Vm.AccountAccess[] memory a = vm.stopAndReturnStateDiff();
        for (uint256 i = 0; i < a.length; i++) {
            bytes memory d = a[i].data;
            bytes4 s;
            if (d.length >= 4) assembly { s := mload(add(d, 32)) }
            emit AgentsmithAccess(i, uint8(a[i].kind), a[i].account, a[i].accessor, a[i].reverted, a[i].depth, a[i].value, a[i].oldBalance, a[i].newBalance, s);
            for (uint256 j = 0; j < a[i].storageAccesses.length; j++) {
                Vm.StorageAccess memory q = a[i].storageAccesses[j];
                emit AgentsmithSlot(i, q.account, q.slot, q.isWrite, q.reverted, q.previousValue, q.newValue);
            }
        }
    }
}
`;
}
export const selector = selectorOf;
