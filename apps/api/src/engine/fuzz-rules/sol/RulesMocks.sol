// SPDX-License-Identifier: MIT
pragma solidity >=0.6.12 <0.9.0;

// RULES-1 harness support (written for AgentSmith; no third-party code). Shared by every generated harness.
// Compatible with solc 0.6.12 .. 0.8.x: no custom errors, no `unchecked`, no `immutable`, no `type(uint256).max`.
// Mocks are deployed by the harness constructor; the fuzzers call only the harness (no --all-contracts), so the open
// `mint` functions below are reachable only through the harness.

contract RulesMockERC20 {
    string public name;
    string public symbol;
    uint8 public decimals = 18;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    constructor(string memory n) public { name = n; symbol = n; }

    function mint(address to, uint256 a) external { totalSupply += a; balanceOf[to] += a; }
    function approve(address s, uint256 a) external returns (bool) { allowance[msg.sender][s] = a; return true; }
    function transfer(address to, uint256 a) external returns (bool) { _move(msg.sender, to, a); return true; }
    function transferFrom(address f, address to, uint256 a) external returns (bool) {
        _beforePull(f);
        uint256 al = allowance[f][msg.sender];
        require(al >= a, "RulesMockERC20: allowance");
        if (al != ~uint256(0)) allowance[f][msg.sender] = al - a;
        _move(f, to, a);
        return true;
    }
    function _move(address f, address to, uint256 a) internal {
        require(balanceOf[f] >= a, "RulesMockERC20: balance");
        balanceOf[f] -= a;
        balanceOf[to] += a;
    }
    function _beforePull(address) internal virtual {}
}

interface IRulesHooked { function onRulesHook() external; }

/// An ERC777-like token: before tokens leave an account that opted in, it calls that account back (tokensToSend-style).
contract RulesHookToken is RulesMockERC20 {
    mapping(address => bool) public hooked;
    constructor() public RulesMockERC20("HOOK") {}
    function setHooked(address a, bool on) external { hooked[a] = on; }
    function _beforePull(address from) internal override { if (hooked[from]) IRulesHooked(from).onRulesHook(); }
}

/// A price source nobody in the campaign can move: fixed fair price 1e18 (1 tokenA = 1 tokenB).
contract RulesMockFeed {
    uint256 public price;
    constructor(uint256 p) public { price = p; }
    function latestAnswer() external view returns (int256) { return int256(price); }
    function getPrice() external view returns (uint256) { return price; }
    function decimals() external pure returns (uint8) { return 18; }
}

/// A constant-product pool with no fee. Anyone can swap any amount, so its spot price is movable within one transaction.
/// Value at the fair price (1:1) never leaves the pool through swaps: a round trip returns at most what went in.
contract RulesMockPair {
    address public token0;
    address public token1;
    uint112 internal r0;
    uint112 internal r1;

    constructor(address a, address b) public { token0 = a; token1 = b; }

    function getReserves() external view returns (uint112, uint112, uint32) { return (r0, r1, 0); }
    function sync() public {
        r0 = uint112(RulesMockERC20(token0).balanceOf(address(this)));
        r1 = uint112(RulesMockERC20(token1).balanceOf(address(this)));
    }
    /// pulls `amountIn` of `tokenIn` from the caller, pays the constant-product output (rounded down) to `to`
    function swapExactIn(address tokenIn, uint256 amountIn, uint256 minOut, address to) external returns (uint256 out) {
        require(tokenIn == token0 || tokenIn == token1, "RulesMockPair: token");
        bool zeroIn = tokenIn == token0;
        uint256 rin = zeroIn ? r0 : r1;
        uint256 rout = zeroIn ? r1 : r0;
        require(amountIn > 0 && rin > 0 && rout > 0, "RulesMockPair: empty");
        require(RulesMockERC20(tokenIn).transferFrom(msg.sender, address(this), amountIn), "RulesMockPair: pull");
        out = (amountIn * rout) / (rin + amountIn);
        require(out >= minOut && out > 0, "RulesMockPair: slippage");
        require(RulesMockERC20(zeroIn ? token1 : token0).transfer(to, out), "RulesMockPair: push");
        sync();
    }
    /// quote with the current reserves (what a naive protocol would read as "the price")
    function getAmountOut(address tokenIn, uint256 amountIn) external view returns (uint256) {
        bool zeroIn = tokenIn == token0;
        uint256 rin = zeroIn ? r0 : r1;
        uint256 rout = zeroIn ? r1 : r0;
        return (amountIn * rout) / (rin + amountIn);
    }
}

/// An attacker-made counterparty: answers ANY call with `ret` in the first four words, accepts ETH and tokens.
contract RulesFakeCounterparty {
    uint256 public ret;
    function setRet(uint256 r) external { ret = r; }
    receive() external payable {}
    fallback() external payable {
        uint256 r = ret;
        assembly {
            mstore(0, r)
            mstore(32, r)
            mstore(64, r)
            mstore(96, r)
            return(0, 128)
        }
    }
}

/// A user account the harness drives (attacker, victim or stranger). It forwards calls, can re-enter a configured call from any
/// callback it receives (ETH, ERC777-like hook, ERC721/1155 receive), and can record a view read inside that callback.
contract RulesActor {
    address internal boss;
    address internal reTarget;
    bytes internal reData;
    uint256 internal reLeft;
    address internal obsTarget;
    bytes internal obsData;
    uint256[] internal observed;

    constructor() public { boss = msg.sender; }

    modifier onlyBoss() { require(msg.sender == boss, "RulesActor: boss"); _; }

    function exec(address to, bytes calldata data, uint256 value) external onlyBoss returns (bool ok, bytes memory ret) {
        (ok, ret) = to.call{value: value}(data);
    }
    function setReentry(address to, bytes calldata data, uint256 times) external onlyBoss { reTarget = to; reData = data; reLeft = times; }
    function setObserver(address to, bytes calldata data) external onlyBoss { obsTarget = to; obsData = data; delete observed; }
    function clearObserver() external onlyBoss { obsTarget = address(0); delete observed; }
    function observedCount() external view returns (uint256) { return observed.length; }
    function observedAt(uint256 i) external view returns (uint256) { return observed[i]; }

    function _onCallback() internal {
        if (obsTarget != address(0)) {
            (bool s, bytes memory r) = obsTarget.staticcall(obsData);
            if (s && r.length >= 32) observed.push(abi.decode(r, (uint256)));
        }
        if (reLeft > 0) {
            reLeft -= 1;
            (bool s2, ) = reTarget.call(reData);
            s2;
        }
    }

    receive() external payable { _onCallback(); }
    function onRulesHook() external { _onCallback(); }
    function onERC721Received(address, address, uint256, bytes calldata) external returns (bytes4) { _onCallback(); return 0x150b7a02; }
    function onERC1155Received(address, address, uint256, uint256, bytes calldata) external returns (bytes4) { _onCallback(); return 0xf23a6e61; }
}

/// Base of every generated harness: the mocks, three actors, the fuzz-argument helpers and the low-level call helpers.
abstract contract RulesBase {
    RulesMockERC20 internal tokenA;
    RulesMockERC20 internal tokenB;
    RulesHookToken internal hookToken;
    RulesMockFeed internal feed;
    RulesMockPair internal pair;
    RulesFakeCounterparty internal fake;
    RulesActor internal attacker;
    RulesActor internal victim;
    RulesActor internal stranger;
    address internal target;
    /// set by an action whose post-condition failed; the rule's property reads it
    bool internal violated;

    uint256 internal constant FUND = 1e30;      // tokens each funded actor starts with
    uint256 internal constant LIQ = 1e24;       // liquidity seeded into the pair and the target
    uint256 internal constant ETH_FUND = 1000 ether;

    function _boot() internal {
        tokenA = new RulesMockERC20("A");
        tokenB = new RulesMockERC20("B");
        hookToken = new RulesHookToken();
        feed = new RulesMockFeed(1e18);
        pair = new RulesMockPair(address(tokenA), address(tokenB));
        tokenA.mint(address(pair), LIQ);
        tokenB.mint(address(pair), LIQ);
        pair.sync();
        fake = new RulesFakeCounterparty();
        attacker = new RulesActor();
        victim = new RulesActor();
        stranger = new RulesActor();
    }

    /// attacker and victim get tokens (and ETH if the harness holds some) and approve the target and the pair; the stranger gets nothing
    function _fund() internal {
        _fundOne(attacker);
        _fundOne(victim);
        tokenA.mint(address(this), FUND);
        tokenB.mint(address(this), FUND);
        tokenA.approve(target, ~uint256(0));
        tokenB.approve(target, ~uint256(0));
    }
    function _fundOne(RulesActor a) internal {
        tokenA.mint(address(a), FUND);
        tokenB.mint(address(a), FUND);
        hookToken.mint(address(a), FUND);
        a.exec(address(tokenA), abi.encodeWithSignature("approve(address,uint256)", target, ~uint256(0)), 0);
        a.exec(address(tokenB), abi.encodeWithSignature("approve(address,uint256)", target, ~uint256(0)), 0);
        a.exec(address(hookToken), abi.encodeWithSignature("approve(address,uint256)", target, ~uint256(0)), 0);
        a.exec(address(tokenA), abi.encodeWithSignature("approve(address,uint256)", address(pair), ~uint256(0)), 0);
        a.exec(address(tokenB), abi.encodeWithSignature("approve(address,uint256)", address(pair), ~uint256(0)), 0);
        if (address(this).balance >= 3 * ETH_FUND) {
            (bool s, ) = address(a).call{value: ETH_FUND}("");
            s;
        }
    }

    // ---- fuzz-argument helpers ----
    /// 1 .. 1e25, spread over orders of magnitude so that 1 wei and huge amounts are both common
    function _amt(uint256 x) internal pure returns (uint256) { return (x % 10 + 1) * 10 ** ((x / 10) % 25); }
    function _addr(uint256 x) internal view returns (address) {
        uint256 i = x % 9;
        if (i == 0) return address(attacker);
        if (i == 1) return address(victim);
        if (i == 2) return address(stranger);
        if (i == 3) return target;
        if (i == 4) return address(tokenA);
        if (i == 5) return address(tokenB);
        if (i == 6) return address(fake);
        if (i == 7) return address(pair);
        return address(this);
    }
    function _int(uint256 x) internal pure returns (int256) { int256 v = int256(_amt(x >> 1)); return (x & 1) == 1 ? -v : v; }
    function _bytes(uint256 x) internal view returns (bytes memory) {
        uint256 i = x % 8;
        uint256 a = _amt(x >> 8);
        if (i == 0) return "";
        if (i == 1) return abi.encode(address(victim), address(tokenA));
        if (i == 2) return abi.encode(address(tokenA), address(victim));
        if (i == 3) return abi.encode(address(victim));
        if (i == 4) return abi.encodeWithSignature("transferFrom(address,address,uint256)", address(victim), address(attacker), a);
        if (i == 5) return abi.encodeWithSignature("transfer(address,uint256)", address(attacker), a);
        if (i == 6) return abi.encodeWithSignature("approve(address,uint256)", address(attacker), ~uint256(0));
        return abi.encode(address(victim), address(tokenA), a);
    }
    function _uarr(uint256 x) internal pure returns (uint256[] memory r) {
        uint256 v = x >> 2;
        uint256 m = x % 4;
        if (m == 0) { r = new uint256[](1); r[0] = v % 16; }
        else if (m == 1) { r = new uint256[](2); r[0] = v % 16; r[1] = v % 16; }        // duplicate id
        else if (m == 2) { r = new uint256[](2); r[0] = v % 16; r[1] = (v >> 4) % 16; }
        else { r = new uint256[](1); r[0] = _amt(v); }
    }
    function _aarr(uint256 x) internal view returns (address[] memory r) {
        if (x % 2 == 0) { r = new address[](1); r[0] = _addr(x >> 1); }
        else { r = new address[](2); r[0] = _addr(x >> 1); r[1] = _addr(x >> 1); }
    }
    function _actor(uint256 x) internal view returns (RulesActor) { return x % 2 == 0 ? attacker : victim; }

    // ---- reads ----
    function _viewU(address t, bytes memory data) internal view returns (bool ok, uint256 v) {
        (bool s, bytes memory r) = t.staticcall(data);
        if (s && r.length >= 32) return (true, abi.decode(r, (uint256)));
        return (false, 0);
    }
    function _viewRaw(address t, bytes memory data) internal view returns (bool ok, bytes32 h) {
        (bool s, bytes memory r) = t.staticcall(data);
        return (s, keccak256(r));
    }
    /// hash of (success, returndata) of a static call to the target: compares privileged getters across calls
    function _vh(bytes memory data) internal view returns (bytes32) {
        (bool s, bytes memory r) = target.staticcall(data);
        return keccak256(abi.encodePacked(s, r));
    }
    function _balA(address who) internal view returns (uint256) { return tokenA.balanceOf(who); }
    function _balB(address who) internal view returns (uint256) { return tokenB.balanceOf(who); }
    function _balAB(address who) internal view returns (uint256) { return tokenA.balanceOf(who) + tokenB.balanceOf(who); }

    /// attacker swaps on the pair (moves the spot price); used by the price rules
    function _swapPair(bool aForB, uint256 x) internal {
        attacker.exec(address(pair), abi.encodeWithSignature("swapExactIn(address,uint256,uint256,address)", aForB ? address(tokenA) : address(tokenB), _amt(x), uint256(0), address(attacker)), 0);
    }
}
