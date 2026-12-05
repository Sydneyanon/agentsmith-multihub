// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import "forge-std/Test.sol";
import "../contracts/proxy/utils/Initializable.sol";

// An upgradeable-style vault whose initializer notifies an external hook.
contract HookedVault is Initializable {
    address public owner;
    uint256 public initCount;

    function initialize(address newOwner, address hook) external initializer {
        initCount += 1;
        owner = newOwner;
        if (hook != address(0)) {
            payable(hook).call{value: 0}("");
        }
    }
}

// Malicious hook: re-enters the initializer while the first call is still running.
contract ReenteringHook {
    bool private entered;

    receive() external payable {
        if (!entered) {
            entered = true;
            HookedVault(payable(msg.sender)).initialize(address(this), address(0));
        }
    }
}

contract InitializerReentrancyTest is Test {
    HookedVault vault;
    Initializable guarded; // the target base contract under test
    ReenteringHook hook;
    address admin = address(0xA11CE);

    function setUp() public {
        vault = new HookedVault();
        guarded = vault;
        hook = new ReenteringHook();
    }

    function test_reentrantDoubleInitialization() public {
        vault.initialize(admin, address(hook));
        // The reentrant call ran the initializer a second time and took ownership.
        assertEq(vault.initCount(), 2, "initializer body ran twice");
        assertEq(vault.owner(), address(hook), "hook re-initialized and seized ownership");
    }

    function test_secondTopLevelInitializeBlocked() public {
        vault.initialize(admin, address(0));
        vm.expectRevert(bytes("Initializable: contract is already initialized"));
        vault.initialize(address(hook), address(0));
        assertEq(vault.owner(), admin);
        assertEq(vault.initCount(), 1);
    }
}
