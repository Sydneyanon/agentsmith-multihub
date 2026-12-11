# Reverting token callback lets the same withdrawal proof be finalised twice

**Where:** src/Portal.sol finalize(); src/Escrow.sol pending()

**Observed:** Test: recipient contract reverts on the first callback. Escrow.pending[recipient] is 100 ETH while processed[hash] is false. finalize() is called again with the callback succeeding: recipient withdraws 100 ETH directly and a further 100 ETH from pending. Escrow for the route is 100 ETH short. The test runs the second finalise 5 days after the root was posted.
