import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { uncheckedTokenReturnC1 } from "./unchecked-token-return-c1.js";
import { unboundedLoopC1 } from "./unbounded-loop-c1.js";

const ROOT = join(__dirname, "../../../../..");
const ctl = (p: string) => ({ path: p.split("/").pop()!, text: readFileSync(join(ROOT, p), "utf8") });
/** the function name each finding line falls in, from the control file's own text */
const fnAt = (text: string, line: number) => { const ls = text.split("\n"); for (let i = line - 1; i >= 0; i--) { const m = ls[i]!.match(/function\s+(\w+)/); if (m) return m[1]; } return "?"; };

describe("unchecked-call/token-return/c1 on its authored controls (eval/loop/controls/swc-104)", () => {
  const f = ctl("eval/loop/controls/swc-104/ReturnControls.sol"); const hits = uncheckedTokenReturnC1([f]).findings.map((x) => fnAt(f.text, x.line));
  it("flags every discarded token return and no checked or reverting call", () => {
    expect(hits.sort()).toEqual(["vulnerable_approve", "vulnerable_castTransfer", "vulnerable_inLoop", "vulnerable_transfer", "vulnerable_transferFrom"]);
  });
  it("leaves the one-argument ether transfer, this.transfer and the low-level calls to the active rule", () => {
    expect(hits.filter((h) => /ether|this|send|lowLevel|call/i.test(h!))).toEqual([]);
  });
  it("never throws on unparseable text", () => { expect(() => uncheckedTokenReturnC1([{ path: "x.sol", text: "contract {{{" }])).not.toThrow(); });
});

describe("liveness/unbounded-loop/c1 on its authored controls (development only; not registered)", () => {
  const f = ctl("eval/loop/controls/swc-128/LoopControls.sol"); const hits = new Set(unboundedLoopC1([f]).findings.map((x) => fnAt(f.text, x.line)));
  it("flags all seven storage-bounded loops and none of the caller-bounded ones", () => {
    expect([...hits].sort()).toEqual(["vulnerable_counter", "vulnerable_distribute", "vulnerable_removeHolder", "vulnerable_storageRef", "vulnerable_structArray", "vulnerable_totalView", "vulnerable_userDeposits"]);
  });
});
