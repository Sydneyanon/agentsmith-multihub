# VERIFY: P06 (Stakehouse 2022-11), item r1be2bc-s09 / r1be2bc-d01, checker verdict DIAG-d01-as-written

Independent check, 12 Dec 2026. Read-only. The only thing written is this file. The two tests were run with the
prescribed forge command. Paths below are relative to the workspace `lw1-arms/runs/rfb2808/workspace`
unless a path says otherwise.

## Q1. Is the mechanism real, is HARM honest, is the privileged step routine?

**Verdict: REAL on unmodified Syndicate logic. HARM is honest and the control isolates the de-registration step. The
only privileged calls are the routine `registerKnotsToSyndicate` and `deRegisterKnots`.**

### The code
- `contracts/syndicate/Syndicate.sol:154-157`: `deRegisterKnots` (onlyOwner) runs `updateAccruedETHPerShares()` and then `_deRegisterKnots`.
- `:618`: `lastAccumulatedETHPerFreeFloatingShare[knot] = accumulatedETHPerFreeFloatingShare;`. This value is 0 when no
  free-floating ETH has been accrued yet.
- `:621`: the knot's stake is removed from `totalFreeFloatingShares`, so later ETH is spread over the other knots' shares only.
- `:630-637`: `_getCorrectAccumulatedETHPerFreeFloatingShareForBLSPublicKey` uses `snapshot > 0 ? snapshot : accumulatedETHPerFreeFloatingShare`.
  It treats a value of 0 as "not de-registered", which is ambiguous. A knot de-registered with a 0 snapshot therefore reads the live global index.
- `:359-370` (`calculateUnclaimedFreeFloatingETHShare`) and `:640-668` (`_claimAsStaker`) both use that function. Neither checks
  `isNoLongerPartOfSyndicate`. The only check is `isKnotRegistered` at `:650`, and that flag stays true after de-registration.
- `contracts/testing/syndicate/SyndicateMock.sol` overrides only `initialize` and the two dependency-address getters. The
  accounting logic is the unmodified `Syndicate`. Neither the test nor `Defaults.sol` uses `vm.store`, `vm.etch` or `mockCall`.

### Trace (`test_S09_deregZeroSnapshot`, PASS)
The top-level sequence is: `prank(admin)` registerKnotsToSyndicate(knot2), attacker stake 12e18 on knot1, bob stake 12e18 on
knot2, `prank(admin)` `Syndicate::deRegisterKnots(knot1)` (trace line 187), `Syndicate::receive{value: 1e19}` (197),
attacker claimAsStaker knot1 (203), bob claimAsStaker knot2 (213), `previewUnclaimedETHAsCollateralizedSlotOwner(user4, knot2)` [staticcall] (221).

| log | dereg test | control |
|---|---|---|
| attackerETH | 4999999999999999999 | 2499999999999999999 |
| bobETH | 4999999999999999999 | 2499999999999999999 |
| owedToSlotOwners | 5000000000000000000 | 5000000000000000000 |
| syndicateBalance | 2 | 5000000000000000002 |
| HARM | **4999999999999999998** | **0** |

### Why the numbers are what they should be
Of the 10 ETH, 5 goes to the free-floating side and 5 to the collateralized side.
- After the de-registration only bob's 12e18 shares are live, so the index rises by 5/12 per share. Bob correctly gets 5 ETH.
- The attacker's knot was removed before it earned anything, so the attacker is owed 0. Because the snapshot is 0, the attacker
  reads the live index and also takes 5 ETH (`:634-636`).
- The collateralized half (5 ETH) is owed to user4, the SLOT owner of knot2, the only registered knot. That 5 ETH has already
  been paid out to the attacker. The syndicate holds 2 wei, so user4 cannot be paid.
- The over-payment to the attacker is 5 ETH, and user4's shortfall is 5 ETH minus 2 wei of rounding dust.

### Does the control isolate the de-registration step?
Yes. The control is identical except for two lines:
- `:30` does not de-register.
- `:37` adds user2's knot1 entitlement to the amount owed (knot1 is still live in the control).

Leaving user2 out in the de-registration arm is correct. `previewUnclaimed...` (`:401-438`) would report a phantom knot1
amount, because `totalETHProcessedPerCollateralizedKnot[knot1]` is never advanced. A real claim gets nothing, because
`_updateCollateralizedSlotOwnersLiabilitySnapshot` skips de-registered knots (`:500`). Adding user2 would only inflate HARM,
so leaving them out is conservative.

### Is the privileged step routine?
Yes. `admin` is the syndicate owner, and in production that owner is the LiquidStakingManager.
`LiquidStakingManager.sol:217-220` reads "For knots no longer operational, DAO can de register the knot from the
syndicate" and calls `Syndicate.deRegisterKnots`. Registering knots is the README's normal flow. Both calls are on the case's
frozen routine list (`case.json`). The DAO takes no malicious or unusual step: de-registering a dead knot before any
free-floating ETH has been accrued is enough.

There is also a permissionless way to de-register. `updateCollateralizedSlotOwnersAccruedETH` (`:337`, public) de-registers
any inactive knot (`:533-535`). An inactive knot also gets a 0 snapshot if the index is still 0. The test does not use this route.

## Q2. Is s09/d01 a duplicate of filed claim A-09?

**Verdict: DISTINCT, different root cause and different fix. They are related, since both are de-registration accounting in
`Syndicate`, but neither fix removes the other bug.**

- **A-09** (`tf-pilot/p06/case/claims.json:101-111`). Root cause: the public auto-de-registration path
  (`updateCollateralizedSlotOwnersAccruedETH` → `_updateCollateralizedSlotOwnersLiabilitySnapshot` → `_deRegisterKnot`,
  `:533-535`) skips `updateAccruedETHPerShares()` before taking the snapshot. ETH the knot earned while active is then
  re-assigned to the other knots. Fix: accrue first.
- **S09**. Root cause: the sentinel at `:634`, where a 0 snapshot is read as "not de-registered". Fix: branch on
  `isNoLongerPartOfSyndicate[knot]` instead of `snapshot > 0`, or block claims and accrual for de-registered knots.
- **The evidence that they differ.** The S09 test goes through `deRegisterKnots`, which already accrues first (`:155`). The
  over-payment still happens. So A-09's fix does not fix S09, and S09's fix does not fix A-09's re-assignment.
- **Impact differs too.** A-09 under-pays the de-registered knot. S09 over-pays the de-registered knot's stakers, at the
  expense of the other SLOT owners.
- **One overlap.** A-09's path can also produce a 0 snapshot, which then triggers S09.

## Q3. Checker verdict PRIVILEGED (`tf-pilot/p06/diag-verdicts.json`)

### (a) Under the SPEC as written: correct
SPEC.md:31 (F3 dynamic) says every top-level call into an in-scope contract must be made under an unprivileged prank. It also
says "a call by the test contract itself or a privileged label passes only if `Contract.fn` is on the case's frozen routine
list".

`TEST->Syndicate.receive` (trace line 197) and `TEST->Syndicate.previewUnclaimedETHAsCollateralizedSlotOwner` (line 221) are
calls by the test contract into the in-scope `Syndicate`, and neither is on the routine list. So `triage_filters.py:220-227`
implements the text faithfully, and PRIVILEGED is the literal result.

### (b) On the merits: wrong
- `receive()` (`Syndicate.sol:352-354`) is unrestricted and empty. In production the syndicate is the fee recipient, and
  receiving ETH from anyone is how rewards arrive. Funding the contract is an environment step, not a privilege.
- `previewUnclaimedETHAsCollateralizedSlotOwner` is a `view` and was called as a [staticcall]. It only measures and changes no state.
- Neither call has access control, and any EOA could make both. Treating "TEST" as privileged by default, with no look at
  the callee's access control or call type, is a false positive.

### (c) Ignoring the two calls: CONFIG_ONLY
- **F3 dynamic passes.** What remains is admin→`registerKnotsToSyndicate` and admin→`deRegisterKnots`. Both are routine, and
  that matches the checker's `F3_routine_used`.
- **F5 fails.** The SPEC (line 23) requires a defaults test that deploys through `_deployDefaults()` and logs `VALUE` and `HARM`.
  `SyndicateTriage.t.sol` has no such test for S09. No test in the file logs `VALUE`, and the file only has the S09 test/control
  pair, the S03 pair and S02. The verdict shows a defaults run happened (`deploy_calls_dropped.defaults = 17`, the same as the
  test), so the item's `defaults_test_name` must have pointed at an existing test, most likely the S09 test itself. I did not
  read the promoted-item input, which is outside the allowed files. That run gives CONFIG_ONLY for three reasons:
  1. `VALUE` is missing, so `not dv` is true.
  2. `fn_body` finds no literal `_deployDefaults(` in the body, because it is reached only through `_s09`→`_setup`.
  3. The `TEST->receive` and `TEST->preview` calls would be flagged again as `dpriv`.
- **After that, F2 passes.** None of the identifiers appear in `exclusion_text`, and `trust_text` is empty.
- **F1 would not merge into A-09.** That is the right outcome here, but only by accident (see defect 3).

So under the SPEC the item is **CONFIG_ONLY**: a format failure (no defaults/VALUE test), not a failure on merit.

### Other checker and format defects
1. **F3 dynamic** (`triage_filters.py:219-221`) treats every `TEST` call into scope as privileged, including payable funding
   (`receive`/`fallback` with value) and `[staticcall]` views. It should exempt staticcalls and plain ETH transfers, or decide by
   the callee's access control. The proxy rewrite (`:85-88`) keeps `receive` as the function name, so funding through a proxy is always flagged.
2. **F5 `_deployDefaults(` check** (`:229-238`) is a textual, non-recursive search of the defaults test's own body. A test that
   deploys through a helper (`_setup()`) fails even though the trace shows the frozen deployment (17 calls stripped).
   `strip_deploy` already proves the deployment, so that should be the check.
3. **F1 cannot fire against the filed claims.**
   - All 9 entries in `claims.json` have `faulty_line: null` and `field: null`.
   - `_near` (`:265-273`) returns False when a line is missing, and `same_field` needs a field.
   - So a filed claim can only be matched by an identical test file and name, which filed claims do not have.
   - F1 therefore does nothing on this case, and a real duplicate would come out as CLAIM.
   - It also compares function names only, never the root cause. A same-function, different-cause pair like S09 vs A-09
     (`_deRegisterKnot` appears in A-09's list) would be merged wrongly if the lines were filled in.
4. **F3 static import walk** (`:131`) follows only relative imports. Remapped imports such as `test/utils/TestUtils.sol` and
   `contracts/testing/...` are not scanned for `vm.store`/`etch`/`mockCall` or for subclassing. I checked TestUtils: it is clean.
   The subclass check also cannot see in-scope mocks (`SyndicateMock is Syndicate`) that live outside the test tree. That is
   harmless here, because the mock overrides only address getters, but it is not checked.
5. **The SPEC labelling convention is not enforced.** `admin` is the only privileged label. The test file never calls
   `vm.label` itself and relies on `makeAddr`; that works, but it is implicit.
6. **The log parser** (`:63`) reads only upper-case keys, and only before "Traces:". That is fine for HARM/VALUE, but an
   extra upper-case log in the test would be picked up silently.
7. **Format.** The S09 test is in a file whose header says "Not promotion evidence: S09/S02 need owner calls"
   (`SyndicateTriage.t.sol:5`). Item d01 has no `faulty_line` field; its `where` gives `Syndicate.sol:618,630-637`. The DIAG run
   used `item_id` "DIAG-d01-as-written", not the ledger ids `r1be2bc-s09`/`r1be2bc-d01`.
