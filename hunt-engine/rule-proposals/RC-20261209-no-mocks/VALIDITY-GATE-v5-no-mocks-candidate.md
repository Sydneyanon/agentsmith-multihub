# Validity gate, Version 5 candidate: no mocks on the harm path (RC-20261209-no-mocks)

VALIDITY-GATE.md Version 4 stays as written in every rule. This candidate adds one rule and changes nothing else.

### Rule M. A proof that needs a stand-in cannot be CERTAIN
Before the lists are made (v4 Rule 5), every surviving claim's test and its imports are scanned for stand-ins:
`vm.mockCall`, `vm.mockCallRevert`, `vm.etch`, `vm.store` on a contract the attacker does not control, `deal` of a
token to anyone but the attacker's own starting funds, and any contract defined in the test tree (name or path
containing Mock, Fake, Stub, Harness, or declared in the test file) that is called on the path from the attacker's
first action to the asserted harm.

- **M0, none on the harm path:** no change; v4 Rule 5 decides the list.
- **M1, a stand-in for something OUTSIDE scope** (a token, oracle, bridge endpoint, entropy source): the claim may be
  at most PROBABLE unless the test also runs against the real dependency's code at a pinned version (vendored source
  or the engine's offline copy, never a live network) or the stand-in is shown line by line to do only what the real
  one does (quote the real code). The engine's LayerZero offline endpoint and `HuntMockToken` count as M1.
- **M2, a stand-in for IN-SCOPE code, or storage written directly to reach the starting state:** the claim goes to
  LEADS, with the reason "the state was set by hand, not reached".

The scan result is written per claim to `gate/mocks.json` {claim, level, stand_ins: [{what, line, replaces}]} and the
judges are shown it. A judge may lower a level's list but not raise it. Nothing is dropped by this rule.
