#!/usr/bin/env bash
# LOCAL DEVELOPMENT tools image (C4): build | verify | path | run | destroy. See scripts/tools-image.ts and docs/architecture/c4-tools-image.md.
set -euo pipefail
cd "$(dirname "$0")/.."
exec node_modules/.bin/tsx scripts/tools-image.ts "$@"
