# nextgen-randomizer-rng-tokenhash

Tests (test/RandomizerRNGHash.t.sol):

- `test_tokenHashIsRawWordAndIgnoresTokenId` (proof): two tokens minted through the core mock receive the same random word from the arRNG controller mock; the token hashes stored in core via `fulfillRandomWords` are identical and equal the raw random word, showing no hash is computed and the token id is dropped. On a fix that hashes (keccak256) the packed data, the hashes differ and the assertion fails.
- `test_fulfilmentStoresHashForToken`: sanity check that the request/fulfil flow maps request to token and writes a non-zero hash for the right token and collection.

Stubs: smart-contracts/ArrngConsumer.sol, Ownable.sol, INextGenCore.sol, INextGenAdmins.sol.
