#!/bin/bash
# TEST ONLY. Download the official Ubuntu 24.04 (noble) server cloud image of a FIXED release and verify it before any use:
#   1. SHA256SUMS of that release, its detached signature SHA256SUMS.gpg checked with gpgv against Ubuntu's cloud-image keyring
#      (/usr/share/keyrings/ubuntu-cloudimage-keyring.gpg, package ubuntu-keyring; required);
#   2. the image's line in SHA256SUMS must equal the sha256 pinned below (so a re-signed or changed release is refused, too);
#   3. sha256sum of the downloaded image must equal it.
# Any mismatch removes the download and exits non-zero.   Usage: fetch-image.sh OUT_DIR   (prints the verified image path)
set -euo pipefail
SERIAL=20261017
IMG=noble-server-cloudimg-amd64.img
IMG_SHA256=04e8f2461a16a44e78a370284471f29616cdd9baf1893df25807b71f985b6c94   # from SHA256SUMS of $SERIAL, signature verified 2026-11-29
BASE=https://cloud-images.ubuntu.com/noble/$SERIAL
KEYRING=/usr/share/keyrings/ubuntu-cloudimage-keyring.gpg
out=${1:?usage: fetch-image.sh OUT_DIR}
mkdir -p "$out"; cd "$out"
[ -r "$KEYRING" ] || { echo "fetch-image: $KEYRING missing (apt-get install ubuntu-keyring)" >&2; exit 1; }
curl -fsSL --proto =https -o SHA256SUMS "$BASE/SHA256SUMS"
curl -fsSL --proto =https -o SHA256SUMS.gpg "$BASE/SHA256SUMS.gpg"
gpgv --keyring "$KEYRING" SHA256SUMS.gpg SHA256SUMS >&2 || { echo "fetch-image: BAD SIGNATURE on SHA256SUMS" >&2; exit 1; }
grep -qx "$IMG_SHA256 \*$IMG" SHA256SUMS || { echo "fetch-image: SHA256SUMS does not list $IMG with the pinned sha256" >&2; exit 1; }
if [ ! -f "$IMG" ] || [ "$(sha256sum < "$IMG" | cut -c1-64)" != "$IMG_SHA256" ]; then
  curl -fsSL --proto =https -o "$IMG.part" "$BASE/$IMG"
  [ "$(sha256sum < "$IMG.part" | cut -c1-64)" = "$IMG_SHA256" ] || { rm -f "$IMG.part"; echo "fetch-image: CHECKSUM MISMATCH for $IMG" >&2; exit 1; }
  mv "$IMG.part" "$IMG"
fi
echo "fetch-image: $IMG ($SERIAL) sha256 $IMG_SHA256: signature and checksum verified" >&2
echo "$out/$IMG"
