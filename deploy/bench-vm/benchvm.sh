#!/bin/bash
# benchvm.sh — set up and verify an isolated benchmark VM (USX vertical slice, Option B amended A).
#
#   benchvm.sh setup  [ROLE]   install and configure (idempotent; refuses to overwrite anything it did not write)
#   benchvm.sh lock            network lock: outbound traffic only through a filtering proxy to the allowed hosts (persistent)
#   benchvm.sh verify [ROLE]   read-only checks; prints a PASS/FAIL report; exit 0 only if every automatic check passes
#   benchvm.sh unlock          RECOVERY ONLY: removes the network lock (logged; verify then FAILS until 'lock' is run again)
#   benchvm.sh help
#
# ROLE is the non-root Claude user: author (default), evaluator, judge or adjudicator.
# Run as root on a fresh Debian 12 Linode. The script contains no credentials, keys, tokens or passwords and
# never asks for one. See deploy/bench-vm/README.md for the full procedure, cleanup and recovery.
set -euo pipefail
umask 022

BENCHVM_VERSION="benchvm/2"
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

# ---------------------------------- verify ----------------------------------
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); printf 'PASS  %-4s %s\n' "$1" "$2"; }
bad()  { FAIL=$((FAIL+1)); printf 'FAIL  %-4s %s\n' "$1" "$2"; }
note() { printf 'INFO  %-4s %s\n' "$1" "$2"; }
same_as() { local path=$1 fn=$2; [ -f "$path" ] && cmp -s <("$fn") "$path"; }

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
    if grep -rqsw "$role" /etc/sudoers /etc/sudoers.d 2>/dev/null; then bad V10 "sudoers mentions $role"; else ok V10 "no sudoers entry for $role"; fi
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
  help|-h|--help) sed -n '2,12p' "$0" ;;
  *) die "unknown command '$1' (setup|lock|verify|unlock|help)" ;;
esac
