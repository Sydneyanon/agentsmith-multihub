# Template candidate T-AC-ROLE@2: result

Run once on 2026-12-03 under [RULES.md](RULES.md) (committed first, at `0a04533`). Numbers are in [result.json](result.json).

## The prediction did not hold

Predicted: of the "takes parameters" abstentions, at least 1 becomes a measurement. **Observed: 0 of 4.** The candidate authored
and ran no harness on any of the 16 distinct access-control anchors of this repository.

| Anchor that the frozen template refused for its parameters | Why the candidate still abstains |
|---|---|
| `Unprotected.changeOwner(address)` (documented bug K5) | no role getter: `owner` is not readable through the ABI |
| `NEW_YEARS_GIFT.SetPass` | no role getter |
| `NEW_YEARS_GIFT.GetGift` | a `bytes` parameter, outside the argument policy |
| `RaceCondition.buy` (counted by its stored reason) | the constructor takes parameters |

The doubt recorded beforehand was the accurate part: K5 stops at the role-getter requirement.

## What was learned

1. The frozen author reports the first failing condition only. "Takes parameters" hid a second condition on every affected anchor,
   so the abstention count by stated cause overstates what a single fix can recover.
2. On this repository the binding limit of access-control reproduction is the oracle, not the call encoding: both O-STATE and
   O-PRIV-B need something observable through the ABI (a role getter, or a probe the deployer can use), and old contracts with a
   private owner offer neither. Lifting that needs a new oracle version, which is an owner decision under the oracle proposal
   (OD-1), not a template tweak.
3. The candidate itself is sound where it applies (twin qualification on real forge: fires on the vulnerable parameterised setter,
   rejected by the guarded twin), but its measured gain here is zero. It stays a candidate. It is not promoted, not registered and
   not iterated on this repository: a second attempt against the same code would be tuning.

## Not concluded

Nothing about other repositories, where public role getters are common (modern `Ownable`). Whether the candidate helps there is
NOT MEASURED.
