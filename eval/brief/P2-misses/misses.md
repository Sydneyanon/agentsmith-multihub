# Phase 2 miss table (dev pairs only; held-out not read)

27 of 31 confirmed development pairs missed. By reason: no_capability 17, flagged_without_class 6, unmapped_detector_fired 2, file_level_only 2.
Inputs: cells 7abf382c97e8…, entries 3f27654d24f4…, dev-pairs 92bc5e759cfa…

| # | pair | class | reason | pragma | closest engine | route |
|---|---|---|---|---|---|---|
| 1 | angle-transmuter-libgetters-unsafe-cast | arithmetic | no_capability | ^0.8.19 | none: no engine claims this class | engine-candidate |
| 2 | angle-transmuter-redeemer-reentrancy | reentrancy | no_capability | ^0.8.19 | structural, slither: claims this class but raised nothing that counts | engine-candidate |
| 3 | angle-transmuter-swapper-reentrancy | reentrancy | no_capability | ^0.8.19 | structural, slither: claims this class but raised nothing that counts | engine-candidate |
| 4 | asymmetry-reth-div-before-mul | arithmetic | flagged_without_class | 0.8.19 | weirdness: flagged the version without a class | engine-candidate |
| 5 | caviar-ethrouter-approval-dos | denial-of-service | no_capability | ^0.8.19 | none: no engine claims this class | engine-candidate |
| 6 | caviar-factory-predictable-salt | front-running | no_capability | ^0.8.19 | none: no engine claims this class | engine-candidate |
| 7 | caviar-privatepool-uint128-overflow | arithmetic | flagged_without_class | ^0.8.19 | weirdness: flagged the version without a class | engine-candidate |
| 8 | coinbase-multiownable-remove-owner-replay | signature | unmapped_detector_fired | ^0.8.4 | assembly, dead-code, solc-version: fired, but its class does not count for the label | N-30 |
| 9 | goodentry-gevault-pricex8-overflow | arithmetic | flagged_without_class | 0.8.19 | weirdness: flagged the version without a class | engine-candidate |
| 10 | nextgen-auction-timestamp-boundary | time-manipulation | flagged_without_class | ^0.8.19 | weirdness: flagged the version without a class | engine-candidate |
| 11 | nextgen-core-mint-reentrancy | reentrancy | file_level_only | ^0.8.19 | structural: a finding of a counting class was in the file, not in the labelled function | function-attribution |
| 12 | nextgen-randomizer-rng-tokenhash | business-logic | no_capability | ^0.8.19 | none: no engine claims this class | engine-candidate |
| 13 | oz-ecdsa-compact-malleability | signature | no_capability | ^0.8.0 | none: no engine claims this class | engine-candidate |
| 14 | oz-erc1155supply-reentrancy | reentrancy | no_capability | ^0.8.0 | structural, slither: claims this class but raised nothing that counts | engine-candidate |
| 15 | oz-governor-proposal-frontrun | front-running | no_capability | ^0.8.0 | none: no engine claims this class | engine-candidate |
| 16 | oz-initializable-reentrancy | initializer | unmapped_detector_fired | ^0.8.0 | solc-version: fired, but its class does not count for the label | N-30 |
| 17 | oz-multicall-erc2771-spoofing | access-control | no_capability | ^0.8.0 | structural, slither: claims this class but raised nothing that counts | engine-candidate |
| 18 | oz-uupsupgradeable-onlyproxy | initializer | no_capability | ^0.8.0 | structural: claims this class but raised nothing that counts | engine-candidate |
| 19 | renft-create-erc1155-reentrancy | reentrancy | no_capability | ^0.8.20 | structural, slither: claims this class but raised nothing that counts | engine-candidate |
| 20 | renft-create-rentpayload-replay | signature | no_capability | ^0.8.20 | none: no engine claims this class | engine-candidate |
| 21 | renft-guard-fallback-handler | access-control | no_capability | ^0.8.20 | structural, slither: claims this class but raised nothing that counts | engine-candidate |
| 22 | renft-signer-eip712 | signature | no_capability | ^0.8.20 | none: no engine claims this class | engine-candidate |
| 23 | renft-stop-hook-dos | denial-of-service | no_capability | ^0.8.20 | none: no engine claims this class | engine-candidate |
| 24 | revert-lend-deadline-block-timestamp | front-running | flagged_without_class | ^0.8.0 | weirdness: flagged the version without a class | engine-candidate |
| 25 | revert-lend-v3oracle-decimals-overflow | arithmetic | no_capability | ^0.8.0 | none: no engine claims this class | engine-candidate |
| 26 | revert-lend-v3vault-onerc721-reentrancy | reentrancy | file_level_only | ^0.8.0 | structural: a finding of a counting class was in the file, not in the labelled function | function-attribution |
| 27 | revert-lend-v3vault-permit-token | signature | flagged_without_class | ^0.8.0 | weirdness: flagged the version without a class | engine-candidate |

## no_capability misses by needed capability (biggest first)

| capability | count | class claimed by | pairs |
|---|---|---|---|
| solidity-reentrancy | 4 | structural, slither | angle-transmuter-redeemer-reentrancy, angle-transmuter-swapper-reentrancy, oz-erc1155supply-reentrancy, renft-create-erc1155-reentrancy |
| solidity-signature | 3 | none | oz-ecdsa-compact-malleability, renft-create-rentpayload-replay, renft-signer-eip712 |
| solidity-access-control | 2 | structural, slither | oz-multicall-erc2771-spoofing, renft-guard-fallback-handler |
| solidity-arithmetic | 2 | none | angle-transmuter-libgetters-unsafe-cast, revert-lend-v3oracle-decimals-overflow |
| solidity-denial-of-service | 2 | none | caviar-ethrouter-approval-dos, renft-stop-hook-dos |
| solidity-front-running | 2 | none | caviar-factory-predictable-salt, oz-governor-proposal-frontrun |
| solidity-business-logic | 1 | none | nextgen-randomizer-rng-tokenhash |
| solidity-initializer | 1 | structural | oz-uupsupgradeable-onlyproxy |

Routed to N-30 (mapping): coinbase-multiownable-remove-owner-replay, oz-initializable-reentrancy.
Routed to function attribution (location): nextgen-core-mint-reentrancy, revert-lend-v3vault-onerc721-reentrancy.
