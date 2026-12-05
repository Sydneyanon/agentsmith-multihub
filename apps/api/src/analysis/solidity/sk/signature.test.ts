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

  // Grok 0bd36050 #34 fixes a-e: generic Solidity patterns and OpenZeppelin text, written for these tests.
  it("a: verification is a call; comments, strings and recover declarations do not count", () => {
    const st = "mapping(address=>uint) public bal;";
    expect(run(`function f(uint a) external { /* ecrecover(h, v, r, s) */ bal[msg.sender] += a; } // uses ecrecover(`, st)).toEqual([]);
    expect(run(`function f(uint a) external { emit Log("ECDSA.recover(digest, sig)"); bal[msg.sender] += a; } event Log(string m);`, st)).toEqual([]);
    expect(run(`function recover(uint a) external { bal[msg.sender] += a; }`, st)).toEqual([]);
    expect(run(`function recover(uint a) external { bal[msg.sender] += a; }\nfunction f(bytes32 h, uint8 v, bytes32 r, bytes32 s) external { require(ecrecover(h, v, r, s) != address(0)); bal[msg.sender] += 1; }`, st)).toEqual(["M-SIG-REPLAY"]);
  });
  it("b: zero only on raw ecrecover or an unchecked tryRecover, and only when the recovered value is compared", () => {
    const st = "address public signer; mapping(bytes32=>bool) public used;";
    const g = (rec: string) => run(`function f(bytes32 h, bytes calldata sig) external { require(!used[h]); ${rec} used[h] = true; }`, st);
    expect(g("address w = ECDSA.recover(h, sig); require(w == signer);")).toEqual([]);
    expect(g("(address w, ) = ECDSA.tryRecover(h, sig); require(w == signer);")).toEqual(["M-SIG-ZERO"]);
    expect(g("(address w, ECDSA.RecoverError e) = ECDSA.tryRecover(h, sig); require(e == ECDSA.RecoverError.NoError && w == signer);")).toEqual([]);
    expect(g("address w = ecrecover(h, uint8(sig[64]), bytes32(sig[0:32]), bytes32(sig[32:64])); require(msg.sender == signer); require(w == msg.sender);")).toEqual([]);
    expect(g("require(ecrecover(h, uint8(sig[64]), bytes32(sig[0:32]), bytes32(sig[32:64])) == signer);")).toEqual(["M-SIG-ZERO"]);
  });
  it("c: domain only for an immutable built over block.chainid and used; OZ 4.x EIP712's cached chain id compare is the fix", () => {
    // OpenZeppelin Contracts 4.x EIP712 (draft-EIP712.sol / EIP712.sol, v4.4-v4.8), condensed
    const oz = (compare: boolean) => `
      bytes32 private immutable _CACHED_DOMAIN_SEPARATOR; uint256 private immutable _CACHED_CHAIN_ID; address private immutable _CACHED_THIS;
      bytes32 private immutable _HASHED_NAME; bytes32 private immutable _HASHED_VERSION; bytes32 private immutable _TYPE_HASH;
      mapping(address=>uint) public nonces; mapping(address=>uint) public bal;
      constructor() { _HASHED_NAME = keccak256(bytes("N")); _HASHED_VERSION = keccak256(bytes("1"));
        _TYPE_HASH = keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
        _CACHED_CHAIN_ID = block.chainid; _CACHED_DOMAIN_SEPARATOR = _buildDomainSeparator(_TYPE_HASH, _HASHED_NAME, _HASHED_VERSION); _CACHED_THIS = address(this); }
      function _domainSeparatorV4() internal view returns (bytes32) {
        ${compare ? "if (address(this) == _CACHED_THIS && block.chainid == _CACHED_CHAIN_ID) { return _CACHED_DOMAIN_SEPARATOR; } else { return _buildDomainSeparator(_TYPE_HASH, _HASHED_NAME, _HASHED_VERSION); }" : "return _CACHED_DOMAIN_SEPARATOR;"} }
      function _buildDomainSeparator(bytes32 typeHash, bytes32 nameHash, bytes32 versionHash) private view returns (bytes32) {
        return keccak256(abi.encode(typeHash, nameHash, versionHash, block.chainid, address(this))); }
      function _hashTypedDataV4(bytes32 structHash) internal view returns (bytes32) { return keccak256(abi.encodePacked("\\x19\\x01", _domainSeparatorV4(), structHash)); }
      function move(address o, uint a, uint8 v, bytes32 r, bytes32 s) external {
        address w = ecrecover(_hashTypedDataV4(keccak256(abi.encode(o, a, nonces[o]++))), v, r, s); require(w != address(0) && w == o); bal[o] -= a; }`;
    expect(run(oz(true))).toEqual([]);
    expect(run(oz(false))).toEqual(["M-SIG-DOMAIN"]);
    // named like a separator but not built over block.chainid: silent
    expect(run(`bytes32 immutable DOMAIN_SEPARATOR; mapping(address=>uint) public nonces; mapping(address=>uint) public bal; constructor() { DOMAIN_SEPARATOR = keccak256(abi.encode(address(this))); }
      function move(address o, uint a, uint8 v, bytes32 r, bytes32 s) external { address w = ecrecover(keccak256(abi.encodePacked(DOMAIN_SEPARATOR, o, a, nonces[o]++)), v, r, s); require(w != address(0) && w == o); bal[o] -= a; }`)).toEqual([]);
  });
  it("d: replay recognises nonce consumers by name", () => {
    const st = "address public immutable boss; mapping(address=>uint) public bal;";
    const f = (use: string) => run(`function grab(uint a, uint8 v, bytes32 r, bytes32 s) external { require(ecrecover(keccak256(abi.encode(msg.sender, a, ${use})), v, r, s) == boss); bal[msg.sender] += a; }`, st);
    expect(f("_useNonce(msg.sender)")).toEqual([]);
    expect(f("_useCheckedNonce(msg.sender, a)")).toEqual([]);
    expect(f("_consumeNonce(msg.sender)")).toEqual([]);
    expect(run(`function grab(uint a, uint8 v, bytes32 r, bytes32 s) external { require(ecrecover(keccak256(abi.encode(msg.sender, a, _nonces[msg.sender].current())), v, r, s) == boss); _nonces[msg.sender].increment(); bal[msg.sender] += a; }`, `${st} mapping(address=>Counters.Counter) private _nonces;`)).toEqual([]);
    expect(f("a")).toEqual(["M-SIG-REPLAY"]);
  });
  it("e: more expiry names; permission needs an account-keyed mapping or a delegate/operator assignment", () => {
    const st = "mapping(address=>mapping(address=>bool)) public operators; mapping(address=>uint) public nonces; uint public approvedTotal;";
    const f = (extra: string, write: string) => run(`function setBySig(address o, address op${extra}, uint8 v, bytes32 r, bytes32 s) external { address w = ecrecover(keccak256(abi.encode(o, op, nonces[o]++${extra ? ", t" : ""})), v, r, s); require(w != address(0) && w == o); ${write} }`, st);
    expect(f("", "operators[o][op] = true;")).toEqual(["M-SIG-DEADLINE"]);
    for (const name of ["ttl", "lifetime", "endTime", "validity", "timeout"]) expect(f(", uint t", `require(${name}(t)); operators[o][op] = true;`).filter((m) => m === "M-SIG-DEADLINE")).toEqual([]);
    expect(f("", "approvedTotal += 1;")).toEqual([]);
  });
  it("r1: a one-argument member .recover( that is not signature recovery does not count; the OZ using-ECDSA form does", () => {
    const st = "address public signer; mapping(address=>uint) public bal;";
    expect(run(`function f(address t, uint a) external { IRec(t).recover(msg.sender); bal[msg.sender] += a; }`, st)).toEqual([]);
    expect(run(`function f(bytes32 h, bytes calldata sig, uint a) external { require(h.recover(sig) == signer); bal[msg.sender] += a; }`, `using ECDSA for bytes32; ${st}`)).toEqual(["M-SIG-REPLAY"]);
    expect(run(`function f(bytes32 h, uint8 v, bytes32 r, bytes32 s, uint a) external { require(lib.recover(h, v, r, s) == signer); bal[msg.sender] += a; }`, st)).toEqual(["M-SIG-REPLAY"]);
  });
});
