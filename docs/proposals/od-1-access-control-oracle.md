# OD-1: access-control reproduction without an ABI-readable role (proposal)

**Status: PROPOSAL for owner decision. Nothing in this document is implemented, registered or measured.** No oracle, template,
control or success criterion changes until the owner decides. The frozen files (`registry.ts`, `template-author.ts`, `derive.ts`,
byte-identical to `88031fc`) stay untouched. `crytic/not-so-smart-contracts` is development data only and is not used to evaluate
anything proposed here.

## 1. The measured limit

On the 16 distinct access-control anchors of `crytic/not-so-smart-contracts` @ `020dbdb`, neither the frozen template
`T-AC-ROLE@1` nor the candidate `T-AC-ROLE@2` produced a measurement (`eval/dev/template-candidate-ac-role-2/RESULT.md`). The
documented bug K5, `Unprotected.changeOwner(address)`, stops at `unsupported_by_model: no role getter (a view with no inputs
returning address) to read`. The source keeps the role in `address private owner`.

## 2. What actually requires the getter (found by reading the frozen code)

| layer | what it says | needs a getter? |
|---|---|---|
| oracle `O-PRIV-B@1` (**primary**) | "after the attack call, the attacker completes a probe call that reverted for the same attacker before it"; probes are every state-changing ABI function **with no inputs** other than the anchor | **no**: it is behavioural |
| oracle `O-STATE@1` (secondary) | "a role getter returns the attacker" | yes |
| template `T-AC-ROLE@1`, applicability | "anchor has no inputs; the constructor has no inputs; **at least one role getter exists**" (`template-author.ts` line 99) | yes, as a gate |

So the getter is required by the template's **applicability gate**, which exists for the secondary oracle. It is not required by
the primary oracle. That is the first of two separate causes.

The second cause is in the primary oracle's measurement: probes must take **no inputs**. In K5 the only function that the role
guards is `changeOwner_fixed(address)`, which takes an input. With the gate lifted, `O-PRIV-B@1` would have no probe for K5. It
could not fire, and its outcome would be inconclusive, not supporting.

Both causes have to be addressed for K5-shaped code (private role, guarded functions with arguments). This is common in older
contracts. Modern `Ownable` exposes `owner()`, so whether either change matters on current code is NOT MEASURED.

## 3. Options

### A. Template change only: `T-AC-ROLE@3`, getter optional (oracle unchanged)

- Applicability: drop "at least one role getter exists". When none exists, the secondary `O-STATE@1` is reported as **not
  measured** (never as not firing). The primary `O-PRIV-B@1`, its controls (C-NOOP, C-PRIV) and the witness are unchanged.
- Gain: anchors with a private role but a **no-input** guarded function to use as a probe.
- K5: **not** recovered (its probe takes an argument).
- Risk: low. The oracle definition, controls and thresholds are untouched; only which anchors are attempted changes.

### B. Oracle version `O-PRIV-B@2`: probes that take arguments, under a fixed argument policy

- Measurement: probes are the state-changing ABI functions other than the anchor whose inputs are all in a fixed policy. The policy
  is fixed before any measurement and is the same as the template candidate's (`candidate-ac-role-2.ts`): an `address` gets the calling account, `bool`
  gets `true`, an integer gets `1`, `bytesN` gets `0x01` repeated. Anything else excludes the probe.
- Proposition, controls and threshold are unchanged in wording. The deployer's probe must succeed before the attack (C-PRIV), the
  attacker's must revert before it (C-NOOP), and the attacker's must succeed after it.
- Why this is a new oracle version, not a tweak: it changes **what is measured** (which calls count as probes). Under the
  oracle proposal (OD-1, OD-10, OD-12) that is an owner decision with an independent reviewer.
- Known false-firing modes, to be tested before any use:
  1. A probe that succeeds after the attack for a reason other than privilege: for example, the attack changed a state precondition
     of the probe, not who may call it. This is exactly the state-dependent case that Brain rule H2 asks about. C-PRIV does not
     catch it, so it needs a new control: the **honest account's** probe outcome must not change, or the firing is reported as
     availability-changed, not privilege-gained.
  2. An argument value that makes the probe revert for everyone (C-PRIV catches it).
  3. A probe whose argument is the calling account (`changeOwner_fixed(attacker)` when the attacker calls it): after the attack, that probe re-asserts the
     attacker's role. This is acceptable, because the proposition is that the attacker can now complete a call it could not
     complete before.
- K5: expected to become measurable (attack `changeOwner(attacker)`, probe `changeOwner_fixed(attacker)`). That expectation comes
  from reading a seen repository and is **not** evidence; it must not be used to tune the policy.

### C. Read the role from storage through the compiler's storage layout

- `vm.load` at the slot from solc's `storageLayout` output (never from the parser, per the oracle proposal section 3.1).
- Needs a cheatcode allow-list addition (OD-10, a new oracle version) and layout handling for packed slots, proxies and mappings.
- It measures state, not behaviour, so it would be an `O-STATE` variant with a `state_change` tier, weaker than O-PRIV.
- **Not recommended now.** A and B recover more, more strongly, with no new cheatcode.

### D. Status quo

Keep abstaining. Honest and cheap; the access-control reproduction rate on old contracts stays near zero.

## 4. Recommendation

Approve **A** and **B** for design and stand-in tests only, as `T-AC-ROLE@3` with `O-PRIV-B@2`, adding the honest-account control
(B.1). Keep **C** deferred. Evaluate as follows, each step preregistered:

1. Twin qualification on new synthetic fixtures written for this purpose: private owner with no-input and with argument-taking
   guarded functions; vulnerable and guarded twins; a state-dependent decoy (B.1) that must **not** fire as privilege.
2. Unchanged results for the existing development fixtures under `T-AC-ROLE@1`. The frozen template stays registered as it is.
3. Real-code measurement only on a repository not yet seen, chosen by a rule fixed beforehand (for example under heldout5 once
   O1–O8 are decided). Not on `not-so-smart-contracts`.
4. Use as evidence only after an independent review of the registration (OD-12).

## 5. Relation to the Brain's measurement-only experiments

The Brain's `X-TWO-CALL@1-experiment` and `X-STATE-SEQUENCE@1-experiment` already run "call, then check whether another call's
success changed", with snapshot isolation. They showed the mechanics on synthetic fixtures. They are **not oracles**, are
**never evidence**, are not registered, and cannot stand in for `O-PRIV-B@2`. The state-sequence experiment's per-account
direction (`locked` / `unlocked` / `unchanged` for two unprivileged accounts) is the shape proposed for control B.1. Reusing the
idea, not the code, is part of the proposal.

## 6. Decisions requested

| id | decision | proposed |
|---|---|---|
| OD-1a | `T-AC-ROLE@3`: the role getter becomes optional; without one, O-STATE is "not measured" | approve for design and stand-in tests |
| OD-1b | `O-PRIV-B@2`: probes may take arguments under the fixed policy, with the honest-account control | approve for design and stand-in tests |
| OD-1c | storage-layout read (`vm.load`) | defer |
| OD-1d | evaluation order in section 4, real code only on unseen repositories | approve |
