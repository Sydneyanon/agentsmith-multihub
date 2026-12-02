#!/usr/bin/env bash
# USX vertical slice: the bundle validator (PREREGISTRATION.md §2.7, checks V0-V12). Contains no seeds.
#   eval/usx-vs/validate-bundle.sh <bundle-dir> --set S1|S2|example [--out report.json]
# Offline; pinned tools image (AGENTSMITH_TOOLS_ROOT, default ~/.cache/agentsmith-tools/image); forge runs only as `forge test`
# through the E-ALLOW E1 path in the no-network sandbox (deploy/tools/sandbox.sh); needs root for the sandbox.
# Exit 0: every check passed. 1: a check failed. 2: usage or tools error. The report's sha256 is printed on stderr.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
export USXVS_CWD="$PWD"
cd "$repo"
exec npx --no-install tsx apps/api/src/benchmark/usx-vs/validate-bundle-main.ts "$@"
