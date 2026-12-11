# LW-1 development results (11 Dec 2026)

`lost_write.py` was developed against two things only: the GTE contest repository and synthetic cases written for
this tool (`tests/cases`). No other contest's lost-write bugs were looked at. All runs are offline and historical.

## Test suite

`python3 -m pytest -q tests` gives **50 passed** out of 50 tests:
- 23 synthetic positives (18 kind a, 5 kind b);
- 24 synthetic negatives (near misses, including copies that are only read, copies written back as a whole, by
  field, through a helper or after a loop, copies returned and stored by the caller, view simulations, copies dying
  on revert paths, deletes, and fields written through library storage pointers);
- the GTE positive;
- 2 checks: the case count, and the schema, sort order and determinism of the output.

Every positive must produce exactly its marked leads and nothing else. Every negative must produce zero leads.

## GTE: code-423n4/2025-07-gte-clob @ 92a8839

The default scope is `contracts/`: 15 files and 3,690 lines, which includes `launchpad/` even though it is outside
the contest's scope.txt. The run takes 7.5 s, and two runs give byte-identical output. There are **2 leads**:

| id | kind | conf | location | field | verdict |
|---|---|---|---|---|---|
| LW1-a-309a71b285 | a | high | contracts/clob/types/Book.sol:281 `BookLib._updateLimitPostOrder` | prevOrderId | **Real: this is H-01.** |
| LW1-b-b05c1acb41 | b | low (init-only) | contracts/launchpad/Distributor.sol:29 | Distributor.launchpad | True observation, not a bug: the variable is set in `initialize` and read by `onlyLaunchpad`. |

The evidence for the H-01 lead reads: "memory value stored to storage (Book.sol:269); .prevOrderId assigned here,
not written back to storage before end of CLOB._executeAmendNewOrder (+1); Order.prevOrderId read from storage at
Book.sol:320 (_updateLimitRemoveOrder)".

How the tool reaches it:
1. `_updateBookPostOrder` stores the memory `order` (line 269), which links it to storage.
2. `_updateLimitPostOrder`, called afterwards from `addOrderToBook`, assigns `order.prevOrderId` (line 281).
3. The summary carries that write up through `addOrderToBook` and the CLOB callers (`_executeBidLimitOrder`,
   `_executeAskLimitOrder`) to where the `newOrder` local dies, with no write-back on the way.
4. `_updateLimitRemoveOrder` reads `order.prevOrderId` through a storage pointer (line 320).

The lead is found even though `Order.prevOrderId` has a storage writer elsewhere (line 326), which is why a pure
reader-without-writer table would miss it.

With the contest's scope directories (`--scope contracts/clob --scope contracts/account-manager --scope
contracts/router --scope contracts/utils`; 12 files, 3,226 lines), the only lead is H-01.

## Sanity runs: well-known code, false-alarm load

| Codebase (pinned) | In-scope files / lines | Run time | Leads | high/medium | low (init-only) | Real bugs |
|---|---|---|---|---|---|---|
| Uniswap v3-core @ d8b1c635c275d2a9450bd6a78f3fa2484fef73eb | 18 / 2,562 | 3.5 s | 0 | 0 | 0 | - |
| OpenZeppelin Contracts v5.0.2 @ dbb6104ce834628e473d2173bbc9d47f81a9eec3 | 88 / 14,973 | 18 s | 6 | 0 | 6 | 0 |
| Aave v3-core v1.19.1 @ cad2cebab99271717f76b37e53313ff21bcb56a7 (extra) | 66 / 12,547 | 18 s | 9 | 0 | 9 | 0 |

There are **0 high/medium false alarms** on about 30,000 lines. Every lead is a low-priority init-only (kind b)
observation, and each one is factually true (the variable is set only in a constructor or initialiser and read
later). None of them is a bug.

OpenZeppelin:
- ERC20 `_name` and `_symbol`, ERC721 `_name` and `_symbol`, and Governor `_name`: set in the constructor.
- ERC1155 `_uri`: set by internal `_setURI`, which in scope is called only from the constructor. Derived contracts
  may call it, so this is a heuristic artefact.

Aave:
- the vendored OZ ERC20 `_name` and `_symbol`;
- PoolConfigurator `_addressesProvider` and `_pool`;
- PoolStorage `_maxStableRateBorrowSizePercent`;
- AToken `_treasury` and `_underlyingAsset`;
- DebtTokenBase `_underlyingAsset`;
- EIP712Base `_domainSeparator`.

All of them are set in `initialize`.

Raw kind-a candidates before the storage-read filter: 0 in Uniswap and OZ, 1 in GTE (H-01). Aave had 14 at first.
They came from its out-of-scope mock, `MockReserveConfiguration`, where `config = configuration; config.setX();
configuration = config;` stores the copy back. They exposed a missing case (a whole state variable assigned from a
memory copy was not seen as a write-back), which was fixed. After the fix, Aave has 0.

The clean sanity runs say little about recall. The code bases have almost no modified memory copies of storage.
Recall on unseen real cases is untested by design; that is the blind set's job.

## Run time and determinism

Run times include forge and solc compilation and are all under 20 s; a ~5,000-line codebase takes about 7 s.
For each of the four codebases, the output of two consecutive runs was compared with `cmp` and was identical.
