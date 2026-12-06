# SCOUT-1 tool-fit check (practice project 2022-02-foundation)

**Project.** 2022-02-foundation (code4rena; commit `4d8c8931ba`; 17 in-scope files, 4,040 lines).
- It is outside the sample. FEEDER-1 and HUNTER-2 already used its findings.
- Its 12 H/M findings in DEV-LIB fall at 8 graded locations, plus 8 findings excluded as earlier picks.
- All were used here, openly, to judge the tools.

**What was read.** MAP.md, map.json, CHECKLIST.md and arm E's top 5. Nothing from the sample's findings was used to change a
tool.

## Map: what a scout needs at each known location

All 16 practice findings are located by function. For each one, MAP.md names the function and gives its line range. Each also
shows the fact that leads to the bug:

| finding (location) | what MAP.md shows there |
|---|---|
| FETH `approve` | entry point, `who: anyone`, writes the allowance |
| FETH `withdrawFrom` | `who: anyone`, `writes: +accountToInfo`, `moves: to.sendValue(amount)` (the map does not show the order of writes and moves) |
| NFTMarketPrivateSale `buyFromPrivateSaleFor` | `uses: ecrecover`; no nonce or used-signature state in `writes` |
| LockedBalance `set` | `unchecked` |
| NFTMarketCreators `_getCreatorPaymentInfo` | its loops (`i < _recipients.length`, ...) and external calls (`royaltyInfo`, `getRoyalties`, ...); Slither SSA names such as `i_scope_4` leak into loop text |
| NFTMarketReserveAuction `adminAccountMigration` | the privileged role and what it writes |
| NFTMarketOffer `makeOffer` / `_acceptOffer` | FETH calls, writes to the offer, the order of moves |
| SendValueWithFallbackWithdraw `withdraw*` | `_sendValueWithFallbackWithdraw`: `user.call{gas: gasLimit, value: amount}`, writes `pendingWithdrawals` |
| NFTMarketFees `_getFees` (internal view) | named under `other functions` with its lines; no detail |

## Gaps found and what was done

| # | gap | fix |
|---|---|---|
| 1 | Modifiers that check configuration (`onlyValidAuctionConfig`, `whenNotPaused`, ...) were listed as privileged roles. | **Fixed.** Role modifiers must check the caller's identity; modifiers named like valid/config/initiali/state/when/not are kept as plain modifiers. |
| 2 | Slither temporaries (`TMP_12`, `REF_3`) showed up as call targets, and `require(bool,string)(x,msg)` printed in full. | **Fixed.** Targets are named by type (`IERC20(…).transfer`); guards print as `require(x)`. |
| 3 | `if (cond) revert` in logic branches was counted as an access check. | **Fixed.** Only identity checks count (msg.sender / `_msgSender()` comparisons, or calls with role-like names). |
| 4 | Slither's SSA pass crashed on foundation (an AssertionError) and lost every fact. | **Fixed.** The crash is caught per contract and listed in `ssa_failed`; the facts that do not need SSA are kept (1 contract on foundation). |
| 5 | Entry points showed only their own writes and calls, not those made through internal helpers. | **Fixed.** `reach_writes`, `reach_calls` and `reach_moves` follow internal calls and are marked `+`. |
| 6 | A loop bound read from an external call's return value (`_getCreatorPaymentInfo`) appears only as "bound reads storage/param". | **Open.** The loop and the call are both listed, but the link between them is not. |
| 7 | Internal functions get no transitive reach facts, and read-only internals get no detail beyond name and lines. | **Open.** Kept out on purpose to stay inside the token budget. |
| 8 | Variable reads are not listed (only writes). | **Open.** Same reason as #7. |
| 9 | The checklist is built from 2023-2025 exploits. Most 2021-22 contest H/Ms are protocol-specific logic, DoS or missing input validation. | **Disclosed, not filled.** A "Not covered here" section says so. Cues written from DEV-LIB contest findings would leak the sample's answers, so none were added. |
| 10 | Exact pragmas for unpinned solc versions (blur and velodrome use `0.8.13`) failed to compile. | **Fixed.** A same-line `^` relaxation is tried, and the nearest pinned version above is used (0.8.14). The map marks this as `slither-relaxed-pragma`. |
| 11 | Velodrome's full map was about 15k tokens. | **Fixed.** `renderWithinBudget` summarises in levels (0-3) and never cuts. Velodrome renders at level 3, about 12.6k tokens. |
| 12 | Slither's SSA renames (`i_scope_4`, `_recipients_scope_1`) appear in loop conditions. | **Open, cosmetic.** The line number points at the source. |

## Checklist

`tools/CHECKLIST.md` is 6.5k characters (about 1.8k tokens):
- 7 cross-cutting questions;
- 16 technique classes, each with 2-5 "look for" cues and the MAP.md field that answers it.

Two practice findings match a cue directly:
- the signature with no nonce, which matches "Signatures";
- the ETH send before writes, which matches "Reentrancy".

The rest are protocol logic, which gap #9 covers.

## Arm E on the practice project

See `E-arm.md`. The engines' top 5 is a single Structural reentrancy result repeated over five FETH functions, and it hits 0 of
the 8 locations. This is recorded and not tuned.

## Map fidelity across all 12 projects (final code)

| project | role | fidelity (files) | MAP.md approx. tokens | detail level |
|---|---|---|---|---|
| 2021-04-marginswap | sample | 6 slither, 13 text | 8.1k | 0 |
| 2021-09-defiProtocol | sample | 1 slither, 2 text | 2.5k | 0 |
| 2021-10-defiProtocol | sample | 1 slither, 2 text | 2.5k | 0 |
| 2021-12-perennial | sample | 23 slither | 7.4k | 0 |
| 2022-03-prepo | sample | 18 slither | 5.1k | 0 |
| 2022-05-velodrome | sample | 17 slither (relaxed pragma) | 12.6k | 3 |
| 2022-08-fiatdao | sample | 5 slither | 1.9k | 0 |
| 2022-08-rigor | sample | 9 slither | 6.0k | 0 |
| 2022-09-vtvl | sample | 4 slither | 1.5k | 0 |
| 2022-10-blur | sample | 10 slither (relaxed pragma) | 2.5k | 0 |
| 2022-11-frankendao | sample | 6 slither | 4.8k | 0 |
| 2022-02-foundation | practice | 17 slither | 6.7k | 0 |

**Sample total:** 100 of 117 in-scope files compiled; 17 use the text fallback.
- **marginswap:** the public repository lacks interfaces it imports (`IWETH` and others).
- **defiProtocol:** "Identifier not found or not unique" in 2 of its 3 files.

Token counts are characters / 3.6.
