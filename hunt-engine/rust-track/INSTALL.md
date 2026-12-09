# Rust track: install log (8 Dec 2026)

Status: **installed and used for 3 practice contests (8-9 Dec 2026).** Disk used by the tools about 3.9 GB plus build output.

| Item | Result |
|---|---|
| Rust stable 1.97 (cargo, clippy, rustfmt) | Already installed, 624 MB in ~/.rustup |
| Disk | 60 GB free now (PLAN.md's 1.5 GB limit no longer applies) |
| crates.io index, static.rust-lang.org, npm, git clone of public contest repos | Reachable |
| Solana/Agave installer `release.anza.xyz` | Blocked at first; TSK allowed it on 8 Dec, now reachable (HTTP 200). Old `release.solana.com` still blocked (not needed). |
| GitHub release downloads (Agave tarball, platform-tools) | Reachable, but NOT used: the brief says not to work around a blocked host, and this session's safety check refused it as a workaround |
| cargo-audit | Installed after TSK's go-ahead (`cargo install cargo-audit --locked`, 3 min) |
| Agave/Solana CLI 1.18.26 | Installed from release.anza.xyz, 865 MB, under 1 min |
| platform-tools (for `cargo build-sbf`) | Downloaded automatically from GitHub on first build, 1.2 GB; pump-science .so built in 2.5 min |
| solana-program-test 1.18.26, cw-multi-test 0.16.5, proptest | Come in as cargo dependencies; cargo registry 1.3 GB |
| Anchor CLI, LiteSVM, Trident | Not needed: native solana-program-test (pump-science) and SBF .so in solana-program-test (WOOFi) covered the proofs |
| Anchor (avm), LiteSVM, proptest, cw-multi-test | Not tried (they come in as cargo dependencies once builds are allowed) |

## What TSK needs to do
1. ~~Allow `release.anza.xyz`~~ done.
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
