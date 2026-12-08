#!/usr/bin/env bash
# Rebuild every hunt-engine tool from public, free sources (no keys, no paid services). Idempotent.
# Usage: ./install/install-all.sh [--with-certora]      (Certora local build is ~2 GB / ~20 min: install/certora.sh)
set -euo pipefail
HE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BIN="$HE/tools-bin"; mkdir -p "$BIN" "$HE/install-logs" "$HE/vendor"
log() { echo "[install] $*"; }
command -v uv >/dev/null || { log "uv"; curl -LsSf https://astral.sh/uv/install.sh | sh; export PATH="$HOME/.local/bin:$PATH"; }

# Foundry 1.10.x
if ! command -v forge >/dev/null && [ ! -x "$HOME/.foundry/bin/forge" ]; then
  log foundry; curl -L https://foundry.paradigm.xyz | bash; "$HOME/.foundry/bin/foundryup" -i v1.10.1 > "$HE/install-logs/foundryup.log" 2>&1 || "$HOME/.foundry/bin/foundryup"
fi
# Medusa 1.5.1 / Echidna 2.4.0 / ItyFuzz nightly 35b7f08 (binaries into tools-bin/)
[ -x "$BIN/medusa" ] || { log medusa; curl -sL https://github.com/crytic/medusa/releases/download/v1.5.1/medusa-linux-x64.tar.gz | tar xz -C "$BIN"; }
[ -x "$BIN/echidna" ] || { log echidna; curl -sL https://github.com/crytic/echidna/releases/download/v2.4.0/echidna-2.4.0-x86_64-linux.tar.gz | tar xz -C "$BIN"; }
[ -x "$BIN/ityfuzz" ] || { log ityfuzz; curl -sL https://github.com/fuzzland/ityfuzz/releases/download/nightly-35b7f08962fdd0c2e02df7ef8a43164913d514d9/ityfuzz_nightly_linux_amd64.tar.gz | tar xz -C "$BIN"; }
# Python tools (uv tool installs)
for t in "slither-analyzer" "crytic-compile" "solc-select" "halmos==0.3.3" "eth-wake==5.0.0"; do
  n="${t%%=*}"; uv tool list 2>/dev/null | grep -q "^$n " || { log "$t"; uv tool install "$t" > "$HE/install-logs/$n.log" 2>&1; }
done
ln -sf "$HOME/.local/share/uv/tools/halmos/bin/z3" "$BIN/z3"; ln -sf "$HOME/.local/share/uv/tools/halmos/bin/yices-smt2" "$BIN/yices-smt2"
solc-select install 0.8.25 0.8.26 >/dev/null 2>&1 || true
# Aderyn 0.6.8 (crates.io copy is yanked -> build from the git tag; needs RUSTC_BOOTSTRAP=1)
if ! command -v aderyn >/dev/null; then
  command -v cargo >/dev/null || { curl -sSf https://sh.rustup.rs | sh -s -- -y; . "$HOME/.cargo/env"; }
  log aderyn; RUSTC_BOOTSTRAP=1 cargo install --git https://github.com/Cyfrin/aderyn --tag aderyn-v0.6.8 aderyn > "$HE/install-logs/aderyn.log" 2>&1
fi
# Vendored MIT/Apache sources (pinned)
vend() { [ -d "$HE/vendor/$1" ] || { git clone -q "$2" "$HE/vendor/$1" && git -C "$HE/vendor/$1" checkout -q "$3"; }; }
vend chimera https://github.com/Recon-Fuzz/chimera.git 463c0d4
vend forge-std https://github.com/foundry-rs/forge-std.git 15b2df9
vend plamen https://github.com/plamentsv/plamen.git 795962b
vend ai-agent-audit https://github.com/chain-shield/ai-agent-audit.git eba500e
vend bug-bounty-hunting-prompts https://github.com/mdpsec/bug-bounty-hunting-prompts.git ae64f40
vend should-i-submit https://github.com/mdpsec/should-i-submit.git f8992e8
# fork_diff upstream references (read-only diff sources)
UP="${HUNT_LIBRARY:-/home/box/hunt-library}/upstreams"; mkdir -p "$UP"
[ -d "$UP/v3-core" ] || git clone -q --depth 1 https://github.com/Uniswap/v3-core "$UP/v3-core"
[ -d "$UP/v3-periphery" ] || git clone -q --depth 1 https://github.com/Uniswap/v3-periphery "$UP/v3-periphery"
[ "${1:-}" = "--with-certora" ] && bash "$HE/install/certora.sh"
log "done - run ./hunt doctor"
