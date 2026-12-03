// SYNTHETIC (brain-hypotheses-state/2, lesson L2). The ledger is declared in BaseToken; Token inherits it. Expected: v1 asks
// Token.transferFrom <- Token.transfer (the inheritance defect: the ledger role is looked up under Token); v2 asks nothing.
pragma solidity ^0.8.0;
contract BaseToken {
    mapping(address => uint256) public balances; mapping(address => mapping(address => uint256)) public allowed;
    function transfer(address to, uint256 v) external { require(balances[msg.sender] >= v); balances[msg.sender] -= v; balances[to] += v; }
    function approve(address s, uint256 v) external { allowed[msg.sender][s] = v; }
    function transferFrom(address f, address to, uint256 v) external {
        require(balances[f] >= v && allowed[f][msg.sender] >= v);
        balances[f] -= v; allowed[f][msg.sender] -= v; balances[to] += v;
    }
}
contract Token is BaseToken { constructor() { balances[msg.sender] = 1000; } }
