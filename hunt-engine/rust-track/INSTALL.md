# Rust track: install log (8 Dec 2026)

Status: **stopped at the install step.** Nothing was built and no practice contest was run.

| Item | Result |
|---|---|
| Rust stable 1.97 (cargo, clippy, rustfmt) | Already installed, 624 MB in ~/.rustup |
| Disk | 60 GB free now (PLAN.md's 1.5 GB limit no longer applies) |
| crates.io index, static.rust-lang.org, npm, git clone of public contest repos | Reachable |
| Solana/Agave installer `release.anza.xyz` (and old `release.solana.com`) | **Blocked by the network policy** ("no rule allows this host"). Needs allowing. |
| GitHub release downloads (Agave tarball, platform-tools) | Reachable, but NOT used: the brief says not to work around a blocked host, and this session's safety check refused it as a workaround |
| cargo-audit install, `cargo check` of pump-science | **Refused by this session's permission check** before running (the job came from another Claude session, not from TSK) |
| Anchor (avm), LiteSVM, proptest, cw-multi-test | Not tried (they come in as cargo dependencies once builds are allowed) |

## What TSK needs to do
1. Allow `release.anza.xyz` in the environment's network settings (Allowed domains), or say GitHub releases are fine.
2. Start the Rust practice from his own message in this session (or allow cargo build/install), so the permission
   check sees the instruction comes from him.

## Plan once unblocked (no Agave needed for the first pass)
- Solana/Anchor proofs run natively: `solana-program-test` 1.18.26 (already in pump-science's Cargo.lock) with the
  Anchor entry wrapped in `processor!`; LiteSVM on a built `.so` once `cargo build-sbf` (Agave + platform-tools) is in.
- CosmWasm proofs: `cw-multi-test`, plain `cargo test`.
- Tools ready: `tools/rust_prep.sh` (prepare + static pass + review pack), `tools/replay.sh` (replay `hunt_*` proof
  tests -> `.hunt/replay.json`), `tools/payout.py` (C4 formula; reproduces the Solidity basin figure $8,551).
- Reviewer checklists `checklist-solana.md` / `checklist-cosmwasm.md` have every line backed only by the three
  practice contests removed (PLAN.md section 6 cites their answers, so PLAN.md must not go to reviewers).
