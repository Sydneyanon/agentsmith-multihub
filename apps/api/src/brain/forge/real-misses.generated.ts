// GENERATED from eval/brief/P2-misses/misses.json by `npx tsx scripts/calibration/misses.ts --module`. Do not edit.
import type { RealMisses } from "./sources.js";

export const REAL_MISSES_META = { path: "eval/brief/P2-misses/misses.json", sha256: "bfc14eada34fae52793cfa048033290a4f8ecb8289941ae8bded34a762d5c68e" } as const;
export const REAL_MISSES: RealMisses = {
  "schema": "agentsmith-p2-misses/1",
  "data_kind": "dev",
  "heldout": false,
  "inputs": {
    "cells_sha256": "7abf382c97e85dab13c8c8343d6eb80553f5a775ddde8451cdd65b8d6055ecd7",
    "entries_sha256": "3f27654d24f4325f6c97b7adbab688ee46cc25eced548ed3fd7bbaec84bcf2bc",
    "dev_pairs_sha256": "92bc5e759cfa6e698981f1e47b81269dd4514ec10dcc31a0b4ad33d1640b4c1e"
  },
  "n": 31,
  "missed": 27,
  "by_reason": {
    "no_capability": 17,
    "flagged_without_class": 6,
    "unmapped_detector_fired": 2,
    "file_level_only": 2
  },
  "no_capability_groups": [
    {
      "needed_capability": "solidity-reentrancy",
      "class": "reentrancy",
      "count": 4,
      "claimed_by": [
        "structural",
        "slither"
      ],
      "misses": [
        "angle-transmuter-redeemer-reentrancy",
        "angle-transmuter-swapper-reentrancy",
        "oz-erc1155supply-reentrancy",
        "renft-create-erc1155-reentrancy"
      ]
    },
    {
      "needed_capability": "solidity-signature",
      "class": "signature",
      "count": 3,
      "claimed_by": [],
      "misses": [
        "oz-ecdsa-compact-malleability",
        "renft-create-rentpayload-replay",
        "renft-signer-eip712"
      ]
    },
    {
      "needed_capability": "solidity-access-control",
      "class": "access-control",
      "count": 2,
      "claimed_by": [
        "structural",
        "slither"
      ],
      "misses": [
        "oz-multicall-erc2771-spoofing",
        "renft-guard-fallback-handler"
      ]
    },
    {
      "needed_capability": "solidity-arithmetic",
      "class": "arithmetic",
      "count": 2,
      "claimed_by": [],
      "misses": [
        "angle-transmuter-libgetters-unsafe-cast",
        "revert-lend-v3oracle-decimals-overflow"
      ]
    },
    {
      "needed_capability": "solidity-denial-of-service",
      "class": "denial-of-service",
      "count": 2,
      "claimed_by": [],
      "misses": [
        "caviar-ethrouter-approval-dos",
        "renft-stop-hook-dos"
      ]
    },
    {
      "needed_capability": "solidity-front-running",
      "class": "front-running",
      "count": 2,
      "claimed_by": [],
      "misses": [
        "caviar-factory-predictable-salt",
        "oz-governor-proposal-frontrun"
      ]
    },
    {
      "needed_capability": "solidity-business-logic",
      "class": "business-logic",
      "count": 1,
      "claimed_by": [],
      "misses": [
        "nextgen-randomizer-rng-tokenhash"
      ]
    },
    {
      "needed_capability": "solidity-initializer",
      "class": "initializer",
      "count": 1,
      "claimed_by": [
        "structural"
      ],
      "misses": [
        "oz-uupsupgradeable-onlyproxy"
      ]
    }
  ],
  "n30": [
    "coinbase-multiownable-remove-owner-replay",
    "oz-initializable-reentrancy"
  ],
  "function_attribution": [
    "nextgen-core-mint-reentrancy",
    "revert-lend-v3vault-onerc721-reentrancy"
  ],
  "misses": [
    {
      "id": "angle-transmuter-libgetters-unsafe-cast",
      "project": "angleprotocol/angle-transmuter",
      "class": "arithmetic",
      "title": "Unsafe cast in `getCollateralRatio()`",
      "function": "getCollateralRatio",
      "pragma": "^0.8.19",
      "reason": "no_capability",
      "closest": {
        "engines": [],
        "why": "no engine claims this class"
      },
      "needed_capability": "solidity-arithmetic",
      "route": "engine-candidate",
      "engines": {
        "structural": "missed",
        "slither": "not_analysed (abstained:compile_failed)",
        "weirdness": "missed",
        "apex": "not_analysed (abstained:no_deployable_contract)",
        "foundry": "not_applicable (engine does not apply)"
      }
    },
    {
      "id": "angle-transmuter-redeemer-reentrancy",
      "project": "angleprotocol/angle-transmuter",
      "class": "reentrancy",
      "title": "Possible reentrancy during redemption/swap",
      "function": "_redeem",
      "pragma": "^0.8.19",
      "reason": "no_capability",
      "closest": {
        "engines": [
          "structural",
          "slither"
        ],
        "why": "claims this class but raised nothing that counts"
      },
      "needed_capability": "solidity-reentrancy",
      "route": "engine-candidate",
      "engines": {
        "structural": "missed",
        "slither": "not_analysed (abstained:compile_failed)",
        "weirdness": "missed",
        "apex": "missed",
        "foundry": "not_applicable (engine does not apply)"
      }
    },
    {
      "id": "angle-transmuter-swapper-reentrancy",
      "project": "angleprotocol/angle-transmuter",
      "class": "reentrancy",
      "title": "Possible reentrancy during redemption/swap",
      "function": "_swap",
      "pragma": "^0.8.19",
      "reason": "no_capability",
      "closest": {
        "engines": [
          "structural",
          "slither"
        ],
        "why": "claims this class but raised nothing that counts"
      },
      "needed_capability": "solidity-reentrancy",
      "route": "engine-candidate",
      "engines": {
        "structural": "missed",
        "slither": "not_analysed (abstained:compile_failed)",
        "weirdness": "missed",
        "apex": "missed",
        "foundry": "not_applicable (engine does not apply)"
      }
    },
    {
      "id": "asymmetry-reth-div-before-mul",
      "project": "asymmetryfinance/smart-contracts",
      "class": "arithmetic",
      "title": "Division before multiplication truncate minOut and incurs heavy precision loss and result in insufficient slippage protection",
      "function": "withdraw, deposit",
      "pragma": "0.8.19",
      "reason": "flagged_without_class",
      "closest": {
        "engines": [
          "weirdness"
        ],
        "why": "flagged the version without a class"
      },
      "needed_capability": "solidity-arithmetic",
      "route": "engine-candidate",
      "engines": {
        "structural": "missed",
        "slither": "not_analysed (abstained:compile_failed)",
        "weirdness": "flagged_unclassified",
        "apex": "not_analysed (abstained:abstained_at_deployment)",
        "foundry": "not_applicable (engine does not apply)"
      }
    },
    {
      "id": "caviar-ethrouter-approval-dos",
      "project": "outdoteth/caviar-private-pools",
      "class": "denial-of-service",
      "title": "`EthRouter.sell`, `EthRouter.deposit`, and `EthRouter.change` functions can be DOS'ed for some ERC721 tokens",
      "function": "sell, deposit, change",
      "pragma": "^0.8.19",
      "reason": "no_capability",
      "closest": {
        "engines": [],
        "why": "no engine claims this class"
      },
      "needed_capability": "solidity-denial-of-service",
      "route": "engine-candidate",
      "engines": {
        "structural": "missed",
        "slither": "not_analysed (abstained:compile_failed)",
        "weirdness": "missed",
        "apex": "missed",
        "foundry": "not_applicable (engine does not apply)"
      }
    },
    {
      "id": "caviar-factory-predictable-salt",
      "project": "outdoteth/caviar-private-pools",
      "class": "front-running",
      "title": "`Factory.create`: Predictability of pool address creates multiple issues.",
      "function": "create",
      "pragma": "^0.8.19",
      "reason": "no_capability",
      "closest": {
        "engines": [],
        "why": "no engine claims this class"
      },
      "needed_capability": "solidity-front-running",
      "route": "engine-candidate",
      "engines": {
        "structural": "missed",
        "slither": "not_analysed (abstained:compile_failed)",
        "weirdness": "missed",
        "apex": "missed",
        "foundry": "not_applicable (engine does not apply)"
      }
    },
    {
      "id": "caviar-privatepool-uint128-overflow",
      "project": "outdoteth/caviar-private-pools",
      "class": "arithmetic",
      "title": "Risk of silent overflow in reserves update",
      "function": "buy, sell",
      "pragma": "^0.8.19",
      "reason": "flagged_without_class",
      "closest": {
        "engines": [
          "weirdness"
        ],
        "why": "flagged the version without a class"
      },
      "needed_capability": "solidity-arithmetic",
      "route": "engine-candidate",
      "engines": {
        "structural": "missed",
        "slither": "not_analysed (abstained:compile_failed)",
        "weirdness": "flagged_unclassified",
        "apex": "missed",
        "foundry": "not_applicable (engine does not apply)"
      }
    },
    {
      "id": "coinbase-multiownable-remove-owner-replay",
      "project": "coinbase/smart-wallet",
      "class": "signature",
      "title": "Users making specific chain account ownership upgrades will likely cause issues when later using cross-chain replay-able ownership upgrades",
      "function": "removeOwnerAtIndex",
      "pragma": "^0.8.4",
      "reason": "unmapped_detector_fired",
      "closest": {
        "engines": [
          "assembly",
          "dead-code",
          "solc-version"
        ],
        "why": "fired, but its class does not count for the label"
      },
      "needed_capability": "solidity-signature",
      "route": "N-30",
      "engines": {
        "structural": "missed",
        "slither": "missed",
        "weirdness": "missed",
        "apex": "missed",
        "foundry": "not_applicable (engine does not apply)"
      }
    },
    {
      "id": "goodentry-gevault-pricex8-overflow",
      "project": "goodentry-io/ge",
      "class": "arithmetic",
      "title": "Overflow can still happened when calculating `priceX8` inside `poolMatchesOracle` operation",
      "function": "poolMatchesOracle",
      "pragma": "0.8.19",
      "reason": "flagged_without_class",
      "closest": {
        "engines": [
          "weirdness"
        ],
        "why": "flagged the version without a class"
      },
      "needed_capability": "solidity-arithmetic",
      "route": "engine-candidate",
      "engines": {
        "structural": "missed",
        "slither": "not_analysed (abstained:compile_failed)",
        "weirdness": "flagged_unclassified",
        "apex": "not_analysed (abstained:abstained_at_deployment)",
        "foundry": "not_applicable (engine does not apply)"
      }
    },
    {
      "id": "nextgen-auction-timestamp-boundary",
      "project": "6529-collections/nextgen",
      "class": "time-manipulation",
      "title": "Attacker can drain all ETH from AuctionDemo when block.timestamp == auctionEndTime",
      "function": "claimAuction, cancelBid, cancelAllBids",
      "pragma": "^0.8.19",
      "reason": "flagged_without_class",
      "closest": {
        "engines": [
          "weirdness"
        ],
        "why": "flagged the version without a class"
      },
      "needed_capability": "solidity-time-manipulation",
      "route": "engine-candidate",
      "engines": {
        "structural": "missed",
        "slither": "not_analysed (abstained:compile_failed)",
        "weirdness": "flagged_unclassified",
        "apex": "not_analysed (abstained:abstained_at_deployment)",
        "foundry": "not_analysed (abstained:old_solidity_not_compiled)"
      }
    },
    {
      "id": "nextgen-core-mint-reentrancy",
      "project": "6529-collections/nextgen",
      "class": "reentrancy",
      "title": "Attacker can reenter to mint all the collection supply",
      "function": "mint",
      "pragma": "^0.8.19",
      "reason": "file_level_only",
      "closest": {
        "engines": [
          "structural"
        ],
        "why": "a finding of a counting class was in the file, not in the labelled function"
      },
      "needed_capability": "solidity-reentrancy",
      "route": "function-attribution",
      "engines": {
        "structural": "detected",
        "slither": "not_analysed (abstained:compile_failed)",
        "weirdness": "flagged_unclassified",
        "apex": "not_analysed (abstained:abstained_at_deployment)",
        "foundry": "not_analysed (abstained:old_solidity_not_compiled)"
      }
    },
    {
      "id": "nextgen-randomizer-rng-tokenhash",
      "project": "6529-collections/nextgen",
      "class": "business-logic",
      "title": "The RandomizerVRF and RandomizerRNG not produce hash value.",
      "function": "fulfillRandomWords",
      "pragma": "^0.8.19",
      "reason": "no_capability",
      "closest": {
        "engines": [],
        "why": "no engine claims this class"
      },
      "needed_capability": "solidity-business-logic",
      "route": "engine-candidate",
      "engines": {
        "structural": "missed",
        "slither": "not_analysed (abstained:compile_failed)",
        "weirdness": "missed",
        "apex": "not_analysed (abstained:abstained_at_deployment)",
        "foundry": "not_analysed (abstained:old_solidity_not_compiled)"
      }
    },
    {
      "id": "oz-ecdsa-compact-malleability",
      "project": "openzeppelin/openzeppelin-contracts",
      "class": "signature",
      "title": "ECDSA signature malleability via compact (EIP-2098) signatures",
      "function": "tryRecover",
      "pragma": "^0.8.0",
      "reason": "no_capability",
      "closest": {
        "engines": [],
        "why": "no engine claims this class"
      },
      "needed_capability": "solidity-signature",
      "route": "engine-candidate",
      "engines": {
        "structural": "missed",
        "slither": "not_analysed (abstained:compile_failed)",
        "weirdness": "missed",
        "apex": "not_analysed (abstained:no_deployable_contract)",
        "foundry": "not_applicable (engine does not apply)"
      }
    },
    {
      "id": "oz-erc1155supply-reentrancy",
      "project": "openzeppelin/openzeppelin-contracts",
      "class": "reentrancy",
      "title": "ERC1155Supply vulnerability: totalSupply inconsistent during onERC1155Received callback",
      "function": "_mint, _mintBatch",
      "pragma": "^0.8.0",
      "reason": "no_capability",
      "closest": {
        "engines": [
          "structural",
          "slither"
        ],
        "why": "claims this class but raised nothing that counts"
      },
      "needed_capability": "solidity-reentrancy",
      "route": "engine-candidate",
      "engines": {
        "structural": "missed",
        "slither": "not_analysed (abstained:compile_failed)",
        "weirdness": "missed",
        "apex": "not_analysed (abstained:no_deployable_contract)",
        "foundry": "not_applicable (engine does not apply)"
      }
    },
    {
      "id": "oz-governor-proposal-frontrun",
      "project": "openzeppelin/openzeppelin-contracts",
      "class": "front-running",
      "title": "Governor proposal creation may be blocked by frontrunning",
      "function": "propose",
      "pragma": "^0.8.0",
      "reason": "no_capability",
      "closest": {
        "engines": [],
        "why": "no engine claims this class"
      },
      "needed_capability": "solidity-front-running",
      "route": "engine-candidate",
      "engines": {
        "structural": "missed",
        "slither": "not_analysed (abstained:compile_failed)",
        "weirdness": "missed",
        "apex": "not_analysed (abstained:no_deployable_contract)",
        "foundry": "not_analysed (abstained:old_solidity_not_compiled)"
      }
    },
    {
      "id": "oz-initializable-reentrancy",
      "project": "openzeppelin/openzeppelin-contracts",
      "class": "initializer",
      "title": "Initializer reentrancy may lead to double initialization (CVE-2022-39384)",
      "function": "initializer",
      "pragma": "^0.8.0",
      "reason": "unmapped_detector_fired",
      "closest": {
        "engines": [
          "solc-version"
        ],
        "why": "fired, but its class does not count for the label"
      },
      "needed_capability": "solidity-initializer",
      "route": "N-30",
      "engines": {
        "structural": "missed",
        "slither": "missed",
        "weirdness": "missed",
        "apex": "not_analysed (abstained:no_deployable_contract)",
        "foundry": "not_applicable (engine does not apply)"
      }
    },
    {
      "id": "oz-multicall-erc2771-spoofing",
      "project": "openzeppelin/openzeppelin-contracts",
      "class": "access-control",
      "title": "Address spoofing when Multicall is combined with ERC2771Context",
      "function": "multicall",
      "pragma": "^0.8.0",
      "reason": "no_capability",
      "closest": {
        "engines": [
          "structural",
          "slither"
        ],
        "why": "claims this class but raised nothing that counts"
      },
      "needed_capability": "solidity-access-control",
      "route": "engine-candidate",
      "engines": {
        "structural": "missed",
        "slither": "not_analysed (abstained:compile_failed)",
        "weirdness": "missed",
        "apex": "not_analysed (abstained:no_deployable_contract)",
        "foundry": "not_applicable (engine does not apply)"
      }
    },
    {
      "id": "oz-uupsupgradeable-onlyproxy",
      "project": "openzeppelin/openzeppelin-contracts",
      "class": "initializer",
      "title": "UUPSUpgradeable vulnerability: uninitialized implementation can be upgraded/destroyed (upgradeTo callable on the implementation)",
      "function": "upgradeTo, upgradeToAndCall",
      "pragma": "^0.8.0",
      "reason": "no_capability",
      "closest": {
        "engines": [
          "structural"
        ],
        "why": "claims this class but raised nothing that counts"
      },
      "needed_capability": "solidity-initializer",
      "route": "engine-candidate",
      "engines": {
        "structural": "missed",
        "slither": "not_analysed (abstained:compile_failed)",
        "weirdness": "missed",
        "apex": "not_analysed (abstained:no_deployable_contract)",
        "foundry": "not_applicable (engine does not apply)"
      }
    },
    {
      "id": "renft-create-erc1155-reentrancy",
      "project": "re-nft/smart-contracts",
      "class": "reentrancy",
      "title": "An attacker can hijack any ERC1155 token he rents due to a design issue in reNFT via reentrancy exploitation",
      "function": "_rentFromZone",
      "pragma": "^0.8.20",
      "reason": "no_capability",
      "closest": {
        "engines": [
          "structural",
          "slither"
        ],
        "why": "claims this class but raised nothing that counts"
      },
      "needed_capability": "solidity-reentrancy",
      "route": "engine-candidate",
      "engines": {
        "structural": "missed",
        "slither": "not_analysed (abstained:compile_failed)",
        "weirdness": "missed",
        "apex": "not_analysed (abstained:abstained_at_deployment)",
        "foundry": "not_applicable (engine does not apply)"
      }
    },
    {
      "id": "renft-create-rentpayload-replay",
      "project": "re-nft/smart-contracts",
      "class": "signature",
      "title": "`RentPayload`'s signature can be replayed",
      "function": "_rentFromZone, validateOrder",
      "pragma": "^0.8.20",
      "reason": "no_capability",
      "closest": {
        "engines": [],
        "why": "no engine claims this class"
      },
      "needed_capability": "solidity-signature",
      "route": "engine-candidate",
      "engines": {
        "structural": "missed",
        "slither": "not_analysed (abstained:compile_failed)",
        "weirdness": "missed",
        "apex": "not_analysed (abstained:abstained_at_deployment)",
        "foundry": "not_applicable (engine does not apply)"
      }
    },
    {
      "id": "renft-guard-fallback-handler",
      "project": "re-nft/smart-contracts",
      "class": "access-control",
      "title": "An attacker is able to hijack any ERC721 / ERC1155 he borrows because guard is missing validation on the address supplied to function call `setFallbackHandler()`",
      "function": "_checkTransaction",
      "pragma": "^0.8.20",
      "reason": "no_capability",
      "closest": {
        "engines": [
          "structural",
          "slither"
        ],
        "why": "claims this class but raised nothing that counts"
      },
      "needed_capability": "solidity-access-control",
      "route": "engine-candidate",
      "engines": {
        "structural": "missed",
        "slither": "not_analysed (abstained:compile_failed)",
        "weirdness": "missed",
        "apex": "not_analysed (abstained:abstained_at_deployment)",
        "foundry": "not_applicable (engine does not apply)"
      }
    },
    {
      "id": "renft-signer-eip712",
      "project": "re-nft/smart-contracts",
      "class": "signature",
      "title": "Protocol does not implement EIP712 correctly on multiple occasions",
      "function": "_deriveHookHash, _deriveRentalOrderHash, _deriveOrderMetadataHash, _deriveRentalTypehashes",
      "pragma": "^0.8.20",
      "reason": "no_capability",
      "closest": {
        "engines": [],
        "why": "no engine claims this class"
      },
      "needed_capability": "solidity-signature",
      "route": "engine-candidate",
      "engines": {
        "structural": "missed",
        "slither": "not_analysed (abstained:compile_failed)",
        "weirdness": "missed",
        "apex": "not_analysed (abstained:no_deployable_contract)",
        "foundry": "not_applicable (engine does not apply)"
      }
    },
    {
      "id": "renft-stop-hook-dos",
      "project": "re-nft/smart-contracts",
      "class": "denial-of-service",
      "title": "DoS of Rental stopping mechanism",
      "function": "_removeHooks",
      "pragma": "^0.8.20",
      "reason": "no_capability",
      "closest": {
        "engines": [],
        "why": "no engine claims this class"
      },
      "needed_capability": "solidity-denial-of-service",
      "route": "engine-candidate",
      "engines": {
        "structural": "missed",
        "slither": "not_analysed (abstained:compile_failed)",
        "weirdness": "missed",
        "apex": "not_analysed (abstained:abstained_at_deployment)",
        "foundry": "not_applicable (engine does not apply)"
      }
    },
    {
      "id": "revert-lend-deadline-block-timestamp",
      "project": "revert-finance/lend",
      "class": "front-running",
      "title": "Dangerous use of deadline parameter",
      "function": "liquidate, _sendPositionValue",
      "pragma": "^0.8.0",
      "reason": "flagged_without_class",
      "closest": {
        "engines": [
          "weirdness"
        ],
        "why": "flagged the version without a class"
      },
      "needed_capability": "solidity-front-running",
      "route": "engine-candidate",
      "engines": {
        "structural": "missed",
        "slither": "not_analysed (abstained:compile_failed)",
        "weirdness": "flagged_unclassified",
        "apex": "not_analysed (abstained:abstained_at_deployment)",
        "foundry": "not_analysed (abstained:old_solidity_not_compiled)"
      }
    },
    {
      "id": "revert-lend-v3oracle-decimals-overflow",
      "project": "revert-finance/lend",
      "class": "arithmetic",
      "title": "Large decimal of referenceToken causes overflow at oracle price calculation",
      "function": "_getReferenceTokenPriceX96",
      "pragma": "^0.8.0",
      "reason": "no_capability",
      "closest": {
        "engines": [],
        "why": "no engine claims this class"
      },
      "needed_capability": "solidity-arithmetic",
      "route": "engine-candidate",
      "engines": {
        "structural": "missed",
        "slither": "not_analysed (abstained:compile_failed)",
        "weirdness": "missed",
        "apex": "not_analysed (abstained:abstained_at_deployment)",
        "foundry": "not_applicable (engine does not apply)"
      }
    },
    {
      "id": "revert-lend-v3vault-onerc721-reentrancy",
      "project": "revert-finance/lend",
      "class": "reentrancy",
      "title": "Risk of reentrancy `onERC721Received` function to manipulate collateral token configs shares",
      "function": "_cleanupLoan",
      "pragma": "^0.8.0",
      "reason": "file_level_only",
      "closest": {
        "engines": [
          "structural"
        ],
        "why": "a finding of a counting class was in the file, not in the labelled function"
      },
      "needed_capability": "solidity-reentrancy",
      "route": "function-attribution",
      "engines": {
        "structural": "detected",
        "slither": "not_analysed (abstained:compile_failed)",
        "weirdness": "flagged_unclassified",
        "apex": "not_analysed (abstained:abstained_at_deployment)",
        "foundry": "not_analysed (abstained:old_solidity_not_compiled)"
      }
    },
    {
      "id": "revert-lend-v3vault-permit-token",
      "project": "revert-finance/lend",
      "class": "signature",
      "title": "V3Vault.sol permit signature does not check receiving token address is USDC",
      "function": "liquidate, _deposit, _repay",
      "pragma": "^0.8.0",
      "reason": "flagged_without_class",
      "closest": {
        "engines": [
          "weirdness"
        ],
        "why": "flagged the version without a class"
      },
      "needed_capability": "solidity-signature",
      "route": "engine-candidate",
      "engines": {
        "structural": "missed",
        "slither": "not_analysed (abstained:compile_failed)",
        "weirdness": "flagged_unclassified",
        "apex": "not_analysed (abstained:abstained_at_deployment)",
        "foundry": "not_analysed (abstained:old_solidity_not_compiled)"
      }
    }
  ]
};
