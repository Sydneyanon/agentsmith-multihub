import { describe, expect, it } from "vitest";
import { signatureFindings } from "./signature.js";

// Development snippets for the candidate's own tests (not the frozen SK-signature-1 fixtures, which are run once, graded).
const run = (body: string, state = "") => signatureFindings([{ path: "S.sol", text: `pragma solidity ^0.8.20;\ncontract S {\n${state}\n${body}\n}` }]).findings.map((f) => f.mechanism);

describe("SK-signature-1 candidate", () => {
  it("replay: a verified signature with no nonce and no use record; silent with a nonce or a check-and-set record, and on view functions", () => {
    const st = "address public immutable boss; mapping(address=>uint) public nonce; mapping(bytes32=>bool) public done; mapping(address=>uint) public bal;";
    expect(run(`function grab(uint a, uint8 v, bytes32 r, bytes32 s) external { require(ecrecover(keccak256(abi.encode(msg.sender, a)), v, r, s) == boss); bal[msg.sender] += a; }`, st)).toEqual(["M-SIG-REPLAY"]);
    expect(run(`function grab(uint a, uint8 v, bytes32 r, bytes32 s) external { require(ecrecover(keccak256(abi.encode(msg.sender, a, nonce[msg.sender]++)), v, r, s) == boss); bal[msg.sender] += a; }`, st)).toEqual([]);
    expect(run(`function grab(uint a, bytes32 id, uint8 v, bytes32 r, bytes32 s) external { require(!done[id]); require(ecrecover(keccak256(abi.encode(id, a)), v, r, s) == boss); done[id] = true; bal[msg.sender] += a; }`, st)).toEqual([]);
    expect(run(`function check(bytes32 h, uint8 v, bytes32 r, bytes32 s) external view returns (bool) { return ecrecover(h, v, r, s) == boss; }`, st)).toEqual([]);
  });
  it("malleable: a use record keyed by the signature bytes with raw ecrecover; silent when keyed by the digest", () => {
    const st = "address public immutable boss; mapping(bytes32=>bool) public seen;";
    const f = (key: string) => `function go(bytes32 h, bytes calldata sig, uint8 v, bytes32 r, bytes32 s) external { require(ecrecover(h, v, r, s) == boss); bytes32 k = ${key}; require(!seen[k]); seen[k] = true; }`;
    expect(run(f("keccak256(sig)"), st)).toEqual(["M-SIG-MALLEABLE"]);
    expect(run(f("h"), st)).toEqual([]);
  });
  it("deadline: a signed approval with no expiry; silent with a deadline", () => {
    const st = "mapping(address=>mapping(address=>uint)) public allowed; mapping(address=>uint) public nonces;";
    const f = (dl: string) => `function approveBySig(address o, address sp, uint val${dl ? ", uint deadline" : ""}, uint8 v, bytes32 r, bytes32 s) external { ${dl} address w = ecrecover(keccak256(abi.encode(o, sp, val, nonces[o]++)), v, r, s); require(w != address(0) && w == o); allowed[o][sp] = val; }`;
    expect(run(f(""), st)).toEqual(["M-SIG-DEADLINE"]);
    expect(run(f("require(block.timestamp <= deadline);"), st)).toEqual([]);
  });
  it("zero: equality with a settable signer and no address(0) check; silent for an immutable signer or with the check", () => {
    const f = (decl: string, chk: string) => run(`function pay(bytes32 id, uint8 v, bytes32 r, bytes32 s) external { require(!paid[id]); address w = ecrecover(id, v, r, s); require(${chk}w == oracle); paid[id] = true; }`, `${decl}; mapping(bytes32=>bool) public paid;`);
    expect(f("address public oracle", "")).toEqual(["M-SIG-ZERO"]);
    expect(f("address public immutable oracle", "")).toEqual([]);
    expect(f("address public oracle", "w != address(0) && ")).toEqual([]);
  });
  it("domain: an immutable separator never rebuilt for a new chain id; silent when the chain id is compared", () => {
    const st = "bytes32 immutable DOMAIN_SEP; uint256 immutable CID; mapping(address=>uint) public nonces; mapping(address=>uint) public bal; constructor() { DOMAIN_SEP = keccak256(abi.encode(block.chainid, address(this))); CID = block.chainid; }";
    const body = (sep: string) => `function _sep() internal view returns (bytes32) { return ${sep}; } function move(address o, uint a, uint8 v, bytes32 r, bytes32 s) external { address w = ecrecover(keccak256(abi.encodePacked("\\x19\\x01", _sep(), keccak256(abi.encode(o, a, nonces[o]++)))), v, r, s); require(w != address(0) && w == o); bal[o] -= a; }`;
    expect(run(body("DOMAIN_SEP"), st)).toEqual(["M-SIG-DOMAIN"]);
    expect(run(body("block.chainid == CID ? DOMAIN_SEP : keccak256(abi.encode(block.chainid, address(this)))"), st)).toEqual([]);
  });
});
