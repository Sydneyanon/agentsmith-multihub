#!/bin/bash
# Copy one practice target's claims, notes, replay result and proof tests into rust-track/runs/<name>/ (committed).
#   rust-track/tools/archive_run.sh <name>
RT=$(cd "$(dirname "$0")/.." && pwd); T=$RT/targets/$1; O=$RT/runs/$1; mkdir -p "$O/proofs"
cp "$T"/.hunt/*.json "$T"/.hunt/*.md "$O/" 2>/dev/null
find "$T" -path "$T/target*" -prune -o -path "$T/.hunt-removed" -prune -o \( -name 'hunt*.rs' -print \) | while read f; do cp "$f" "$O/proofs/"; done
cp -r "$T/.hunt/static" "$O/" 2>/dev/null; ls "$O" "$O/proofs"
