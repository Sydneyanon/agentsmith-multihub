/**
 * Self-authored fixtures for the opt-in constructor-argument candidate (engine/constructor-args.ts, docs/apex-constructor-optin.md).
 * They are shapes, not copies of any audited or benchmark contract.
 */
export type Src = { path: string; text: string };

/** an ERC20-like token whose OWN constructor takes (string, string, uint8): the default deployment refuses it */
export const ERC20_LIKE: Src = { path: "contracts/Erc20Like.sol", text: `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

contract Erc20Like {
    string public name;
    string public symbol;
    uint8 public decimals;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;

    constructor(string memory name_, string memory symbol_, uint8 decimals_) {
        name = name_;
        symbol = symbol_;
        decimals = decimals_;
    }

    function mint(uint256 amount) external {
        balanceOf[msg.sender] += amount;
        totalSupply += amount;
    }

    function burn(uint256 amount) external {
        require(balanceOf[msg.sender] >= amount, "balance");
        balanceOf[msg.sender] -= amount;
        totalSupply -= amount;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        require(balanceOf[msg.sender] >= amount, "balance");
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
        return true;
    }
}
` };

/** a token deriving from a (string, string) base, passing literals in its constructor's base list and an amount in its inheritance list */
export const DERIVED_TOKEN: Src = { path: "contracts/Derived.sol", text: `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

contract NamedBase {
    string public name;
    string public symbol;
    constructor(string memory n, string memory s) { name = n; symbol = s; }
}

contract CappedBase {
    uint256 public cap;
    constructor(uint256 c) { cap = c; }
}

contract MyToken is NamedBase, CappedBase(1000) {
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;

    constructor() NamedBase("My Token", "MYT") {}

    function mint(uint256 amount) external {
        require(totalSupply + amount <= cap, "cap");
        balanceOf[msg.sender] += amount;
        totalSupply += amount;
    }
}
` };

/** an ERC1967Proxy-shaped constructor (address _logic, bytes _data), with an implementation contract in the same compilation unit */
export const PROXY_WITH_IMPL: Src = { path: "contracts/ProxyUnit.sol", text: `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

abstract contract Proxy {
    function _implementation() internal view virtual returns (address);
}

contract ERC1967Proxy is Proxy {
    address private _impl;
    uint256 public pings;

    constructor(address _logic, bytes memory _data) payable {
        _impl = _logic;
    }

    function _implementation() internal view override returns (address) { return _impl; }

    function ping() external { pings += 1; }
}

abstract contract Initializable {
    bool private _initialized;
}

contract VaultImpl is Initializable {
    uint256 public total;
    mapping(address => uint256) public shares;
    function initialize() external {}
    function deposit(uint256 amount) external { shares[msg.sender] += amount; total += amount; }
}
` };

/** the same proxy shape with NO implementation contract in the compilation unit */
export const PROXY_ALONE: Src = { path: "contracts/ProxyAlone.sol", text: `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

abstract contract Proxy {
    function _implementation() internal view virtual returns (address);
}

contract ERC1967Proxy is Proxy {
    address private _impl;
    uint256 public pings;

    constructor(address _logic, bytes memory _data) payable {
        _impl = _logic;
    }

    function _implementation() internal view override returns (address) { return _impl; }

    function ping() external { pings += 1; }
}
` };

/** a constructor parameter of a struct type: never synthesized, under the option too */
export const STRUCT_PARAM: Src = { path: "contracts/StructParam.sol", text: `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

contract StructParam {
    struct Config { uint256 a; uint256 b; }
    uint256 public a;
    uint256 public counter;
    constructor(Config memory c) { a = c.a; }
    function bump(uint256 x) external { counter += x; }
}
` };

/** a contract the default deployment ACCEPTS (uint and address parameters): the option must not touch it */
export const PLAIN_PARAMS: Src = { path: "contracts/Plain.sol", text: `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

contract Plain {
    address public owner;
    uint256 public limit;
    uint256 public total;
    mapping(address => uint256) public balanceOf;
    constructor(address o, uint256 l) { owner = o; limit = l; }
    function deposit(uint256 amount) external { require(amount <= limit, "limit"); balanceOf[msg.sender] += amount; total += amount; }
    function withdraw(uint256 amount) external { balanceOf[msg.sender] -= amount; total -= amount; }
}
` };

/** `10 ** decimals_` with a synthesized uint256 (1e18): the interpreter cannot hold the value; under the option this abstains */
export const HUGE_POWER: Src = { path: "contracts/HugePower.sol", text: `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

contract HugePower {
    string public name;
    uint256 public totalSupply;
    constructor(string memory name_, uint256 decimals_) {
        name = name_;
        totalSupply = 10 ** decimals_;
    }
    function burn(uint256 amount) external { totalSupply -= amount; }
}
` };
