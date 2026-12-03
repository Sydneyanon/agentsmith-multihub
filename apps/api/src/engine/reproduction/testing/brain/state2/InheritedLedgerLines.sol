// SYNTHETIC (lesson L2), written after InheritedLedger.sol's expectation failed (see the test): the same contracts with each write
// on its own line, as in the measured repository. Expected: v1 asks Token.transferFrom <- Token.transfer (the inheritance defect);
// v2 asks nothing.
pragma solidity ^0.8.0;
contract BaseToken {
    mapping(address => uint256) public balances; mapping(address => mapping(address => uint256)) public allowed;
    function transfer(address to, uint256 v) external {
        require(balances[msg.sender] >= v);
        balances[msg.sender] -= v;
        balances[to] += v;
    }
    function approve(address s, uint256 v) external { allowed[msg.sender][s] = v; }
    function transferFrom(address f, address to, uint256 v) external {
        require(balances[f] >= v && allowed[f][msg.sender] >= v);
        balances[f] -= v;
        allowed[f][msg.sender] -= v;
        balances[to] += v;
    }
}
contract Token is BaseToken { constructor() { balances[msg.sender] = 1000; } }
