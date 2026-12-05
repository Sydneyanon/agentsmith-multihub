// SPDX-License-Identifier: MIT
// Synthetic fixture for SK-reentrancy-1 (M-RE-HOOK), role: look-alike. Written for the candidate's pre-registration; not real code.
pragma solidity ^0.8.20;

interface IERC1155Receiver {
    function onERC1155Received(address operator, address from, uint256 id, uint256 value, bytes calldata data) external returns (bytes4);
}

/// Shares of a pool of ether, one share class per id. mint does not read totalSupply; redeem does. A holder re-entering redeem from
/// the receiver hook of mint sees the supply as it was before that mint (cross-function reentrancy through a token hook).
contract SharesLocked {
    mapping(uint256 => mapping(address => uint256)) public balanceOf;
    mapping(uint256 => uint256) public totalSupply;
    mapping(uint256 => uint256) public pool;
    uint256 private _status = 1;

    modifier nonReentrant() {
        require(_status == 1, "reentrant");
        _status = 2;
        _;
        _status = 1;
    }

    function deposit(uint256 id) external payable { pool[id] += msg.value; }

    /// shares are issued by an authorised minter in the real system; open here to keep the fixture small
    function mint(address to, uint256 id, uint256 amount) external nonReentrant {
        _mint(to, id, amount);
        totalSupply[id] += amount;
    }

    function redeem(uint256 id, uint256 amount) external nonReentrant {
        uint256 payout = pool[id] * amount / totalSupply[id];
        balanceOf[id][msg.sender] -= amount;
        totalSupply[id] -= amount;
        pool[id] -= payout;
        (bool ok, ) = msg.sender.call{value: payout}("");
        require(ok, "send failed");
    }

    function _mint(address to, uint256 id, uint256 amount) internal {
        balanceOf[id][to] += amount;
        if (to.code.length > 0) {
            try IERC1155Receiver(to).onERC1155Received(msg.sender, address(0), id, amount, "") returns (bytes4 response) {
                if (response != IERC1155Receiver.onERC1155Received.selector) revert("rejected");
            } catch {
                revert("not a receiver");
            }
        }
    }
}
