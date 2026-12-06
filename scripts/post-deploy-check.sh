#!/usr/bin/env bash
# Post-deploy content check (Grok b06039ef #22). Builds the hub client from the RELEASE COMMIT and compares the sha256 of every
# built /hub/assets/*.js and *.css with what the live hub serves. Any difference, or any asset not served, is a hard failure (exit 1).
# Also checks the public shell page /hub/: its bytes, and that its agentsmith-build meta tag names the release commit.
# Reads only public assets (no token, no production database, no logs). Prints one line per mismatch and a summary with
# served_assets_sha256 = sha256 of the sorted "name sha256" lines, which the release record keeps as the next check's reference.
#
#   scripts/post-deploy-check.sh <release commit> [host]      host defaults to hub.agentsmithdesk.xyz
#
# "401 on a route" and "image digest matches" never count as proof that a release is live; this check does.
set -euo pipefail
COMMIT="${1:?usage: post-deploy-check.sh <release commit> [host]}"; HOST="${2:-hub.agentsmithdesk.xyz}"
[[ "$HOST" =~ ^[a-z0-9.-]+$ ]] || { echo "bad host"; exit 2; }
ROOT="$(git rev-parse --show-toplevel)"; FULL="$(git -C "$ROOT" rev-parse --verify "$COMMIT^{commit}")"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
git -C "$ROOT" archive "$FULL" apps/web scripts/copy-web.mjs | tar -x -C "$TMP"
ln -s "$ROOT/node_modules" "$TMP/node_modules"
(cd "$TMP" && "$ROOT/node_modules/.bin/tsc" -p apps/web/tsconfig.json && HUB_BUILD_COMMIT="$FULL" node scripts/copy-web.mjs >/dev/null)
bad=0; lines=""
for f in $(cd "$TMP/dist/web/assets" && ls | grep -E '\.(js|css)$' | sort); do
  want="$(sha256sum "$TMP/dist/web/assets/$f" | cut -d' ' -f1)"
  got="$(curl -fsS --max-time 20 "https://$HOST/hub/assets/$f" | sha256sum | cut -d' ' -f1)" || got="not-served"
  [ "$want" = "$got" ] || { echo "MISMATCH $f built ${want:0:12} served ${got:0:12}"; bad=$((bad + 1)); }
  lines+="$f $want"$'\n'
done
# the shell page carries the build commit (Grok #30): its bytes must match the build, and its meta tag must name this commit
# the served bytes go to a file: $(...) would drop the page's trailing newline and the hash could never match
want="$(sha256sum "$TMP/dist/web/index.html" | cut -d' ' -f1)"; : > "$TMP/served.html"
curl -fsS --max-time 20 -o "$TMP/served.html" "https://$HOST/hub/" || true
got="$(sha256sum "$TMP/served.html" | cut -d' ' -f1)"; [ -s "$TMP/served.html" ] || got="not-served"
[ "$want" = "$got" ] || { echo "MISMATCH index.html built ${want:0:12} served ${got:0:12}"; bad=$((bad + 1)); }
served_commit="$(cat "$TMP/served.html" | grep -oE '<meta name="agentsmith-build" content="[0-9a-z]+">' | grep -oE 'content="[0-9a-z]+"' | cut -d'"' -f2 | head -1)"
[ "$served_commit" = "$FULL" ] || { echo "MISMATCH served build commit ${served_commit:-none}, expected ${FULL:0:12}"; bad=$((bad + 1)); }
lines+="index.html $want"$'\n'
n="$(printf '%s' "$lines" | grep -c . || true)"
echo "commit ${FULL:0:12} host $HOST served_commit ${served_commit:0:12} assets $n mismatches $bad served_assets_sha256 $(printf '%s' "$lines" | sha256sum | cut -d' ' -f1)"
[ "$bad" -eq 0 ] && [ "$n" -gt 0 ]
