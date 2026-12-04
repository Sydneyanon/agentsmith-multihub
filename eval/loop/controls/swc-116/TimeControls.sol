// SPDX-License-Identifier: MIT
// Authored controls for LX-0003 (structural-time/c1, SWC-116). Written on 2026-12-04 before the DAppSCAN development results were seen.
// Functions named harmless_* use the block timestamp with == or % in ways that give a block producer nothing to gain: a same-block guard,
// a bucket index for bookkeeping, an equality with a value the same transaction just stored. A rule that flags them is a text search.
// Functions named vulnerable_* let a block producer (who chooses the timestamp within ~15 s) decide an outcome of value.
pragma solidity ^0.8.0;

contract TimeControls {
    mapping(address => uint256) public lastAction;
    mapping(uint256 => uint256) public volumeByDay;
    mapping(uint256 => uint256) public bucket;
    uint256 public lastUpdate;
    uint256 public pot;
    address public winner;
    uint256 public startTime;
    uint256 public rewardIndex;

    // ---- harmless: same-block guards (an exact match only decides "already done in this block")
    function harmless_onePerBlock() external {
        require(lastAction[msg.sender] != block.timestamp, "once per block");
        lastAction[msg.sender] = block.timestamp;
    }
    function harmless_skipIfUpdated() external {
        if (lastUpdate == block.timestamp) return;
        lastUpdate = block.timestamp;
        rewardIndex += 1;
    }
    function harmless_sameBlockReturn() external returns (bool) {
        bool fresh = lastUpdate == block.timestamp;
        lastUpdate = block.timestamp;
        return fresh;
    }
    function harmless_accrueOnce() external {
        if (block.timestamp == lastUpdate) { return; }
        rewardIndex = rewardIndex + (block.timestamp - lastUpdate);
        lastUpdate = block.timestamp;
    }

    // ---- harmless: bookkeeping buckets (the value only chooses which counter a record is filed under)
    function harmless_dailyVolume(uint256 amount) external {
        volumeByDay[block.timestamp / 1 days] += amount;
    }
    function harmless_hourBucket(uint256 amount) external {
        bucket[(block.timestamp % 1 days) / 1 hours] += amount;
    }
    function harmless_weekdayStat() external {
        uint256 weekday = (block.timestamp / 1 days + 4) % 7;
        bucket[weekday] += 1;
    }
    function harmless_epochIndex() external returns (uint256) {
        uint256 epoch = (block.timestamp - startTime) / 7 days;
        bucket[epoch % 52] += 1;
        return epoch;
    }
    function harmless_alignedTimestamp() external {
        lastUpdate = block.timestamp - (block.timestamp % 1 hours);
    }
    function harmless_logModulo(uint256 amount) external {
        uint256 slot = block.timestamp % 4;
        bucket[slot] += amount;
    }

    // ---- harmless: equality with something the same call set, or with zero
    function harmless_initOnce() external {
        if (startTime == 0) startTime = block.timestamp;
        require(startTime <= block.timestamp, "clock");
    }
    function harmless_setThenCheck() external {
        lastUpdate = block.timestamp;
        assert(lastUpdate == block.timestamp);
    }
    function harmless_notStarted() external view returns (bool) {
        return startTime == 0 || block.timestamp == startTime;
    }
    function harmless_deadlineGe(uint256 deadline) external {
        require(block.timestamp >= deadline, "too early");
        pot = 0;
    }
    function harmless_expiryLt(uint256 expiry) external {
        require(block.timestamp < expiry, "expired");
        pot += 1;
    }

    // ---- vulnerable: the timestamp decides who wins value, or an exact second unlocks it
    function vulnerable_lottery() external payable {
        require(msg.value == 1 ether);
        pot += msg.value;
        if (block.timestamp % 15 == 0) { winner = msg.sender; payable(msg.sender).transfer(pot); pot = 0; }
    }
    function vulnerable_pickWinner(address[] calldata players) external {
        winner = players[block.timestamp % players.length];
    }
    function vulnerable_exactUnlock() external {
        if (block.timestamp == startTime + 1 days) { payable(msg.sender).transfer(pot); pot = 0; }
    }
    function vulnerable_randomBonus() external returns (uint256) {
        uint256 seed = uint256(keccak256(abi.encodePacked(block.timestamp))) % 100;
        if (seed < 10) pot += 1 ether;
        return seed;
    }
    function vulnerable_evenSecondPays() external {
        uint256 t = block.timestamp;
        if (t % 2 == 0) payable(msg.sender).transfer(1 ether);
    }
}
