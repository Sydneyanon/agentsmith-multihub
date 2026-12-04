// SPDX-License-Identifier: MIT
// Authored controls for LX-0005 (liveness/unbounded-loop/c1, SWC-128). Written on 2026-12-04 before the DAppSCAN development results were seen.
// Functions named harmless_* loop a number of times that the caller chooses or that is fixed, so no other user can make them run out of gas.
// Functions named vulnerable_* loop over storage that any user can grow, so enough entries block the call for everyone.
pragma solidity ^0.8.0;

contract LoopControls {
    address[] public holders;
    uint256[] public amounts;
    mapping(address => uint256[]) public deposits;
    uint256 public userCount;
    mapping(uint256 => address) public userAt;
    uint256 public constant MAX = 10;
    uint256[10] public fixedSlots;
    struct Pool { address[] stakers; uint256 total; }
    Pool public pool;

    function join() external { holders.push(msg.sender); amounts.push(0); deposits[msg.sender].push(block.number); userAt[userCount++] = msg.sender; pool.stakers.push(msg.sender); }

    // ---- harmless: caller-chosen or fixed bounds
    function harmless_batchTransfer(address[] calldata to, uint256[] calldata v) external {
        for (uint256 i = 0; i < to.length; i++) { amounts[0] += v[i]; to[i]; }
    }
    function harmless_memoryArray(uint256 n) external pure returns (uint256 s) {
        uint256[] memory xs = new uint256[](n);
        for (uint256 i = 0; i < xs.length; i++) s += xs[i];
    }
    function harmless_constantBound() external {
        for (uint256 i = 0; i < MAX; i++) amounts[0] += i;
    }
    function harmless_literalBound() external {
        for (uint256 i = 0; i < 5; i++) amounts[0] += i;
    }
    function harmless_paramBound(uint256 n) external {
        require(n <= 50, "too many");
        for (uint256 i = 0; i < n; i++) amounts[0] += i;
    }
    function harmless_fixedArray() external view returns (uint256 s) {
        for (uint256 i = 0; i < fixedSlots.length; i++) s += fixedSlots[i];
    }
    function harmless_paginated(uint256 start, uint256 count) external view returns (uint256 s) {
        for (uint256 i = start; i < start + count; i++) s += amounts[i];
    }
    function harmless_whileParam(uint256 n) external pure returns (uint256 r) {
        while (n > 0) { r += n; n /= 2; }
    }
    function harmless_bitLoop(uint256 x) external pure returns (uint256 bits) {
        for (; x != 0; x >>= 1) bits += x & 1;
    }
    function harmless_memoryCopy(address[] memory list) public pure returns (uint256 c) {
        for (uint256 i = 0; i < list.length; i++) if (list[i] != address(0)) c++;
    }
    function harmless_shadowedName(uint256[] calldata amounts_) external pure returns (uint256 s) {
        uint256[] memory holders_ = amounts_;
        for (uint256 i = 0; i < holders_.length; i++) s += holders_[i];
    }
    function harmless_doWhileFixed() external pure returns (uint256 i) {
        do { i++; } while (i < 3);
    }

    // ---- vulnerable: bounded by storage any user can grow
    function vulnerable_distribute() external {
        for (uint256 i = 0; i < holders.length; i++) amounts[i] += 1;
    }
    function vulnerable_totalView() external view returns (uint256 s) {
        for (uint256 i = 0; i < amounts.length; i++) s += amounts[i];
    }
    function vulnerable_userDeposits(address u) external view returns (uint256 s) {
        for (uint256 i = 0; i < deposits[u].length; i++) s += deposits[u][i];
    }
    function vulnerable_counter() external {
        for (uint256 i = 0; i < userCount; i++) amounts[0] += uint160(userAt[i]);
    }
    function vulnerable_structArray() external {
        for (uint256 i = 0; i < pool.stakers.length; i++) pool.total += 1;
    }
    function vulnerable_storageRef() external {
        address[] storage hs = holders;
        uint256 i = 0;
        while (i < hs.length) { amounts[0] += 1; i++; }
    }
    function vulnerable_removeHolder(address h) external {
        for (uint256 i = 0; i < holders.length; i++) if (holders[i] == h) { holders[i] = holders[holders.length - 1]; holders.pop(); break; }
    }
}
