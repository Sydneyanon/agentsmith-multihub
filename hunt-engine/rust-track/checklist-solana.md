# Solana / Anchor checklist for the first-pass reviewer

Built from PLAN.md section 6 with every line that was backed ONLY by a practice contest (pump-science, woofi-solana,
coded-estate) removed, and their citations stripped, so the practice runs are not handed their answers.
Lines marked [no data] come from general knowledge, not judged findings.

1. Every token, mint or vault account passed in: is it tied to stored config (`mint == allowed_mint`, `has_one`,
   `address =`, seeds)? (orderly-solana H-01, zetachain H-05)
2. Accounts that must belong together (position and collateral, loan and claim) checked against each other, also when
   the attacker opens two positions in one transaction? (lavarage H-02, H-01)
3. If the program inspects other instructions in the transaction (sysvar instructions), does it check their program
   id, accounts and amounts, not just that they exist? (lavarage H-01)
4. Can the caller pass themselves as fee recipient, beneficiary or treasury? (lavarage M-02)
5. Who may call each create/init/config instruction? Is the authority constraint on init the same as on later use? [no data]
6. PDA signer seeds: every seed plus the bump? Is the signer PDA per user/position, or one shared authority that can
   sign for anyone? (orderly-solana H-02)
7. Same account passed in two slots (from == to, self-transfer): Anchor writes each copy back at exit, last write wins. (acala H-01)
8. Can an attacker create first an account the protocol later creates with `init` (ATA, escrow, PDA with guessable seeds)? [no data]
9. Is every config field set at initialize also changeable where the docs say, and read from the same place? [no data]
10. Lamport checks: rent-exempt minimum included or excluded consistently? [no data]
11. Piecewise fee/price formulas: continuous at every boundary? Fees taken after the final price adjustment? [no data]
12. Mints with a freeze authority, or token-2022 extensions (transfer fee, transfer hook) on accepted mints? (lavarage M-01)
13. Cross-chain gateways: every forwarded field covered by the verified signature; nonce bound to the signer key? (zetachain M-19, M-31)
14. Writable/signer flags used by off-chain builders match the `Accounts` struct? (zetachain M-09)
15. Lending: LTV includes accrued interest; minimum position size; rate change under an open loan? (lavarage H-03, M-04, M-03)
16. Arithmetic: `overflow-checks` in release; `checked_*` panics that lock funds; u64 too narrow; wrong rounding
    direction; integer division before multiplication. (superposition H-06, H-04; dango-dex H-01, M-03; mantra-dex H-07)
17. CPI target program ids fixed (never from the caller); owners re-checked after CPI; `remaining_accounts` validated. [no data]
18. Unchecked accounts (`UncheckedAccount`, `AccountInfo`, `/// CHECK:`): what stops a fake account with the same layout? [no data]
19. Slot/timestamp based logic: what changes when the clock jumps between phases? [no data]
