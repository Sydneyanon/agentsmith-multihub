#!/bin/bash
# benchvm.sh — set up and verify an isolated benchmark VM (USX vertical slice, Option B amended A).
#
#   benchvm.sh setup  [ROLE]   install and configure (idempotent; refuses to overwrite anything it did not write)
#   benchvm.sh lock            network lock: outbound traffic only through a filtering proxy to the allowed hosts (persistent)
#   benchvm.sh verify [ROLE]   checks (read-only, except that on the author VM it validates a temporary copy of EX01 as the
#                              author and removes it); prints a PASS/FAIL report; exit 0 only if every automatic check passes
#   benchvm.sh kit [COMMIT TREE_SHA256]   (default: the pinned KIT_COMMIT and KIT_TREE_SHA256 below)
#                              author VM only, before 'lock' (it downloads): install the USX bundle validator ROOT-ONLY from the
#                              public repository at COMMIT (refused unless its tree digest is TREE_SHA256), publish only the tools
#                              and the public author-kit documents, and let the author run exactly 'sudo bench-validate NAME'
#   benchvm.sh unlock          RECOVERY ONLY: removes the network lock (logged; verify then FAILS until 'lock' is run again)
#   benchvm.sh tree-digest COMMIT [GIT_DIR]
#                              (any machine, no root) print the tree digest of COMMIT of a local clone, for the 'kit' pin
#   benchvm.sh help
#
# ROLE is the non-root Claude user: author (default), evaluator, judge or adjudicator.
# Run as root on a fresh Debian 12 Linode. The script contains no credentials, keys, tokens or passwords and
# never asks for one. See deploy/bench-vm/README.md for the full procedure, cleanup and recovery.
set -euo pipefail
umask 022

BENCHVM_VERSION="benchvm/4"
LAUNCHER=/usr/local/bin/bench-claude
ATTACH=/usr/local/bin/bench
SSHD_DROPIN=/etc/ssh/sshd_config.d/00-benchvm.conf
MANAGED_SETTINGS=/etc/claude-code/managed-settings.json
ALLOWED_TOOLS="Bash Read Write Edit"
# Network lock (benchvm/2). Hosts the Claude CLI may reach while locked (UNVERIFIED as complete: if login or a prompt fails under the
# lock, the missing host is reported and added by a new benchvm version, never by hand on the VM).
ALLOWED_HOSTS="api.anthropic.com claude.ai console.anthropic.com platform.claude.com"
PROXY_PORT=3128
PROXY_URL="http://127.0.0.1:${PROXY_PORT}"
BV_DIR=/etc/benchvm
PROXY_CONF=$BV_DIR/tinyproxy.conf
PROXY_ALLOW=$BV_DIR/proxy-allow
PROXY_UNIT=/etc/systemd/system/benchvm-proxy.service
LOCK_NFT=$BV_DIR/lock.nft
LOCK_UNIT=/etc/systemd/system/benchvm-lock.service
BV_LOG=/var/log/benchvm.log
# Validator kit (benchvm/3). The development code (repository, node_modules, the validator) lives ONLY under the root-only KIT_DIR and
# the root-only tools image; the session user gets the tools (BENCH_TOOLS), the public author-kit documents (read-only copy in its
# home) and exactly one sudo rule for VALIDATE_BIN.
KIT_ROLE=author
KIT_REPO_URL=https://github.com/Sydneyanon/agentsmith-multihub
# The pinned kit: the commit and its tree digest. 'kit' with no arguments uses these; arguments, if given, must be both.
# benchvm/4 (cgroup v2 sandbox): PLACEHOLDERS until the coordinator commits the code and records the pins (Amendment 2); while they are
# placeholders, 'kit' without arguments refuses (benchvm/3's pins were 7e3d879d35443e37c0985cef753ecb2217c6d36f / 0ef13532c3627d77...).
KIT_COMMIT=e041a46950164d302907430b90000a11f76f3818
KIT_TREE_SHA256=27ba20c0963f585fc9342e856cd8b20ac3634999bb0752643bc292ad725041af
KIT_DIR=/opt/benchvm-kit
KIT_RECORD=$KIT_DIR/kit.record
KIT_TMP=$KIT_DIR/tmp
TOOLS_IMAGE=/root/.cache/agentsmith-tools/image   # fixed by deploy/tools/tools.lock.json (image_root); /root must be 0700
BENCH_TOOLS=/opt/bench-tools
VALIDATE_BIN=/usr/local/bin/bench-validate
SUDOERS_FILE=/etc/sudoers.d/benchvm-validate
VALIDATE_WORK=/var/lib/benchvm-validate
VALIDATE_LOGS=/var/log/benchvm-validate
HIDEPID_UNIT=/etc/systemd/system/benchvm-hidepid.service
AUTHOR_KIT_SRC=docs/research-runs/usx-vertical-slice/author-kit
# The public author-kit documents: a read-only copy OUTSIDE /home (the brief names the age secret-key prefix, so a copy under /home
# would trip V20's KEY-1 scan, which stays unchanged), reached from the role's home through the symlink ~ROLE/author-kit.
AUTHOR_KIT_DIR=/opt/bench-author-kit
AUTHOR_KIT_FILES="AUTHOR-BRIEF.md PACKAGING-CONTRACT.md EX01"
VALIDATOR_REL=apps/api/src/benchmark/usx-vs/validate.ts
# Node (nodejs.org official tarball). sha256 from https://nodejs.org/dist/v22.23.5/SHASUMS256.txt, fetched 2026-11-29 and equal to
# the downloaded file's; the binary's sha256 is that of bin/node in the same tarball.
NODE_VERSION=v22.23.5
NODE_URL=https://nodejs.org/dist/$NODE_VERSION/node-$NODE_VERSION-linux-x64.tar.xz
NODE_TAR_SHA256=cdeb8670a0c81f51b4dc4ac61919f9b1ad917b304bf8221eb939570663d240f8
NODE_BIN_SHA256=2f822d544601dfff107f57d945b649d15c5bf6302595735a6bd9cdc7ee9669bd
# uv (the tools-image build needs exactly this version for its virtualenv). sha256 from the release's published .sha256 file,
# fetched 2026-11-29 and equal to the downloaded file's; installed where scripts/tools-image.ts looks for it (root's ~/.local/bin).
UV_VERSION=0.11.32
UV_URL=https://github.com/astral-sh/uv/releases/download/$UV_VERSION/uv-x86_64-unknown-linux-gnu.tar.gz
UV_TAR_SHA256=aab924fd522efd06f1c5f3b93a243864fc453132c94b2dc49f1371b528a4b967
UV_BIN_SHA256=da15297d6879b2cfbe5ea3cb03725c1613d51ba72892cc996468d871f0a532fb
UV_BIN=/root/.local/bin/uv

die()  { echo "benchvm: ERROR: $*" >&2; exit 1; }
info() { echo "benchvm: $*"; }

require_root()   { [ "$(id -u)" -eq 0 ] || die "run as root"; }
require_debian12() {
  [ -r /etc/os-release ] || die "/etc/os-release missing"
  # shellcheck disable=SC1091
  . /etc/os-release
  [ "${ID:-}" = debian ] && [ "${VERSION_ID:-}" = 12 ] || die "this script supports Debian 12 only (found ${PRETTY_NAME:-unknown})"
}
check_role() {
  case "$1" in author|evaluator|judge|adjudicator) ;; *) die "unknown role '$1' (author|evaluator|judge|adjudicator)";; esac
}

# ---------- file contents (the single source of truth for setup AND verify) ----------
sshd_dropin_content() {
cat <<'EOF'
# Written by benchvm.sh (benchvm/1). Key-only SSH. Do not edit; delete the VM instead.
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
PubkeyAuthentication yes
EOF
}

launcher_content() {
cat <<EOF
#!/bin/bash
# Written by benchvm.sh (benchvm/1). Locked-down Claude Code launcher. Do not edit.
set -euo pipefail
[ "\$(id -u)" -ne 0 ] || { echo "bench-claude: run as the session user, not root" >&2; exit 1; }
case "\${1:-}" in
  "") ;;
  --continue) [ \$# -eq 1 ] || { echo "usage: bench-claude [--continue | --resume SESSION_ID]" >&2; exit 2; } ;;
  --resume)   [ \$# -eq 2 ] || { echo "usage: bench-claude [--continue | --resume SESSION_ID]" >&2; exit 2; } ;;
  *) echo "usage: bench-claude [--continue | --resume SESSION_ID]" >&2; exit 2 ;;
esac
export ENABLE_CLAUDEAI_MCP_SERVERS=false
export CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1
export DISABLE_AUTOUPDATER=1
export HTTPS_PROXY=${PROXY_URL} HTTP_PROXY=${PROXY_URL} https_proxy=${PROXY_URL} http_proxy=${PROXY_URL} NO_PROXY= no_proxy=
exec "\$HOME/.local/bin/claude" --strict-mcp-config --tools ${ALLOWED_TOOLS} "\$@"
EOF
}

attach_content() {
cat <<'EOF'
#!/bin/bash
# Written by benchvm.sh (benchvm/1). Attach to (or create) the persistent tmux session "main".
[ "$(id -u)" -ne 0 ] || { echo "bench: run as the session user (su - ROLE), not root" >&2; exit 1; }
exec tmux new-session -A -s main
EOF
}

# Defence in depth (root-owned, the session user cannot change it). Keys are UNVERIFIED against this CLI version:
# their effect is confirmed only by the manual checks M1/M2 in the README, never assumed.
managed_settings_content() {
cat <<'EOF'
{
  "env": {
    "ENABLE_CLAUDEAI_MCP_SERVERS": "false",
    "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC": "1",
    "DISABLE_AUTOUPDATER": "1",
    "HTTPS_PROXY": "http://127.0.0.1:3128",
    "HTTP_PROXY": "http://127.0.0.1:3128"
  },
  "permissions": {
    "deny": [
      "WebFetch", "WebSearch", "RemoteTrigger", "SendToProject", "SendToProjectContext", "DesignSync",
      "PushNotification", "SendMessage", "ListAgents", "SendFeedback", "Artifact", "ArtifactComments",
      "ArtifactData", "Workflow", "CronCreate", "ScheduleWakeup", "mcp__claude_ai_Paybox", "mcp__easel"
    ]
  }
}
EOF
}

# ---- network lock contents (benchvm/2) ----
proxy_allow_content() {
  echo "# Written by benchvm.sh (benchvm/2). Exact host names the proxy may tunnel to; everything else is refused."
  local h; for h in $ALLOWED_HOSTS; do printf '^%s$\n' "${h//./\\.}"; done
}

proxy_conf_content() {
cat <<EOF
# Written by benchvm.sh (benchvm/2). Filtering proxy for the network lock. Do not edit.
User tinyproxy
Group tinyproxy
Port ${PROXY_PORT}
Listen 127.0.0.1
Allow 127.0.0.1
Timeout 600
MaxClients 50
Syslog On
LogLevel Notice
DisableViaHeader Yes
ConnectPort 443
Filter "${PROXY_ALLOW}"
FilterType ere
FilterURLs Off
FilterDefaultDeny Yes
EOF
}

proxy_unit_content() {
cat <<EOF
# Written by benchvm.sh (benchvm/2).
[Unit]
Description=benchvm filtering proxy (network lock)
After=network-online.target

[Service]
ExecStart=/usr/bin/tinyproxy -d -c ${PROXY_CONF}
Restart=always

[Install]
WantedBy=multi-user.target
EOF
}

# Outbound policy DROP. Only the proxy's user may open connections to the internet (TCP 443, and DNS to resolve the allowed hosts).
# Loopback is open so local users can reach the proxy. Inbound is the Linode firewall's job and is not touched here.
# System users that exist only on some images (systemd-resolved, timesyncd) get a rule only when present: nft refuses unknown users.
lock_nft_content() {
  echo "# Written by benchvm.sh (benchvm/2). Network lock. Do not edit; 'benchvm.sh unlock' is the logged recovery path."
  echo "table inet benchvm {"
  echo "  chain output {"
  echo "    type filter hook output priority 0; policy drop;"
  echo '    oif "lo" accept'
  echo "    ct state established,related accept"
  echo "    icmpv6 type { nd-neighbor-solicit, nd-neighbor-advert, nd-router-solicit } accept"
  echo "    udp sport 68 udp dport 67 accept"
  echo '    meta skuid "tinyproxy" tcp dport 443 accept'
  echo '    meta skuid "tinyproxy" meta l4proto { tcp, udp } th dport 53 accept'
  getent passwd systemd-resolve >/dev/null && echo '    meta skuid "systemd-resolve" meta l4proto { tcp, udp } th dport 53 accept'
  getent passwd systemd-timesync >/dev/null && echo '    meta skuid "systemd-timesync" udp dport 123 accept'
  echo "  }"
  echo "}"
}

lock_unit_content() {
cat <<EOF
# Written by benchvm.sh (benchvm/2).
[Unit]
Description=benchvm network lock (nftables)
Before=network-pre.target
Wants=network-pre.target

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/usr/sbin/nft -f ${LOCK_NFT}
ExecStop=/usr/sbin/nft delete table inet benchvm

[Install]
WantedBy=multi-user.target
EOF
}

# ---- validator kit contents (benchvm/3) ----
# The wrapper is root-only (0700): the session user can run it through sudo but cannot read it. It copies the bundle AS THE SESSION
# USER (so a symlink, hard link or race can only ever reach what that user may read anyway), re-checks the copy, runs the validator
# on it in a root-only work directory and prints only the validator's JSON report (absolute and repository paths redacted) and its
# V-line summary. Everything else the validator prints (stack traces could name development code) goes to a root-only log.
wrapper_content() {
sed "s/@ROLE@/$KIT_ROLE/g" <<'EOF'
#!/bin/bash
# Written by benchvm.sh (benchvm/3). The USX bundle validator for @ROLE@, through sudo only. Root-only; do not edit.
#   sudo /usr/local/bin/bench-validate NAME [--set S1|S2|example]     NAME: a directory in ~@ROLE@/bundles (default --set example)
set -uo pipefail
umask 077
export PATH=/usr/sbin:/usr/bin:/sbin:/bin LC_ALL=C
cd / || exit 2
ROLE=@ROLE@ KIT=/opt/benchvm-kit TOOLS=/root/.cache/agentsmith-tools/image WORKROOT=/var/lib/benchvm-validate LOGDIR=/var/log/benchvm-validate
BUNDLES=/home/$ROLE/bundles MAX_BYTES=67108864 MAX_FILES=5000 TIMEOUT_S=3600
refuse() { echo "bench-validate: REFUSED: $*" >&2; exit 2; }
usage() { echo "usage: sudo /usr/local/bin/bench-validate NAME [--set S1|S2|example]   (NAME: a directory in $BUNDLES, [A-Za-z0-9_-]{1,64})" >&2; exit 2; }
[ "$(id -u)" -eq 0 ] || refuse "run it as: sudo /usr/local/bin/bench-validate NAME"
[ "${SUDO_USER:-}" = "$ROLE" ] || refuse "only $ROLE may run this, through sudo"
SET=example
case $# in 1) ;; 3) [ "$2" = --set ] || usage; case $3 in S1|S2|example) SET=$3 ;; *) usage ;; esac ;; *) usage ;; esac
NAME=$1
[[ $NAME =~ ^[A-Za-z0-9_-]{1,64}$ ]] || usage
uid=$(id -u "$ROLE") || refuse "no user $ROLE"
SRC=$BUNDLES/$NAME
for d in "/home/$ROLE" "$BUNDLES" "$SRC"; do
  [ -d "$d" ] && [ ! -L "$d" ] || refuse "${d#/home/$ROLE/} is not a directory (symbolic links are refused)"
  [ "$(stat -c %u -- "$d")" = "$uid" ] || refuse "${d#/home/$ROLE/} is not owned by $ROLE"
done
first() { find "$SRC" -mindepth 1 "$@" -printf '%P\n' -quit 2>/dev/null; }
x=$(first ! -type f ! -type d);           [ -z "$x" ] || refuse "bundles/$NAME/$x: a symbolic link, device, fifo or socket"
x=$(first ! -uid "$uid");                 [ -z "$x" ] || refuse "bundles/$NAME/$x: not owned by $ROLE"
x=$(first -perm /7000);                   [ -z "$x" ] || refuse "bundles/$NAME/$x: setuid, setgid or sticky"
x=$(first -type f -links +1);             [ -z "$x" ] || refuse "bundles/$NAME/$x: a hard link"
x=$(first -name '*[!A-Za-z0-9._-]*');     [ -z "$x" ] || refuse "bundles/$NAME/$x: a name outside [A-Za-z0-9._-]"
[ "$(find "$SRC" -printf '%D\n' | sort -u | wc -l)" = 1 ] || refuse "bundles/$NAME spans more than one file system"
[ "$(find "$SRC" | wc -l)" -le "$MAX_FILES" ] || refuse "more than $MAX_FILES entries"
exec 9>/run/benchvm-validate.lock || refuse "cannot take the run lock"
flock -n 9 || refuse "another validation is running; try again when it has finished"
WORK=$(mktemp -d "$WORKROOT/run.XXXXXXXX") || refuse "cannot create a work directory"
trap 'rm -rf --one-file-system -- "$WORK"' EXIT
trap 'exit 130' INT TERM HUP
mkdir -m 0700 "$WORK/bundle" "$WORK/home" "$WORK/tmp"
LOG=$LOGDIR/$(date -u +%Y%m%dT%H%M%SZ)-$NAME-$$.log
echo "bench-validate $NAME --set $SET (sudo by $SUDO_USER)" > "$LOG"
# 1. copy AS THE SESSION USER (its own read rights only), size-capped
runuser -u "$ROLE" -- /usr/bin/env -i PATH=/usr/bin:/bin LC_ALL=C /bin/tar --one-file-system -C "$SRC" -cf - . </dev/null 2>/dev/null 9>&- \
  | head -c $((MAX_BYTES + 1)) > "$WORK/in.tar"
[ "$(stat -c %s "$WORK/in.tar")" -le "$MAX_BYTES" ] || refuse "the bundle is larger than $MAX_BYTES bytes"
# 2. re-check the copy (closes any race between the checks above and the copy): regular files and directories only, plain names
types=$(tar --numeric-owner -tvf "$WORK/in.tar" 2>/dev/null | cut -c1 | sort -u | tr -d '\n') || refuse "the copy is not a readable archive"
[[ $types =~ ^[-d]+$ ]] || refuse "the copy contains a link or a special file (the bundle changed while it was copied?)"
n=0
while IFS= read -r e; do
  n=$((n + 1))
  [[ $e == ./ || $e =~ ^\./[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+)*/?$ ]] || refuse "the copy contains an unexpected name"
  [[ /$e/ != */../* ]] || refuse "the copy contains a '..' component"
done < <(tar -tf "$WORK/in.tar")
[ "$n" -le "$MAX_FILES" ] || refuse "more than $MAX_FILES entries"
tar -xf "$WORK/in.tar" -C "$WORK/bundle" --no-same-owner --no-same-permissions --no-overwrite-dir 2>>"$LOG" || refuse "the copy could not be unpacked"
rm -f "$WORK/in.tar"
[ -z "$(find "$WORK/bundle" ! -type f ! -type d -print -quit)" ] || refuse "the copy contains a link or a special file"
# 3. run the validator (root, for its no-network sandbox) with a minimal environment; nothing of it reaches the user unfiltered
cd "$KIT/repo" || refuse "the validator kit is missing"
( umask 022; exec /usr/bin/env -i PATH="$KIT/node/bin:/usr/sbin:/usr/bin:/sbin:/bin" HOME="$WORK/home" TMPDIR="$WORK/tmp" LANG=C.UTF-8 \
    AGENTSMITH_TOOLS_ROOT="$TOOLS" timeout -k 30 "$TIMEOUT_S" "$KIT/repo/eval/usx-vs/validate-bundle.sh" "$WORK/bundle" --set "$SET" \
    --out "$WORK/report.json" ) </dev/null >"$WORK/stdout" 2>"$WORK/stderr" 9>&-
rc=$?
cd / || exit 2
{ echo "exit $rc"; echo "--- stdout"; cat "$WORK/stdout"; echo "--- stderr"; cat "$WORK/stderr"; echo "--- report"; cat "$WORK/report.json" 2>/dev/null; } >> "$LOG"
case $rc in
  0|1) ;;
  124|137) echo "bench-validate: the validator timed out after ${TIMEOUT_S}s (details are in a root-only log)" >&2; exit 2 ;;
  *) echo "bench-validate: the validator could not complete (exit $rc; details are in a root-only log)" >&2; exit 2 ;;
esac
[ -s "$WORK/report.json" ] || { echo "bench-validate: the validator wrote no report (details are in a root-only log)" >&2; exit 2; }
# 4. print the report with every absolute path, repository path and stack trace redacted
/usr/bin/env -i TMPDIR="$WORK/tmp" "$KIT/node/bin/node" -e '
const fs = require("fs"); const r = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
if (r.schema !== "agentsmith-usx-vs-validation/1" || !r.summary || typeof r.summary.pass !== "boolean") process.exit(3);
let n = 0; const hit = () => { n++; return "<redacted>"; };
const ABS = /(?:file:\/\/)?\/(?:opt|root|var|tmp|home|usr|etc|proc|run|srv|mnt|dev|sys|agentsmith-[a-z-]+)\b[^\s"\x27`<>()\[\]{},;]*/g;
const REL = /(?:\.\.\/)*\b(?:apps|packages|scripts|eval|deploy|node_modules|docs)\/[^\s"\x27`<>()\[\]{},;]*/g;
const red = (s) => /\n\s+at /.test(s) ? hit() : s.replace(ABS, hit).replace(REL, hit);
const walk = (v) => typeof v === "string" ? red(v) : Array.isArray(v) ? v.map(walk) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [red(k), walk(x)])) : v;
process.stdout.write(JSON.stringify(walk(r), null, 2) + "\n");
if (n) process.stderr.write(`bench-validate: ${n} path(s) or trace(s) redacted from the report printed above (the report sha256 is that of the unredacted report)\n`);
if ((Number(process.argv[2]) === 0) !== r.summary.pass) process.exit(4);' "$WORK/report.json" "$rc" > "$WORK/out.json" 2>>"$WORK/notes" || { echo "bench-validate: the report could not be read (details are in a root-only log)" >&2; exit 2; }
cat "$WORK/out.json"
grep -E '^(V[0-9]{1,2} +(pass|fail)|ALL CHECKS PASS|FAILED: V[0-9]{1,2}(, V[0-9]{1,2})*|report sha256 [0-9a-f]{64}|validator sha256 [0-9a-f]{64})$' "$WORK/stderr"
grep -E '^bench-validate: [0-9]+ path' "$WORK/notes" >&2
exit "$rc"
EOF
}

# One rule: the session user may run the wrapper as root, with exactly NAME or NAME --set S1|S2|example (sudo >= 1.9.10 regex
# arguments; Debian 12 ships 1.9.13). No other command, no environment passing, no password needed for this one command only.
sudoers_content() {
sed "s/@ROLE@/$KIT_ROLE/g" <<'EOF'
# Written by benchvm.sh (benchvm/3). @ROLE@ may run ONLY the bundle validator wrapper as root. Do not edit.
Defaults:@ROLE@ env_reset, !env_keep, !setenv, secure_path="/usr/sbin:/usr/bin:/sbin:/bin"
@ROLE@ ALL = (root) NOPASSWD: /usr/local/bin/bench-validate ^[A-Za-z0-9_-]{1\,64}( --set (S1|S2|example))?$
EOF
}

# /proc with hidepid=2: the session user cannot see (cmdline, environ, fd, ...) any process but its own, e.g. the running validator.
hidepid_unit_content() {
cat <<'EOF'
# Written by benchvm.sh (benchvm/3).
[Unit]
Description=benchvm: hide other users' processes in /proc (hidepid=2)
DefaultDependencies=no
After=systemd-remount-fs.service

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/usr/bin/mount -o remount,hidepid=2 /proc

[Install]
WantedBy=multi-user.target
EOF
}

# KR_* are set by do_kit (from the pins and the installed trees) and by do_verify (from the record) before this is called.
kit_record_content() {
cat <<EOF
# Written by benchvm.sh (benchvm/3). The installed validator kit. Root-only.
role=$KIT_ROLE
repo=$KIT_REPO_URL
commit=$KR_COMMIT
tree_sha256=$KR_TREE
node=$NODE_VERSION $NODE_BIN_SHA256
uv=$UV_VERSION $UV_BIN_SHA256
node_modules_sha256=$KR_NM
EOF
}

bvlog() { echo "$(date -u +%FT%TZ) $*" >> "$BV_LOG"; }

# install_file PATH MODE CONTENT-FUNCTION: create if absent; leave if identical; REFUSE if different.
install_file() {
  local path=$1 mode=$2 fn=$3 tmp
  tmp=$(mktemp)
  "$fn" > "$tmp"
  if [ -e "$path" ]; then
    if cmp -s "$tmp" "$path"; then
      rm -f "$tmp"; chmod "$mode" "$path"; chown root:root "$path"; info "unchanged: $path"; return 0
    fi
    rm -f "$tmp"
    die "refusing to overwrite $path: it exists with different content. Inspect it; on a fresh VM, prefer deleting the VM."
  fi
  install -o root -g root -m "$mode" "$tmp" "$path"
  rm -f "$tmp"
  info "created: $path"
}

authorized_key_count() {
  [ -r /root/.ssh/authorized_keys ] || { echo 0; return; }
  grep -cvE '^\s*(#|$)' /root/.ssh/authorized_keys || true
}

# ---------------------------------- setup ----------------------------------
do_setup() {
  local role=$1 home created_dropin=0
  require_root; require_debian12; check_role "$role"
  home=/home/$role

  # 1. Packages (apt is idempotent).
  info "step 1/7: packages"
  DEBIAN_FRONTEND=noninteractive apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq tmux age curl ca-certificates tinyproxy nftables >/dev/null

  # 2. SSH: key-only. Lock-out protection first.
  info "step 2/7: ssh hardening"
  [ "$(authorized_key_count)" -ge 1 ] || die "root has no authorized SSH key; refusing to disable passwords (you would be locked out)"
  grep -qE '^\s*Include\s+/etc/ssh/sshd_config\.d/\*\.conf' /etc/ssh/sshd_config \
    || die "/etc/ssh/sshd_config does not include sshd_config.d; refusing to guess"
  [ -e "$SSHD_DROPIN" ] || created_dropin=1
  install_file "$SSHD_DROPIN" 0644 sshd_dropin_content
  if ! sshd -t; then
    [ "$created_dropin" -eq 1 ] && rm -f "$SSHD_DROPIN"
    die "sshd config test failed; nothing restarted"
  fi
  systemctl reload ssh

  # 3. Non-root session user, no password, no sudo.
  info "step 3/7: user '$role'"
  if id "$role" >/dev/null 2>&1; then
    info "exists: user $role"
  else
    adduser --disabled-password --gecos '' "$role" >/dev/null
    info "created: user $role"
  fi
  if id -nG "$role" | tr ' ' '\n' | grep -qxE 'sudo|adm|wheel|root'; then
    die "user $role is in a privileged group; refusing to continue"
  fi

  # 4. Claude Code, installed for the session user only (official installer over TLS; version recorded by verify).
  info "step 4/7: Claude Code"
  if [ -x "$home/.local/bin/claude" ]; then
    info "exists: $home/.local/bin/claude"
  else
    runuser -l "$role" -c 'curl -fsSL https://claude.ai/install.sh | bash' >/dev/null
    [ -x "$home/.local/bin/claude" ] || die "Claude Code install did not produce $home/.local/bin/claude"
    info "installed: $home/.local/bin/claude"
  fi

  # 5. Launchers and managed settings (root-owned; the session user cannot modify them).
  info "step 5/7: launchers and managed settings"
  install_file "$LAUNCHER" 0755 launcher_content
  install_file "$ATTACH" 0755 attach_content
  install -d -o root -g root -m 0755 /etc/claude-code
  install_file "$MANAGED_SETTINGS" 0644 managed_settings_content

  # 6. Filtering proxy (used by bench-claude). The distribution's own tinyproxy service is an unfiltered local proxy: it is stopped
  #    and masked, because it would be a way around the lock.
  info "step 6/7: filtering proxy"
  install -d -o root -g root -m 0755 "$BV_DIR"
  install_file "$PROXY_ALLOW" 0644 proxy_allow_content
  install_file "$PROXY_CONF" 0644 proxy_conf_content
  install_file "$PROXY_UNIT" 0644 proxy_unit_content
  systemctl disable --now tinyproxy.service >/dev/null 2>&1 || true
  systemctl mask tinyproxy.service >/dev/null
  systemctl daemon-reload
  systemctl enable --now benchvm-proxy.service >/dev/null
  bvlog "setup $role ($BENCHVM_VERSION)"

  info "step 7/7: done. Next: '$0 lock', then '$0 verify $role', then log in (README)."
}

# ---------------------------------- lock / unlock ----------------------------------
do_lock() {
  require_root; require_debian12
  for f in "$PROXY_ALLOW" "$PROXY_CONF" "$PROXY_UNIT"; do [ -f "$f" ] || die "$f missing: run setup first"; done
  install_file "$LOCK_NFT" 0644 lock_nft_content
  install_file "$LOCK_UNIT" 0644 lock_unit_content
  nft -c -f "$LOCK_NFT" || die "nft rejected the lock ruleset; nothing applied"
  systemctl daemon-reload
  if nft list table inet benchvm >/dev/null 2>&1; then info "lock already active"; else systemctl enable --now benchvm-lock.service >/dev/null; fi
  systemctl enable benchvm-lock.service >/dev/null 2>&1 || true
  nft list table inet benchvm >/dev/null 2>&1 || die "lock table not present after applying"
  bvlog "lock applied"
  info "network lock active. Outbound only via ${PROXY_URL} to: $ALLOWED_HOSTS"
}

do_unlock() {
  require_root
  echo "benchvm: WARNING: removing the network lock is a recovery action. It is logged; verify FAILS until '$0 lock' is run again."
  bvlog "UNLOCK requested by $(logname 2>/dev/null || echo root)"
  systemctl disable --now benchvm-lock.service >/dev/null 2>&1 || true
  nft delete table inet benchvm 2>/dev/null || true
  info "network lock removed (logged in $BV_LOG)"
}

# ---------------------------------- validator kit (benchvm/3) ----------------------------------
# Child processes of 'kit' get a minimal environment: PATH, HOME, LANG, TMPDIR and only the proxy / CA variables (as tools-image.ts
# does). TMPDIR is root-only: node, tsx and tools-image.ts write caches of TRANSPILED DEVELOPMENT CODE there (found in the benchvm/3
# test: /tmp/tsx-0 and /tmp/node-compile-cache, world-readable, when TMPDIR was unset).
NET_PASS="HTTPS_PROXY https_proxy HTTP_PROXY http_proxy NO_PROXY no_proxy SSL_CERT_FILE CURL_CA_BUNDLE NODE_EXTRA_CA_CERTS GIT_SSL_CAINFO"
E=()
set_clean_env() {
  local v
  E=("PATH=$KIT_DIR/node/bin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin" "HOME=${1:-/root}" "LANG=C.UTF-8" "TMPDIR=${2:-$KIT_TMP}")
  for v in $NET_PASS; do [ -n "${!v:-}" ] && E+=("$v=${!v}"); done
  return 0
}
# git without system or global configuration (no credential helper, filter or insteadOf): the same tree on every machine.
kgit() { env -i "${E[@]}" GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null GIT_TERMINAL_PROMPT=0 \
  git -c core.autocrlf=false -c core.symlinks=true -c advice.detachedHead=false "$@"; }
fsha() { [ -f "$1" ] && [ ! -L "$1" ] && sha256sum "$1" | cut -c1-64; }

# The tree digest of a git checkout: sha256 over "<mode> <sha256 of content (of the target, for a symlink)> <path>" for every tracked
# path in byte order. Independent of git's SHA-1, of compression and of archive formats; 'tree-digest' computes it on any machine.
tree_digest() {
  ( set -o pipefail; cd "$1" || exit 1
    kgit ls-files -z | LC_ALL=C sort -z | while IFS= read -r -d '' p; do
      if [ -L "$p" ]; then printf '120000 %s %s\n' "$(readlink -- "$p" | sha256sum | cut -c1-64)" "$p"
      elif [ -f "$p" ]; then case $(stat -c %a -- "$p") in *[1357]*) m=100755 ;; *) m=100644 ;; esac
        printf '%s %s %s\n' "$m" "$(sha256sum < "$p" | cut -c1-64)" "$p"
      else exit 1; fi
    done ) | sha256sum | cut -c1-64
  [ "${PIPESTATUS[0]}" -eq 0 ]
}
# node_modules as installed on THIS VM (npm ci is not byte-reproducible across machines; the record pins it per VM)
nm_digest() {
  ( set -o pipefail; cd "$1/node_modules" || exit 1
    find . -printf '%y %m %P %l\n' | LC_ALL=C sort; find . -type f -print0 | LC_ALL=C sort -z | xargs -0 -r sha256sum ) | sha256sum | cut -c1-64
  [ "${PIPESTATUS[0]}" -eq 0 ]
}
tree_listing() { ( set -o pipefail; cd "$1" && find . -printf '%y %m %U %G %P %l\n' | LC_ALL=C sort && find . -type f -print0 | LC_ALL=C sort -z | xargs -0 -r sha256sum ); }
same_tree() { [ -d "$2" ] && [ ! -L "$2" ] && cmp -s <(tree_listing "$1") <(tree_listing "$2"); }
seal_tree() { chown -R root:root "$1"; chmod -R u=rwX,go=rX "$1"; chmod -R a-w "$1"; }
# install_tree STAGE DEST: like install_file, for a directory: create if absent; leave if identical; REFUSE if different.
install_tree() {
  local stage=$1 dest=$2
  if [ -e "$dest" ] || [ -L "$dest" ]; then
    if same_tree "$stage" "$dest"; then rm -rf "$stage"; info "unchanged: $dest"; return 0; fi
    rm -rf "$stage"
    die "refusing to overwrite $dest: it exists with different content. Inspect it; on a fresh VM, prefer deleting the VM."
  fi
  mv "$stage" "$dest"
  info "created: $dest"
}
# ONLY the tools (no development code): forge, every pinned solc, forge-std. Root-owned, read-only, world-readable.
stage_bench_tools() {
  local d=$1 v
  install -d "$d/bin" "$d/lib"
  cp -- "$TOOLS_IMAGE/bin/forge" "$d/bin/forge"
  for v in "$TOOLS_IMAGE"/solc/*/; do v=${v%/}; v=${v##*/}; install -d "$d/solc/$v"; cp -- "$TOOLS_IMAGE/solc/$v/solc" "$d/solc/$v/solc"; done
  cp -r -- "$TOOLS_IMAGE/lib/forge-std" "$d/lib/forge-std"
  seal_tree "$d"
}
# ONLY the public author-kit documents, from the pinned repository.
stage_author_kit() {
  local d=$1 f
  for f in $AUTHOR_KIT_FILES; do cp -r -- "$KIT_DIR/repo/$AUTHOR_KIT_SRC/$f" "$d/$f"; done
  seal_tree "$d"
}
# The validator's sandbox (deploy/tools/sandbox.sh via tool-host/exec.ts and tool-host/cgroup.ts) limits memory, processes and CPU with
# a per-run cgroup, on cgroup v1 (the legacy hierarchy) or v2 (the unified hierarchy, Debian 12's default: no boot option, no reboot).
# cgroup_mode prints v1 or v2 as tool-host/cgroup.ts decides it (v1 preferred when its three controllers are mounted), or fails.
cgroup_mode() {
  local c ok=1
  for c in memory pids cpu; do
    [ -f "/sys/fs/cgroup/$c/cgroup.procs" ] && [ "$(stat -f -c %T "/sys/fs/cgroup/$c/")" = cgroupfs ] || { ok=0; break; }
  done
  [ "$ok" = 1 ] && { echo v1; return 0; }
  [ "$(stat -f -c %T /sys/fs/cgroup/ 2>/dev/null)" = cgroup2fs ] && [ -f /sys/fs/cgroup/cgroup.controllers ] || return 1
  for c in memory pids cpu; do grep -qw "$c" /sys/fs/cgroup/cgroup.controllers || return 1; done
  echo v2
}
# cgroup_probe: proves that the limits the sandbox relies on are ENFORCED on this boot, in a temporary cgroup under the sandbox's own
# parent agentsmith-tools (the layout tool-host/cgroup.ts uses; on v2 the parent holds no process and enables memory, pids and cpu for
# its children): every limit is written and read back, then a memory hog is OOM-killed (oom_kill in memory.events, v1
# memory.oom_control), a fork beyond pids.max is refused (pids.events), and a busy loop is throttled (nr_throttled in cpu.stat). The
# temporary cgroup is removed again. Sets CG_PROBE_OUT to the mode and the evidence; returns 1 on any failure.
CG_PROBE_OUT=""
cg_probe_join() { # DIR... -- CMD...: run CMD as root in every DIR's cgroup (root is exempt from RLIMIT_NPROC, not from pids.max)
  # shellcheck disable=SC2016
  timeout -k 2 30 sh -c 'while [ "$1" != -- ]; do echo $$ > "$1/cgroup.procs" || exit 99; shift; done; shift; exec "$@"' sh "$@"
}
cg_probe_remove() { # DIR...: kill what is left, then remove each directory; prints the ones that could not be removed
  local f p
  for f in "$@"; do
    [ -f "$f/cgroup.kill" ] && echo 1 > "$f/cgroup.kill" 2>/dev/null
    for _ in 1 2 3 4 5 6 7 8 9 10; do
      [ -d "$f" ] || break
      while read -r p; do kill -9 "$p" 2>/dev/null; done < "$f/cgroup.procs"
      rmdir "$f" 2>/dev/null && break
      sleep 0.3
    done
    [ -d "$f" ] && echo " not-removed:$f"
  done
  return 0
}
cgroup_probe() {
  local mode n d dm dp dc c f ev="" dirs=()
  CG_PROBE_OUT=""
  mode=$(cgroup_mode) || { CG_PROBE_OUT="no cgroup v1 or v2 memory/pids/cpu controllers"; return 1; }
  n=benchvm-probe-$$
  if [ "$mode" = v2 ]; then
    for c in memory pids cpu; do grep -qw "$c" /sys/fs/cgroup/cgroup.subtree_control || echo "+$c" > /sys/fs/cgroup/cgroup.subtree_control; done 2>/dev/null
    mkdir -p /sys/fs/cgroup/agentsmith-tools 2>/dev/null
    for c in memory pids cpu; do grep -qw "$c" /sys/fs/cgroup/agentsmith-tools/cgroup.subtree_control || echo "+$c" > /sys/fs/cgroup/agentsmith-tools/cgroup.subtree_control; done 2>/dev/null
    d=/sys/fs/cgroup/agentsmith-tools/$n; dm=$d; dp=$d; dc=$d; dirs=("$d")
    mkdir "$d" 2>/dev/null || { CG_PROBE_OUT="$mode: cannot create $d"; return 1; }
    { echo 67108864 > "$d/memory.max"; [ ! -f "$d/memory.swap.max" ] || echo 0 > "$d/memory.swap.max"; echo 4 > "$d/pids.max"; echo "10000 100000" > "$d/cpu.max"; } 2>/dev/null
    [ "$(cat "$d/memory.max" 2>/dev/null)" = 67108864 ] && [ "$(cat "$d/pids.max" 2>/dev/null)" = 4 ] && [ "$(cat "$d/cpu.max" 2>/dev/null)" = "10000 100000" ] \
      && { [ ! -f "$d/memory.swap.max" ] || [ "$(cat "$d/memory.swap.max")" = 0 ]; } || ev+=" limits-NOT-SET"
  else
    dm=/sys/fs/cgroup/memory/agentsmith-tools/$n; dp=/sys/fs/cgroup/pids/agentsmith-tools/$n; dc=/sys/fs/cgroup/cpu/agentsmith-tools/$n; dirs=("$dm" "$dp" "$dc")
    mkdir -p "${dirs[@]}" 2>/dev/null || { CG_PROBE_OUT="$mode: cannot create the probe cgroups$(cg_probe_remove "${dirs[@]}")"; return 1; }
    { echo 67108864 > "$dm/memory.limit_in_bytes"; [ ! -f "$dm/memory.memsw.limit_in_bytes" ] || echo 67108864 > "$dm/memory.memsw.limit_in_bytes"
      echo 4 > "$dp/pids.max"; echo 100000 > "$dc/cpu.cfs_period_us"; echo 10000 > "$dc/cpu.cfs_quota_us"; } 2>/dev/null
    [ "$(cat "$dm/memory.limit_in_bytes" 2>/dev/null)" = 67108864 ] && [ "$(cat "$dp/pids.max" 2>/dev/null)" = 4 ] \
      && [ "$(cat "$dc/cpu.cfs_quota_us" 2>/dev/null)" = 10000 ] || ev+=" limits-NOT-SET"
  fi
  cg_probe_join "${dirs[@]}" -- dd if=/dev/zero of=/dev/null bs=256M count=1 >/dev/null 2>&1 || true
  if [ "$mode" = v2 ]; then f=$(sed -n 's/^oom_kill //p' "$dm/memory.events" 2>/dev/null); else f=$(sed -n 's/^oom_kill //p' "$dm/memory.oom_control" 2>/dev/null); fi
  if [ "${f:-0}" -ge 1 ]; then ev+=" memory: a 256 MiB allocation under a 64 MiB limit was OOM-killed (oom_kill $f);"; else ev+=" memory-NOT-ENFORCED"; fi
  f=$(sed -n 's/^nr_throttled //p' "$dc/cpu.stat" 2>/dev/null)
  cg_probe_join "${dirs[@]}" -- timeout 2 sh -c 'while :; do :; done' >/dev/null 2>&1 || true
  c=$(sed -n 's/^nr_throttled //p' "$dc/cpu.stat" 2>/dev/null)
  if [ "${c:-0}" -gt "${f:-0}" ]; then ev+=" cpu: a 2 s busy loop under a 10% quota was throttled (nr_throttled +$((c - f)));"; else ev+=" cpu-NOT-ENFORCED"; fi
  # last, because the sleeping children stay until cg_probe_remove kills them
  cg_probe_join "${dirs[@]}" -- sh -c 'for i in 1 2 3 4 5 6 7 8; do sleep 30 & done; wait' >/dev/null 2>&1 || true
  f=$(sed -n 's/^max //p' "$dp/pids.events" 2>/dev/null)
  if [ "${f:-0}" -ge 1 ]; then ev+=" pids: a fork beyond pids.max 4 was refused (max $f)"; else ev+=" pids-NOT-ENFORCED"; fi
  ev+=$(cg_probe_remove "${dirs[@]}")
  CG_PROBE_OUT="cgroup $mode:$ev"
  case $ev in *NOT-*|*not-removed*) return 1 ;; esac
  return 0
}
proc_hidden() { awk '$2 == "/proc" && $3 == "proc" { print $4 }' /proc/self/mounts | tail -1 | grep -qE '(^|,)hidepid=(2|invisible)(,|$)'; }
fetch_verified() {
  local url=$1 sha=$2 out=$3
  env -i "${E[@]}" curl -fsSL --proto =https --proto-redir =https --max-filesize 314572800 -o "$out" "$url" || die "download failed: $url"
  [ "$(fsha "$out")" = "$sha" ] || { rm -f "$out"; die "CHECKSUM MISMATCH for $url (pin $sha); nothing installed"; }
}
root_only_dir() { # PATH: create 0700 root:root, or accept it only if it already is exactly that
  if [ -e "$1" ] || [ -L "$1" ]; then
    [ -d "$1" ] && [ ! -L "$1" ] && [ "$(stat -c '%a %U %G' "$1")" = "700 root root" ] || die "refusing: $1 exists and is not a 0700 root:root directory"
  else install -d -o root -g root -m 0700 "$1"; fi
}

do_kit() {
  local commit=${1:-$KIT_COMMIT} want=${2:-$KIT_TREE_SHA256} home tmp got stage
  require_root; require_debian12
  [ -n "${1:-}" ] || [[ $KIT_COMMIT =~ ^[0-9a-f]{40}$ ]] || die "this benchvm.sh has no pinned kit yet (KIT_COMMIT is a placeholder): use the release whose pins the plan records"
  [[ $commit =~ ^[0-9a-f]{40}$ ]] && [[ $want =~ ^[0-9a-f]{64}$ ]] || die "usage: $0 kit COMMIT TREE_SHA256 (40 and 64 lower-case hex; both from the plan)"
  home=/home/$KIT_ROLE
  id "$KIT_ROLE" >/dev/null 2>&1 && same_as "$LAUNCHER" launcher_content || die "run '$0 setup $KIT_ROLE' first"
  if nft list table inet benchvm >/dev/null 2>&1; then
    die "the network lock is active: 'kit' downloads, so it runs between 'setup' and 'lock' (see README: Recovery)"
  fi
  set_clean_env /root

  info "kit 1/9: packages (git sudo xz-utils)"
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq git sudo xz-utils >/dev/null

  info "kit 2/9: the validator sandbox's cgroup limits (memory, pids, cpu; cgroup v2 on Debian 12, or v1) are enforced on this boot"
  # benchvm/4: no boot option and no reboot. If the limits cannot be enforced, kit stops here (fail closed); nothing was changed.
  cgroup_probe || die "the validator sandbox cannot enforce its limits on this boot ($CG_PROBE_OUT). Nothing was changed; do not change boot options: delete the VM and report."
  info "enforced: $CG_PROBE_OUT"

  info "kit 3/9: /proc hidepid=2 (other users' processes invisible)"
  install_file "$HIDEPID_UNIT" 0644 hidepid_unit_content
  systemctl daemon-reload
  systemctl enable --now benchvm-hidepid.service >/dev/null
  proc_hidden || die "/proc is not mounted with hidepid=2 after starting benchvm-hidepid.service"

  info "kit 4/9: root-only kit directory $KIT_DIR"
  [ "$(stat -c '%a %U %G' /root)" = "700 root root" ] || die "/root is not 0700 root:root, so the tools image under it would be readable; refusing"
  root_only_dir "$KIT_DIR"
  rm -rf "$KIT_DIR"/*.tmp "$KIT_DIR"/stage.*   # leftovers of an interrupted kit run (only ever written by kit)
  root_only_dir "$KIT_TMP"
  if [ -e "$KIT_RECORD" ]; then
    grep -qx "commit=$commit" "$KIT_RECORD" && grep -qx "tree_sha256=$want" "$KIT_RECORD" \
      || die "refusing: $KIT_DIR already holds a kit of another commit or tree ($KIT_RECORD); on a VM, delete the VM"
  fi

  info "kit 5/9: repository $KIT_REPO_URL at $commit"
  if [ -e "$KIT_DIR/repo" ]; then
    [ "$(kgit -C "$KIT_DIR/repo" rev-parse HEAD 2>/dev/null)" = "$commit" ] || die "refusing: $KIT_DIR/repo is not at $commit"
    info "exists: $KIT_DIR/repo at $commit"
  else
    tmp=$KIT_DIR/repo.tmp
    kgit init -q "$tmp"
    kgit -C "$tmp" fetch -q --depth 1 "$KIT_REPO_URL" "$commit" || die "could not fetch $commit from $KIT_REPO_URL"
    kgit -C "$tmp" checkout -q --detach FETCH_HEAD
    got=$(kgit -C "$tmp" rev-parse HEAD)
    [ "$got" = "$commit" ] || { rm -rf "$tmp"; die "COMMIT MISMATCH: fetched $got, the pin is $commit; nothing installed"; }
    mv "$tmp" "$KIT_DIR/repo"
    info "fetched: $KIT_DIR/repo at $commit"
  fi
  [ -z "$(kgit -C "$KIT_DIR/repo" status --porcelain --untracked-files=all)" ] || die "refusing: $KIT_DIR/repo has local changes"
  got=$(tree_digest "$KIT_DIR/repo") || die "could not compute the tree digest"
  [ "$got" = "$want" ] || die "TREE DIGEST MISMATCH: $commit has tree digest $got, the pin is $want. Nothing more installed; delete the VM (or $KIT_DIR)."
  info "tree digest matches the pin: $want"

  info "kit 6/9: Node $NODE_VERSION"
  if [ -e "$KIT_DIR/node" ]; then
    [ "$(fsha "$KIT_DIR/node/bin/node")" = "$NODE_BIN_SHA256" ] || die "refusing: $KIT_DIR/node is not the pinned Node"
    info "unchanged: $KIT_DIR/node"
  else
    fetch_verified "$NODE_URL" "$NODE_TAR_SHA256" "$KIT_DIR/node.tar.xz.tmp"
    install -d -m 0700 "$KIT_DIR/node.tmp"
    tar -xJf "$KIT_DIR/node.tar.xz.tmp" -C "$KIT_DIR/node.tmp" --strip-components=1 --no-same-owner
    rm -f "$KIT_DIR/node.tar.xz.tmp"
    [ "$(fsha "$KIT_DIR/node.tmp/bin/node")" = "$NODE_BIN_SHA256" ] || die "CHECKSUM MISMATCH for the extracted node binary"
    mv "$KIT_DIR/node.tmp" "$KIT_DIR/node"
    info "created: $KIT_DIR/node"
  fi
  [ "$(env -i "${E[@]}" node --version)" = "$NODE_VERSION" ] || die "node --version is not $NODE_VERSION"

  info "kit 7/9: uv $UV_VERSION (the tools-image build needs exactly this version)"
  if [ -e "$UV_BIN" ]; then
    [ "$(fsha "$UV_BIN")" = "$UV_BIN_SHA256" ] || die "refusing to overwrite $UV_BIN: it is not the pinned uv"
    info "unchanged: $UV_BIN"
  else
    fetch_verified "$UV_URL" "$UV_TAR_SHA256" "$KIT_DIR/uv.tar.gz.tmp"
    install -d -m 0700 "$KIT_DIR/uv.tmp"
    tar -xzf "$KIT_DIR/uv.tar.gz.tmp" -C "$KIT_DIR/uv.tmp" --strip-components=1 --no-same-owner
    [ "$(fsha "$KIT_DIR/uv.tmp/uv")" = "$UV_BIN_SHA256" ] || die "CHECKSUM MISMATCH for the extracted uv binary"
    install -d -m 0755 "$(dirname "$UV_BIN")"
    install -o root -g root -m 0755 "$KIT_DIR/uv.tmp/uv" "$UV_BIN"
    rm -rf "$KIT_DIR/uv.tmp" "$KIT_DIR/uv.tar.gz.tmp"
    info "created: $UV_BIN"
  fi

  info "kit 8/9: npm ci (install scripts off) and the pinned tools image (scripts/tools-image.sh build, then verify)"
  if [ -e "$KIT_DIR/repo/node_modules" ]; then
    [ -f "$KIT_RECORD" ] || die "refusing: $KIT_DIR/repo/node_modules exists but there is no kit record (an interrupted kit run?): remove that node_modules and run kit again"
    KR_NM=$(nm_digest "$KIT_DIR/repo") || die "could not hash node_modules"
    grep -qx "node_modules_sha256=$KR_NM" "$KIT_RECORD" || die "refusing: $KIT_DIR/repo/node_modules differs from the kit record"
    info "unchanged: $KIT_DIR/repo/node_modules"
  else
    (cd "$KIT_DIR/repo" && env -i "${E[@]}" npm_config_cache="$KIT_DIR/npm-cache.tmp" npm ci --ignore-scripts --no-audit --no-fund --loglevel=error) \
      || die "npm ci failed"
    rm -rf "$KIT_DIR/npm-cache.tmp"
    KR_NM=$(nm_digest "$KIT_DIR/repo") || die "could not hash node_modules"
    info "created: $KIT_DIR/repo/node_modules"
  fi
  # The build verifies every installed tree against the lock and refuses on any difference. KNOWN DEFECT (found by the benchvm/3 test,
  # not fixed here): eth_abi, eth_rlp and hexbytes all ship a top-level site-packages/docs/; which copy survives depends on uv's install
  # order, and the lock recorded the (rare) tree in which hexbytes' copy won, so a fresh build normally fails "NOT REPRODUCIBLE:
  # virtualenv tree". Until the tools lock/build is fixed (and the kit commit re-pinned), 'kit' stops here, fail-closed.
  if ! (cd "$KIT_DIR/repo" && env -i "${E[@]}" scripts/tools-image.sh build) 2> >(tee "$KIT_DIR/build-err.tmp" >&2); then
    sleep 1
    grep -q 'NOT REPRODUCIBLE: virtualenv tree' "$KIT_DIR/build-err.tmp" && { rm -f "$KIT_DIR/build-err.tmp"
      die "the tools image's virtualenv did not reproduce the lock (the known site-packages/docs/ clash; README: Known limits). Nothing more installed."; }
    rm -f "$KIT_DIR/build-err.tmp"; die "tools-image build failed"
  fi
  rm -f "$KIT_DIR/build-err.tmp"
  (cd "$KIT_DIR/repo" && env -i "${E[@]}" scripts/tools-image.sh verify) >/dev/null || die "the tools image does not verify"
  info "tools image verified: $TOOLS_IMAGE"

  info "kit 9/9: publish the tools and the author-kit documents; the validator wrapper and its single sudo rule"
  stage=$(mktemp -d "$KIT_DIR/stage.XXXXXX"); stage_bench_tools "$stage"; install_tree "$stage" "$BENCH_TOOLS"
  stage=$(mktemp -d "$KIT_DIR/stage.XXXXXX"); stage_author_kit "$stage"; install_tree "$stage" "$AUTHOR_KIT_DIR"
  if [ -e "$home/author-kit" ] || [ -L "$home/author-kit" ]; then
    [ -L "$home/author-kit" ] && [ "$(readlink "$home/author-kit")" = "$AUTHOR_KIT_DIR" ] || die "refusing: $home/author-kit exists and is not benchvm's link to $AUTHOR_KIT_DIR"
    info "unchanged: $home/author-kit -> $AUTHOR_KIT_DIR"
  else ln -s "$AUTHOR_KIT_DIR" "$home/author-kit"; info "created: $home/author-kit -> $AUTHOR_KIT_DIR"; fi
  if [ -e "$home/bundles" ] || [ -L "$home/bundles" ]; then
    [ -d "$home/bundles" ] && [ ! -L "$home/bundles" ] && [ "$(stat -c %U "$home/bundles")" = "$KIT_ROLE" ] || die "refusing: $home/bundles is not a directory owned by $KIT_ROLE"
    info "exists: $home/bundles"
  else install -d -o "$KIT_ROLE" -g "$KIT_ROLE" -m 0700 "$home/bundles"; info "created: $home/bundles"; fi
  root_only_dir "$VALIDATE_WORK"
  root_only_dir "$VALIDATE_LOGS"
  install_file "$VALIDATE_BIN" 0700 wrapper_content
  tmp=$(mktemp); sudoers_content > "$tmp"
  visudo -cqf "$tmp" || { rm -f "$tmp"; die "visudo rejects the bench-validate rule; nothing installed"; }
  rm -f "$tmp"
  install_file "$SUDOERS_FILE" 0440 sudoers_content
  visudo -cq || die "visudo -c fails with $SUDOERS_FILE in place: remove it (as root) and report"
  KR_COMMIT=$commit KR_TREE=$want
  install_file "$KIT_RECORD" 0600 kit_record_content
  bvlog "kit installed ($BENCHVM_VERSION)"
  info "kit done. Next: '$0 lock', then '$0 verify $KIT_ROLE' (its V27-V38 check the kit, including a live EX01 validation)."
}

do_tree_digest() {
  local commit=${1:-} src=${2:-.} tmp d
  [[ $commit =~ ^[0-9a-f]{40}$ ]] || die "usage: $0 tree-digest COMMIT [GIT_DIR]"
  tmp=$(mktemp -d); set_clean_env "$tmp" "$tmp"
  kgit clone -q --no-checkout --no-hardlinks -- "$src" "$tmp/r" || { rm -rf "$tmp"; die "cannot clone $src"; }
  kgit -C "$tmp/r" checkout -q --detach "$commit" || { rm -rf "$tmp"; die "no commit $commit in $src"; }
  d=$(tree_digest "$tmp/r") || { rm -rf "$tmp"; die "could not compute the digest"; }
  rm -rf "$tmp"
  echo "$d"
}

# ---------------------------------- verify ----------------------------------
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); printf 'PASS  %-4s %s\n' "$1" "$2"; }
bad()  { FAIL=$((FAIL+1)); printf 'FAIL  %-4s %s\n' "$1" "$2"; }
note() { printf 'INFO  %-4s %s\n' "$1" "$2"; }
same_as() { local path=$1 fn=$2; [ -f "$path" ] && cmp -s <("$fn") "$path"; }

as_role() { timeout 120 runuser -u "$VROLE" -- "$@" </dev/null; }
rec_get() { sed -n "s/^$1=//p" "$KIT_RECORD" 2>/dev/null | head -1; }

# V27-V38: the validator kit. Every check needs its positive evidence; a missing path or a failed probe is a FAIL, never a PASS.
verify_kit() {
  local role=$1 home=/home/$1 p fails v n out rc name stage expect cmds
  VROLE=$role
  set_clean_env /root
  KR_COMMIT=$(rec_get commit); KR_TREE=$(rec_get tree_sha256); KR_NM=$(rec_get node_modules_sha256)

  if [ -f "$KIT_RECORD" ] && [[ $KR_COMMIT =~ ^[0-9a-f]{40}$ ]] && [[ $KR_TREE =~ ^[0-9a-f]{64}$ ]] && [[ $KR_NM =~ ^[0-9a-f]{64}$ ]] \
     && same_as "$KIT_RECORD" kit_record_content && [ "$(kgit -C "$KIT_DIR/repo" rev-parse HEAD 2>/dev/null)" = "$KR_COMMIT" ] \
     && [ -z "$(kgit -C "$KIT_DIR/repo" status --porcelain --untracked-files=all 2>/dev/null || echo dirty)" ] \
     && [ "$(tree_digest "$KIT_DIR/repo" 2>/dev/null)" = "$KR_TREE" ]; then
    ok V27 "validator kit at commit $KR_COMMIT, tree digest $KR_TREE (both must equal the plan's pins)"
  else bad V27 "validator kit missing, changed, or not at its recorded commit and tree (run 'kit' before 'lock')"; fi

  if [ "$(fsha "$KIT_DIR/node/bin/node")" = "$NODE_BIN_SHA256" ] && [ "$(fsha "$UV_BIN")" = "$UV_BIN_SHA256" ] \
     && [ -n "$KR_NM" ] && [ "$(nm_digest "$KIT_DIR/repo" 2>/dev/null)" = "$KR_NM" ]; then
    ok V28 "Node $NODE_VERSION and uv $UV_VERSION are the pinned binaries; node_modules matches the kit record"
  else bad V28 "Node, uv or node_modules missing or changed"; fi

  if [ "$(stat -c '%a %U' /root)" = "700 root" ] && (cd "$KIT_DIR/repo" 2>/dev/null && env -i "${E[@]}" scripts/tools-image.sh verify >/dev/null 2>&1); then
    ok V29 "the pinned tools image verifies byte for byte; it sits under /root (0700)"
  else bad V29 "the tools image does not verify, or /root is not 0700"; fi

  # V30: nothing of the kit is readable (or, for directories, listable or traversable) by the role; positive control first
  fails=""
  as_role test -r /etc/passwd || fails+=" (probe broken: $role cannot read /etc/passwd)"
  for p in "$KIT_DIR" "$KIT_DIR/repo" "$KIT_DIR/repo/$VALIDATOR_REL" "$KIT_DIR/repo/eval/usx-vs/validate-bundle.sh" "$KIT_DIR/repo/node_modules" \
           "$KIT_DIR/repo/node_modules/tsx/package.json" "$KIT_DIR/node/bin/node" "$KIT_RECORD" "$TOOLS_IMAGE" "$TOOLS_IMAGE/manifest.json" \
           "$TOOLS_IMAGE/venv" "$VALIDATE_BIN" "$SUDOERS_FILE" "$VALIDATE_WORK" "$VALIDATE_LOGS"; do
    if [ ! -e "$p" ]; then fails+=" missing:$p"
    elif [ -d "$p" ]; then { as_role test -r "$p" || as_role test -x "$p" || as_role ls -- "$p"; } >/dev/null 2>&1 && fails+=" readable:$p"
    else { as_role test -r "$p" || as_role cat -- "$p"; } >/dev/null 2>&1 && fails+=" readable:$p"; fi
  done
  for p in "$KIT_DIR" "$KIT_TMP" "$VALIDATE_WORK" "$VALIDATE_LOGS" "$VALIDATE_BIN"; do [ "$(stat -c '%a %U %G' "$p" 2>/dev/null)" = "700 root root" ] || fails+=" mode:$p"; done
  # caches and temporary copies of the machinery must never sit in the shared temporary directories
  p=$(find /tmp /var/tmp /dev/shm -mindepth 1 -maxdepth 1 \( -name 'tsx-*' -o -name 'node-compile-cache' -o -name 'agentsmith-*' -o -name 'tools-*' \
      -o -name 'npm-*' -o -name 'benchvm*' \) 2>/dev/null | head -3 | tr '\n' ' ')
  [ -z "$p" ] || fails+=" temp-residue:$p"
  [ -z "$fails" ] && ok V30 "$role cannot read the repository, the validator, node_modules, Node, the tools image, the wrapper, the sudo rule, work dirs or logs; no kit residue in /tmp, /var/tmp, /dev/shm" \
    || bad V30 "kit isolation broken:$fails"

  if same_as "$HIDEPID_UNIT" hidepid_unit_content && proc_hidden && ! as_role cat /proc/1/cmdline >/dev/null 2>&1 \
     && ! as_role cat /proc/1/environ >/dev/null 2>&1 && ! as_role ls /proc/1/fd >/dev/null 2>&1 && as_role cat /proc/self/cmdline >/dev/null 2>&1; then
    ok V31 "/proc has hidepid=2: $role cannot see another user's process (cmdline, environ, fd of pid 1 refused)"
  else bad V31 "/proc is not hidepid=2, or $role can read another user's /proc entries"; fi

  same_as "$VALIDATE_BIN" wrapper_content && [ "$(stat -c '%a %U %G' "$VALIDATE_BIN")" = "700 root root" ] \
    && ok V32 "bench-validate matches benchvm and is root-only (0700)" || bad V32 "bench-validate missing or changed"

  expect="(root) NOPASSWD: $VALIDATE_BIN ^[A-Za-z0-9_-]{1\\,64}( --set (S1|S2|example))?\$"   # as sudo -l prints it
  out=$(sudo -l -U "$role" 2>/dev/null || true)
  cmds=$(sed -n '/may run the following commands/,$p' <<<"$out" | tail -n +2 | sed -e 's/^[[:space:]]*//' -e '/^$/d')
  if same_as "$SUDOERS_FILE" sudoers_content && [ "$(stat -c '%a %U %G' "$SUDOERS_FILE")" = "440 root root" ] && visudo -cq >/dev/null 2>&1 \
     && [ "$cmds" = "$expect" ]; then ok V33 "sudo: $role may run exactly one command: $expect"
  else bad V33 "sudo rule missing or changed, visudo -c fails, or sudo -l -U $role lists anything else: $(echo "$cmds" | tr '\n' '|')"; fi

  fails=""
  stage=$(mktemp -d "$KIT_DIR/stage.XXXXXX" 2>/dev/null) && stage_bench_tools "$stage" 2>/dev/null && same_tree "$stage" "$BENCH_TOOLS" || fails+=" content"
  [ -n "$stage" ] && rm -rf "$stage"
  v=$(as_role "$BENCH_TOOLS/bin/forge" --version 2>/dev/null | head -1 || true); [[ $v == *1.5.1* ]] || fails+=" forge"
  n=0; for p in "$BENCH_TOOLS"/solc/*/solc; do n=$((n + 1)); as_role "$p" --version 2>/dev/null | grep -q '^Version:' || fails+=" ${p#"$BENCH_TOOLS"/}"; done
  [ "$n" -ge 1 ] || fails+=" no-solc"
  as_role test -w "$BENCH_TOOLS/bin/forge" && fails+=" writable"
  [ -z "$fails" ] && ok V34 "$BENCH_TOOLS: forge ($v), $n solc and forge-std as in the image, runnable and read-only for $role" \
    || bad V34 "$BENCH_TOOLS missing, changed, or not runnable by $role:$fails"

  fails=""
  stage=$(mktemp -d "$KIT_DIR/stage.XXXXXX" 2>/dev/null) && stage_author_kit "$stage" 2>/dev/null && same_tree "$stage" "$AUTHOR_KIT_DIR" || fails+=" content"
  [ -n "$stage" ] && rm -rf "$stage"
  [ -L "$home/author-kit" ] && [ "$(readlink "$home/author-kit")" = "$AUTHOR_KIT_DIR" ] || fails+=" link"
  as_role test -r "$home/author-kit/AUTHOR-BRIEF.md" || fails+=" unreadable"
  as_role test -w "$AUTHOR_KIT_DIR/AUTHOR-BRIEF.md" && fails+=" writable"
  [ -d "$home/bundles" ] && [ ! -L "$home/bundles" ] && [ "$(stat -c %U "$home/bundles")" = "$role" ] || fails+=" bundles-dir"
  [ -z "$fails" ] && ok V35 "$AUTHOR_KIT_DIR (linked as ~$role/author-kit) holds only $AUTHOR_KIT_FILES, read-only, as pinned; $home/bundles is $role's" \
    || bad V35 "author-kit documents or bundles dir wrong:$fails"

  if cgroup_probe; then ok V36 "the validator sandbox's cgroup limits are enforceable: $CG_PROBE_OUT"
  else bad V36 "the validator sandbox's cgroup limits are NOT enforceable: $CG_PROBE_OUT"; fi

  # V37: live run as the role, through sudo, on a fresh copy of EX01
  rc=99; out=""
  name=$(as_role mktemp -d "$home/bundles/benchvm-verify-XXXXXX" 2>/dev/null || true); name=${name##*/}
  if [ -n "$name" ] && as_role cp -r "$AUTHOR_KIT_DIR/EX01/." "$home/bundles/$name/" && as_role chmod -R u+w "$home/bundles/$name"; then
    out=$(timeout 3600 runuser -u "$role" -- sudo -n "$VALIDATE_BIN" "$name" --set example </dev/null 2>&1) && rc=0 || rc=$?
  fi
  [ -n "$name" ] && as_role rm -rf "$home/bundles/$name"
  if [ "$rc" -eq 0 ] && grep -qx 'ALL CHECKS PASS' <<<"$out" && grep -q '"schema": "agentsmith-usx-vs-validation/1"' <<<"$out" \
     && ! grep -qE '/opt/benchvm-kit|/root/|/var/lib/benchvm|/var/log/benchvm|apps/api|node_modules' <<<"$out" && [ -z "$(ls -A "$VALIDATE_WORK" 2>/dev/null)" ]; then
    ok V37 "$role ran 'sudo bench-validate' on a copy of EX01: ALL CHECKS PASS, exit 0, no kit path in the output, work dir cleaned"
  else bad V37 "live validation as $role failed (exit $rc): $(grep -E 'ALL CHECKS|FAILED|REFUSED|bench-validate:' <<<"$out" | head -2 | tr '\n' ' ')"; fi

  # V38: everything else through sudo is refused (only meaningful if V37 showed the allowed command works)
  fails=""
  [ "$rc" -eq 0 ] || fails+=" (no positive control: V37 failed)"
  probe() { out=$(timeout 60 runuser -u "$role" -- "$@" </dev/null 2>&1) && fails+=" allowed:'$*'"; grep -qE 'commit=|ALL CHECKS|"schema"' <<<"$out" && fails+=" leaked:'$*'"
    grep -qE '^(bench-validate:|usage: sudo /usr/local/bin/bench-validate)' <<<"$out" && fails+=" sudo-let-through:'$*'"; return 0; }
  probe sudo -n cat "$KIT_RECORD"
  probe sudo -n "$VALIDATE_BIN" ../x
  probe sudo -n "$VALIDATE_BIN" benchvm-x --set example --out /tmp/x
  probe sudo -n "$VALIDATE_BIN" benchvm-x extra
  probe sudo -n FOO=1 "$VALIDATE_BIN" benchvm-x
  probe sudo -n -E "$VALIDATE_BIN" benchvm-x
  probe sudo -n -e /etc/hosts
  probe sudoedit -n "$KIT_RECORD"
  probe sudo -n -s true
  probe sudo -n -i true
  [ -z "$fails" ] && ok V38 "$role is refused: sudo cat of the kit, '../' names, extra arguments, environment passing, sudo -e/sudoedit, -s, -i" \
    || bad V38 "sudo allows more than bench-validate NAME:$fails"
}

do_verify() {
  local role=$1 home n out v
  require_root; check_role "$role"
  home=/home/$role
  echo "== benchvm verify ($BENCHVM_VERSION) role=$role host=$(hostname) $(date -u +%FT%TZ) =="

  ( . /etc/os-release; [ "${ID:-}" = debian ] && [ "${VERSION_ID:-}" = 12 ] ) && ok V01 "Debian 12" || bad V01 "not Debian 12"

  out=$(sshd -T 2>/dev/null || true)
  grep -qx 'passwordauthentication no' <<<"$out" && grep -qx 'kbdinteractiveauthentication no' <<<"$out" \
    && ok V02 "SSH password and keyboard-interactive logins off" || bad V02 "SSH password logins not fully off"
  grep -qxE 'permitrootlogin (without-password|prohibit-password)' <<<"$out" \
    && ok V03 "root SSH by key only" || bad V03 "root SSH not restricted to keys"
  same_as "$SSHD_DROPIN" sshd_dropin_content && ok V04 "sshd drop-in matches benchvm" || bad V04 "sshd drop-in missing or changed"

  n=$(authorized_key_count)
  if [ "$n" -eq 1 ]; then ok V05 "exactly one root SSH key: $(ssh-keygen -lf /root/.ssh/authorized_keys | awk '{print $2}') (must equal the phone's)"
  else bad V05 "root has $n SSH keys (expected 1)"; fi
  out=$(find /home -name authorized_keys 2>/dev/null || true)
  [ -z "$out" ] && ok V06 "no other authorized_keys under /home" || bad V06 "extra authorized_keys: $out"

  if id "$role" >/dev/null 2>&1; then
    ok V07 "user $role exists (uid $(id -u "$role"))"
    id -nG "$role" | tr ' ' '\n' | grep -qxE 'sudo|adm|wheel|root' && bad V08 "user $role is in a privileged group" \
      || ok V08 "user $role has no privileged group"
    v=$(passwd -S "$role" | awk '{print $2}')
    case "$v" in L|NP) ok V09 "user $role has no usable password ($v)";; *) bad V09 "user $role has a password ($v)";; esac
    # benchvm/3: the one exception is benchvm's own bench-validate rule, and only while it is exactly benchvm's (V33 checks it in full)
    out=$(grep -rlsw "$role" /etc/sudoers /etc/sudoers.d 2>/dev/null || true)
    if [ -z "$out" ]; then ok V10 "no sudoers entry for $role"
    elif [ "$role" = "$KIT_ROLE" ] && [ "$out" = "$SUDOERS_FILE" ] && same_as "$SUDOERS_FILE" sudoers_content; then
      ok V10 "no sudoers entry for $role except benchvm's single bench-validate rule (V33)"
    else bad V10 "sudoers mentions $role: $(echo "$out" | tr '\n' ' ')"; fi
  else
    bad V07 "user $role missing"
  fi

  dpkg -s tmux >/dev/null 2>&1 && dpkg -s age >/dev/null 2>&1 && ok V11 "tmux and age installed" || bad V11 "tmux or age missing"

  if [ -x "$home/.local/bin/claude" ]; then
    v=$(runuser -l "$role" -c "$home/.local/bin/claude --version" 2>/dev/null | head -1 || true)
    ok V12 "Claude Code installed: ${v:-version unknown}"
  else
    bad V12 "Claude Code not installed for $role"
  fi
  same_as "$LAUNCHER" launcher_content && [ "$(stat -c %U "$LAUNCHER")" = root ] \
    && ok V13 "bench-claude launcher matches benchvm and is root-owned" || bad V13 "bench-claude launcher missing or changed"
  same_as "$ATTACH" attach_content && ok V14 "bench (tmux attach) matches benchvm" || bad V14 "bench missing or changed"
  same_as "$MANAGED_SETTINGS" managed_settings_content && [ "$(stat -c %U "$MANAGED_SETTINGS")" = root ] \
    && ok V15 "managed settings match benchvm and are root-owned" || bad V15 "managed settings missing or changed"

  if ! id "$role" >/dev/null 2>&1; then bad V16 "cannot check $role's environment (user missing)"; else
  out=$(runuser -l "$role" -c 'env' 2>/dev/null | cut -d= -f1 | grep -iE 'TOKEN|SECRET|PASSW|API_KEY|LINODE|GITHUB|ANTHROPIC|AWS_|GH_' || true)
  [ -z "$out" ] && ok V16 "no credential-like variables in $role's login environment" || bad V16 "credential-like variables: $(echo "$out" | tr '\n' ' ')"
  out=$(ls -d "$home/.git-credentials" "$home/.netrc" "$home/.config/gh" "$home"/.ssh/id_* 2>/dev/null || true)
  [ -z "$out" ] && ok V17 "no git, gh, netrc or SSH private keys for $role" || bad V17 "credential files present: $(echo "$out" | tr '\n' ' ')"
  fi

  if [ -x "$home/.local/bin/claude" ]; then
    out=$(runuser -l "$role" -c "ENABLE_CLAUDEAI_MCP_SERVERS=false timeout 60 $home/.local/bin/claude mcp list" 2>&1 || true)
    if grep -qi 'no mcp servers' <<<"$out"; then ok V18 "claude mcp list: no MCP servers"
    else bad V18 "claude mcp list shows servers or could not be read (fail-closed): $(echo "$out" | head -3 | tr '\n' ' ')"; fi
  fi

  out=$(find "$home/.claude/projects" -path '*/memory/*' -type f 2>/dev/null | head -5 || true)
  [ -z "$out" ] && ok V19 "no local auto-memory files" || bad V19 "local auto-memory files exist: $(echo "$out" | tr '\n' ' ')"

  n=$( (grep -rIl 'AGE-SECRET-KEY-' /home /root/.claude 2>/dev/null || true) | wc -l)
  [ "$n" -eq 0 ] && ok V20 "KEY-1: no age secret key under /home or /root/.claude" || bad V20 "KEY-1: $n file(s) contain an age secret key"

  # ---- network lock (benchvm/2) ----
  same_as "$PROXY_ALLOW" proxy_allow_content && same_as "$PROXY_CONF" proxy_conf_content && same_as "$PROXY_UNIT" proxy_unit_content \
    && ok V21 "filtering proxy config matches benchvm (allowed: $ALLOWED_HOSTS)" || bad V21 "filtering proxy config missing or changed"
  if systemctl is-active --quiet benchvm-proxy.service && ! systemctl is-active --quiet tinyproxy.service \
     && [ "$(systemctl is-enabled tinyproxy.service 2>/dev/null || true)" = masked ]; then ok V22 "benchvm proxy running; distribution tinyproxy stopped and masked"
  else bad V22 "proxy service state wrong (benchvm-proxy must run; tinyproxy.service must be stopped and masked)"; fi
  out=$(nft list table inet benchvm 2>/dev/null || true)
  # nft prints users as numeric uids
  if same_as "$LOCK_NFT" lock_nft_content && grep -q 'policy drop' <<<"$out" \
     && grep -q "skuid $(id -u tinyproxy 2>/dev/null || echo none) tcp dport 443 accept" <<<"$out"; then
    ok V23 "network lock active (outbound policy drop; only the proxy may leave)"
  else bad V23 "network lock NOT active or changed (run '$0 lock')"; fi
  if id "$role" >/dev/null 2>&1; then
    # Direct (proxy bypassed) to a host that IS reachable through the proxy (V26): only the lock can make this fail.
    if runuser -u "$role" -- curl -sS -m 8 --noproxy '*' -o /dev/null https://api.anthropic.com/ 2>/dev/null; then
      bad V24 "$role can reach the internet directly, bypassing the proxy"
    else ok V24 "$role cannot reach the internet directly (api.anthropic.com without the proxy is blocked)"; fi
    out=$(runuser -u "$role" -- curl -sS -m 10 -o /dev/null -x "$PROXY_URL" https://example.com 2>&1 || true)
    grep -q '403' <<<"$out" && ok V25 "proxy refuses a host not on the allowlist (example.com: 403)" \
      || bad V25 "proxy did not refuse example.com as expected: $(echo "$out" | head -1)"
    v=$(runuser -u "$role" -- curl -sS -m 15 -o /dev/null -w '%{http_code}' -x "$PROXY_URL" https://api.anthropic.com/ 2>/dev/null || true)
    case "$v" in ""|000) bad V26 "allowed host api.anthropic.com not reachable through the proxy (got '${v:-none}')";;
                 *) ok V26 "allowed host api.anthropic.com reachable through the proxy (HTTP $v)";; esac
  fi

  # ---- validator kit (benchvm/3) ----
  if [ "$role" = "$KIT_ROLE" ]; then verify_kit "$role"
  elif [ -e "$KIT_DIR" ] || [ -e "$VALIDATE_BIN" ] || [ -e "$SUDOERS_FILE" ]; then bad V27 "a validator kit is present on a $role VM (it belongs on the author VM only)"
  else ok V27 "no validator kit (it belongs on the author VM only)"; fi

  [ -f "$home/.claude/.credentials.json" ] && note R1 "Claude login token present in $home/.claude (expected after login; residual risk R1, README)" \
    || note R1 "not logged in to Claude yet"
  systemctl is-active --quiet ssh && note S1 "ssh service active" || note S1 "ssh service NOT active"

  echo "----"
  if [ "$FAIL" -eq 0 ]; then
    echo "RESULT: PASS ($PASS/$PASS automatic checks). Now do manual checks M1-M5 (README). No work before they pass."
    return 0
  else
    echo "RESULT: FAIL ($FAIL of $((PASS+FAIL)) automatic checks failed). Do not start work. See README: Recovery."
    return 1
  fi
}

case "${1:-help}" in
  setup)  do_setup  "${2:-author}" ;;
  lock)   do_lock ;;
  unlock) do_unlock ;;
  verify) do_verify "${2:-author}" ;;
  kit)    do_kit "${2:-}" "${3:-}" ;;
  tree-digest) do_tree_digest "${2:-}" "${3:-.}" ;;
  help|-h|--help) sed -n '2,19p' "$0" ;;
  *) die "unknown command '$1' (setup|kit|lock|verify|unlock|tree-digest|help)" ;;
esac
