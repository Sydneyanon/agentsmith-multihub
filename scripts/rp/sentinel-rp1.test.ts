import { describe, expect, it } from "vitest";
import { ASSERTION, FORBIDDEN, functionBody, testNames } from "./sentinel-rp1.js";

describe("RP-1 Sentinel static checks", () => {
  it("flags forbidden cheatcodes and allows ordinary ones", () => {
    for (const c of ["vm.store(a, s, v);", "vm.etch(a, code);", "vm.mockCall(a, d, r);", "vm.mockCallRevert(a, d, r);", "vm.ffi(cmd);", "vm.setEnv(k, v);", "vm.readFile(p);"]) expect(FORBIDDEN.test(c)).toBe(true);
    for (const c of ["vm.prank(a);", "vm.warp(1);", "deal(address(t), a, 1);", "vm.expectRevert();", "vm.roll(2);"]) expect(FORBIDDEN.test(c)).toBe(false);
  });
  it("finds test names and requires an assertion inside the listed test", () => {
    const src = "contract T { function setUp() public {} function test_drain() public { x(); assertEq(a, b); } function testRevertOnly() public { vm.expectRevert(); x(); } }";
    expect(testNames(src)).toEqual(["test_drain", "testRevertOnly"]);
    expect(ASSERTION.test(functionBody(src, "test_drain"))).toBe(true);
    expect(ASSERTION.test(functionBody(src, "testRevertOnly"))).toBe(false);
  });
});
