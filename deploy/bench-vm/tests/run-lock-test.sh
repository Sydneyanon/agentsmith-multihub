#!/bin/bash
# Container test of benchvm's network lock. TEST ONLY. Needs docker; builds an Ubuntu 24.04 image with the packages (Debian 12 is
# shimmed: the development sandbox cannot reach deb.debian.org), starts a fake "internet" container B that serves HTTPS as
# api.anthropic.com and example.com with a throw-away test CA, and runs harness-lock.sh in container A with NET_ADMIN on its own
# bridge network (the host's firewall is never touched). Usage: run-lock-test.sh /path/to/claude-binary-dir
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd); root=$(cd "$here/.." && pwd); cc=${1:?claude binary dir}
mkdir -p "$here/out"; cd "$here/out"
openssl req -x509 -newkey rsa:2048 -nodes -keyout ca.key -out ca.crt -days 2 -subj "/CN=benchvm-test-CA" 2>/dev/null
openssl req -newkey rsa:2048 -nodes -keyout srv.key -out srv.csr -subj "/CN=api.anthropic.com" 2>/dev/null
printf 'subjectAltName=DNS:api.anthropic.com,DNS:example.com\n' > san.ext
openssl x509 -req -in srv.csr -CA ca.crt -CAkey ca.key -CAcreateserial -out srv.crt -days 2 -extfile san.ext 2>/dev/null
if ! docker image inspect bvlock:1 >/dev/null 2>&1; then
  docker run --name bvbuild --network host ubuntu:24.04 bash -c 'apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq openssh-server tmux age curl ca-certificates tinyproxy nftables python3 openssl procps >/dev/null'
  docker commit bvbuild bvlock:1 >/dev/null; docker rm bvbuild >/dev/null
fi
docker rm -f bvB >/dev/null 2>&1 || true
docker run -d --name bvB -v "$root:/t" bvlock:1 python3 /t/tests/server.py >/dev/null; sleep 2
bip=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' bvB)
docker run --rm --cap-add NET_ADMIN --add-host "api.anthropic.com:$bip" --add-host "example.com:$bip" \
  -v "$root:/t" -v "$cc:/cc:ro" bvlock:1 /t/tests/harness-lock.sh
docker rm -f bvB >/dev/null
