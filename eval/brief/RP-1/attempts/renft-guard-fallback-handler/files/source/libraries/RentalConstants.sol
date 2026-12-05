// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.20;

// -----------------------------------------------------------------------------
// Function selectors
// -----------------------------------------------------------------------------

// setApprovalForAll(address,bool)
bytes4 constant shared_set_approval_for_all_selector = 0xa22cb465;

// approve(address,uint256)
bytes4 constant e721_approve_selector = 0x095ea7b3;

// safeTransferFrom(address,address,uint256)
bytes4 constant e721_safe_transfer_from_1_selector = 0x42842e0e;

// safeTransferFrom(address,address,uint256,bytes)
bytes4 constant e721_safe_transfer_from_2_selector = 0xb88d4fde;

// transferFrom(address,address,uint256)
bytes4 constant e721_transfer_from_selector = 0x23b872dd;

// safeTransferFrom(address,address,uint256,uint256,bytes)
bytes4 constant e1155_safe_transfer_from_selector = 0xf242432a;

// safeBatchTransferFrom(address,address,uint256[],uint256[],bytes)
bytes4 constant e1155_safe_batch_transfer_from_selector = 0x2eb2c2d6;

// setGuard(address)
bytes4 constant gnosis_safe_set_guard_selector = 0xe19a9dd9;

// enableModule(address)
bytes4 constant gnosis_safe_enable_module_selector = 0x610b5925;

// disableModule(address,address)
bytes4 constant gnosis_safe_disable_module_selector = 0xe009cfde;

// setFallbackHandler(address)
bytes4 constant gnosis_safe_set_fallback_handler_selector = 0xf08a0323;

// -----------------------------------------------------------------------------
// Calldata offsets (bytes memory: 0x20 length prefix + 4 byte selector + args)
// -----------------------------------------------------------------------------

uint256 constant e721_approve_token_id_offset = 0x44;
uint256 constant e721_safe_transfer_from_1_token_id_offset = 0x64;
uint256 constant e721_safe_transfer_from_2_token_id_offset = 0x64;
uint256 constant e721_transfer_from_token_id_offset = 0x64;
uint256 constant e1155_safe_transfer_from_token_id_offset = 0x64;
uint256 constant e1155_safe_batch_transfer_from_token_id_offset = 0x64;

uint256 constant gnosis_safe_enable_module_offset = 0x24;
uint256 constant gnosis_safe_disable_module_offset = 0x44;
uint256 constant gnosis_safe_set_fallback_handler_offset = 0x24;
