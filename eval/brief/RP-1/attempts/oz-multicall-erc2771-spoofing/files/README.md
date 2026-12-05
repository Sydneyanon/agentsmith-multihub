# Multicall + ERC2771Context address spoofing

The vulnerable `Multicall.multicall` delegatecalls each `data[i]` verbatim. When
the contract also uses ERC2771 meta-transactions, `_msgSender()` reads the trailing
20 bytes of calldata as the sender whenever the caller is the trusted forwarder.
Because the sub-call bytes are fully attacker-controlled, the attacker appends any
address and spoofs `_msgSender()`. The fix re-appends the genuine forwarder context
to every sub-call, neutralising the attacker-supplied suffix.

## Tests
- `test_directClaimAttributesRealCaller` — sanity check: a plain `claim()` (no
  forwarder, no multicall) is attributed to the real caller. Passes on both the
  vulnerable and fixed versions.
- `test_senderSpoofedThroughMulticall` — proof. A forwarder-routed multicall whose
  sub-call has a victim address appended causes `lastClaimer` to become the spoofed
  victim on the vulnerable code (assertion passes). On the fixed code the real
  context is re-appended, so `lastClaimer` is not the victim and the assertion fails.
