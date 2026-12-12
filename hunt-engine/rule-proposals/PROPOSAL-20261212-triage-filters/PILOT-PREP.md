# Pilot preparation: stopped before any agent ran (12 Dec 2026)

TSK approved a 0.2M-token pilot with the checker and SPEC frozen throughout. While building the frozen inputs for the
pilot case (Basin, C4 2024-07, from practice run practice-2024-07-basin-20261208-191908: 12 dismissed items, not in
the v1 / LW-1 sets, holdout, sealed sets or bounty list), two checker gaps showed up. No agent has run; no tokens spent
on the pilot; the checker (`tools/triage_filters.py`, commit f95c3ff) is unchanged.

1. **Proxies hide the entry function.** Basin's in-scope Well is used behind an ERC1967 proxy. Forge prints the
   top-level call as `WellUpgradeable::fallback(...)`; the real function (`addLiquidity`, `swapFrom`, ...) appears only
   one level down. F4 ("every entry function appears as a top-level call") would mark every real Basin item
   NOT_DEMONSTRATED. Proxies are common in real targets, so this also affects the fresh-set test.
2. **Deployment inside the defaults test counts as privileged.** `_deployDefaults()` is called in the defaults test
   body, so deployment calls made by the test contract into in-scope contracts (for example Wildcat's HooksFactory and
   ArchController) are treated as privileged steps, and F5 would mark every item CONFIG_ONLY. Basin avoids this only
   because its factory (Aquifer) is out of scope.

A checker change was attempted for gap 1 and was refused by the session's safety check; it was not retried by another
route. Fixing either gap changes the frozen checker, so it needs TSK's word, a unit test per gap, and a new freeze
before the pilot starts.

Prepared and kept (scratch, not committed): Basin workspace copy with a frozen `Defaults.sol` (WellUpgradeable bored by
the Aquifer behind an ERC1967 proxy, Stable2 + Stable2LUT1, two 18-decimal tokens, no pumps) and a passing smoke test.
