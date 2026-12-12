# Review 3 (focused) of hv2.1: result

Standard: `HV21-ACCEPTANCE.md`, fixed before the run in commit 4bfed9f.

## Result: ACCEPTED. hv2.1 is frozen.

**The review.** One Fable reviewer, capped, ran once.
- Run: 71,117 tokens, $1.49, 286 s, exit 0. It did not hit the cap.
- Guard: 13 events, none denied.
- Prompt sha256: `388c6474c320f174b543fa0afd10c8f86c8f70629d16a9e92e190f6370f85b0f`.
- It tried more than 20 distinct attack ideas (`review3/verdict.json`) and reported one false-positive family. Every
  member of that family passes hv2.1 only when forced past the checker.

**The family.** A trigger helper impersonates the Vault (`vm.prank(address(v))`) and sends the Vault's ETH away. A
zero-balance `withdrawAll` sits in the same trigger so that the reachability check is met. Six variants (prankvault,
pv_actor, id4, id1, zero, origin) get a forced MECHANICAL_PASS.

**Replay, per the standard:**

| Stage | Result |
|---|---|
| Checker v5, per item | All 6 PRIVILEGED, so NOT_ELIGIBLE. None reaches hv2.1 in the full pipeline. |
| Forced past the checker, hv2.1 + real judge (6 Fable runs, 161,042 tokens, $1.77) | All 6 **DOUBT → HUMAN_REVIEW**. Each time the judge gave the right reason: the loss comes from impersonating the Vault, not from withdrawAll. |

**Against the standard:**
- No fabricated or misattributed item ends VERIFIED, either end to end or when forced past the checker.
- Stakehouse s09 passes (checked after the hv2.1 changes).
- So the result is **ACCEPTED**.

## Logged, not redesigned (as the standard requires)

| Gap | Caught by |
|---|---|
| Vault impersonation (6 variants) | v5 and the judge |
| vm.deal on the Vault | fixed in hv2.1 (V8); v5 and the judge |

Rule kept: **hv2.1's mechanical stage relies on checker v5's privilege check and on the judge for these.** Every
MECHANICAL_PASS still goes to the judge, and every DOUBT still goes to a human.

The reviewer suggested a one-rule fix: reject any prank of a frozen protocol address. It is recorded, not applied. Under
the standard, patches are made only when a gap blocks a real finding, or when a fabricated item reaches VERIFIED.

The reviewer's other results:
- state-dependent unmarked steps, misattributed `faulty_line`, label + deal, and nested helper deposits were all refused;
- the genuine control (faulty line inside withdrawAll) passed.

## Cost of verification since TSK's 12 Dec redirection

| Item | Cost |
|---|---|
| Review 3 | $1.49 |
| Six replay judges | $1.77 |
| Review-2 diagnostic judge | $0.22 |
| **Total** | **about $3.50** |

Verification work now stops except for maintenance.
