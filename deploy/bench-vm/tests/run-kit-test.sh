#!/bin/bash
# Container test of benchvm/3's validator kit. TEST ONLY. Needs docker and the development sandbox's lock-verified tools image.
#   run-kit-test.sh CLAUDE_BINARY_DIR COMMIT TREE_SHA256 [TOOLS_IMAGE_DIR [MIRROR_GIT_DIR]]
# With MIRROR_GIT_DIR (a bare repository holding COMMIT), the script under test is a copy of benchvm.sh in which ONLY the constant
# KIT_REPO_URL is replaced by file:///root/mirror.git (the diff is printed); everything else is the script as written.
# Phase 1 (harness-kit-phase1.sh): a container on the HOST network runs setup and kit with REAL downloads through the sandbox's
#   egress proxy (HTTPS_PROXY and its CA are passed in), except the tools image, which is PRE-STAGED from TOOLS_IMAGE_DIR (default
#   /root/.cache/agentsmith-tools/image): a fresh build does not reproduce the lock (RESULT-kit-tools-build-2026-11-29.log).
#   Nothing is locked in phase 1 (it shares the host's network namespace). The result is committed as image bvkit-state:1.
# Phase 2 (harness-kit.sh): that image on its own bridge network with the fake internet B of the lock test, --privileged (the
#   validator's sandbox needs namespaces, mounts, chroot and writable cgroup v1; hidepid needs CAP_SYS_ADMIN): lock, verify and the
#   adversarial inspection tests.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd); root=$(cd "$here/.." && pwd)
cc=${1:?claude binary dir}; C=${2:?commit}; D=${3:?tree digest}; img=${4:-/root/.cache/agentsmith-tools/image}; mirror=${5:-}
under=/root/t/benchvm.sh; mopt=()
if [ -n "$mirror" ]; then
  mkdir -p "$here/out"; sed 's|^KIT_REPO_URL=.*|KIT_REPO_URL=file:///root/mirror.git|' "$root/benchvm.sh" > "$here/out/benchvm-mirror.sh"; chmod +x "$here/out/benchvm-mirror.sh"
  echo "######## script under test = benchvm.sh with one constant changed: ########"; diff "$root/benchvm.sh" "$here/out/benchvm-mirror.sh" || true
  under=/root/t/tests/out/benchvm-mirror.sh; mopt=(-v "$mirror:/root/mirror.git:ro")
fi
mkdir -p "$here/out"; cd "$here/out"
openssl req -x509 -newkey rsa:2048 -nodes -keyout ca.key -out ca.crt -days 2 -subj "/CN=benchvm-test-CA" 2>/dev/null
openssl req -newkey rsa:2048 -nodes -keyout srv.key -out srv.csr -subj "/CN=api.anthropic.com" 2>/dev/null
printf 'subjectAltName=DNS:api.anthropic.com,DNS:example.com\n' > san.ext
openssl x509 -req -in srv.csr -CA ca.crt -CAkey ca.key -CAcreateserial -out srv.crt -days 2 -extfile san.ext 2>/dev/null
docker image inspect bvlock:1 >/dev/null 2>&1 || { echo "build bvlock:1 first (run-lock-test.sh)"; exit 1; }
if ! docker image inspect bvkit:1 >/dev/null 2>&1; then
  docker run --name bvkitbuild --network host -e https_proxy="${HTTPS_PROXY:-}" bvlock:1 bash -c \
    'apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq git sudo xz-utils >/dev/null'
  docker commit bvkitbuild bvkit:1 >/dev/null; docker rm bvkitbuild >/dev/null
fi
stage=$(mktemp -d); mkdir -p "$stage/agentsmith-tools"; cp -a "$img" "$stage/agentsmith-tools/image"
echo "######## PHASE 1: setup + kit (host network, real downloads except the pre-staged tools image) ########"
docker rm -f bvkitp1 >/dev/null 2>&1 || true
docker create --name bvkitp1 --network host --privileged -e HTTPS_PROXY -e https_proxy -e NO_PROXY -e no_proxy \
  -e BENCHVM="$under" "${mopt[@]}" \
  -v "$root:/root/t:ro" -v "$cc:/root/cc:ro" -v /root/.ccr/ca-bundle.crt:/root/proxy-ca.crt:ro bvkit:1 /root/t/tests/harness-kit-phase1.sh "$C" "$D" >/dev/null
docker cp "$stage/." bvkitp1:/root/.cache; rm -rf "$stage"
docker start -a bvkitp1 2>&1 | grep -vE '^(download|clone) '
docker commit bvkitp1 bvkit-state:1 >/dev/null; docker rm bvkitp1 >/dev/null
echo "######## PHASE 2: lock, verify, adversarial inspection (own bridge network, fake internet, --privileged) ########"
docker rm -f bvB >/dev/null 2>&1 || true
docker run -d --name bvB -v "$root:/t" bvlock:1 python3 /t/tests/server.py >/dev/null; sleep 2
bip=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' bvB)
docker run --rm --privileged --add-host "api.anthropic.com:$bip" --add-host "example.com:$bip" \
  -e BENCHVM="$under" "${mopt[@]}" -v "$root:/root/t:ro" bvkit-state:1 /root/t/tests/harness-kit.sh "$C" "$D" 2>&1
docker rm -f bvB >/dev/null
