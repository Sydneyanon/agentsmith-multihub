#!/bin/bash
# TEST ONLY. A local, never-pushed scratch commit of uncommitted work, for testing 'kit' before the real commit exists:
# a clone of SRC's HEAD plus the given paths copied from SRC's working tree, committed in the clone, then a bare mirror of it.
#   make-scratch-mirror.sh SRC_GIT_DIR OUT_DIR PATH...      (PATH: files or directories relative to SRC, as in the working tree)
# Prints "COMMIT TREE_DIGEST" (the digest computed by benchvm.sh tree-digest on the mirror). SRC is only read.
set -euo pipefail
src=$(cd "${1:?src}" && pwd); out=${2:?out}; shift 2
[ $# -ge 1 ] || { echo "make-scratch-mirror: name the paths to include" >&2; exit 2; }
here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$out"; out=$(cd "$out" && pwd)
[ ! -e "$out/work" ] && [ ! -e "$out/mirror.git" ] || { echo "make-scratch-mirror: $out already holds work/ or mirror.git/" >&2; exit 2; }
export GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null
git clone -q --no-hardlinks "$src" "$out/work"
for p in "$@"; do
  if [ -e "$src/$p" ]; then mkdir -p "$out/work/$(dirname "$p")"; cp -a "$src/$p" "$out/work/$(dirname "$p")/"
  else git -C "$out/work" rm -q -r --ignore-unmatch -- "$p"; fi
  git -C "$out/work" add -f -- "$p" 2>/dev/null || true
done
git -C "$out/work" -c user.name=benchvm-test -c user.email=test@invalid commit -q -m "SCRATCH (test only, never pushed): uncommitted work for the kit test"
git clone -q --bare "$out/work" "$out/mirror.git"
c=$(git -C "$out/mirror.git" rev-parse HEAD)
d=$("$here/../../benchvm.sh" tree-digest "$c" "$out/mirror.git")
echo "$c $d"
