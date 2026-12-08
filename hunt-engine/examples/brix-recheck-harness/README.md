# Brix RECHECK harness (not blind — recall/regression after the reveal)
Copy of examples/brix-blind-harness plus the cross-chain system deployed on the engine's generic offline LayerZero
mock (templates/harness/lz): hub = iTry + StakediTryCrosschain + iTryTokenOFTAdapter + wiTryOFTAdapter +
wiTryVaultComposer; spoke = iTryTokenOFT + wiTryOFT + UnstakeMessenger. New wrappers: x_* (bridge, composer
depositAndSend, spoke stake compose, spoke INITIATE_COOLDOWN / FAST_REDEEM, spoke unstake) and lz_* deliveries.
New properties: property_lz_no_natural_revert (generic, from HuntLzProps) and property_restricted_parity (generic
promise X-PARITY). No property encodes a specific finding; M-03 (address symmetry) has no fuzz property here.
