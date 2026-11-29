# Author VM runbook (phone, iSH) — benchvm/4

One page, in order. Do one step, check the **You should see** line, then go on. If a screen doesn't match, stop and send a screenshot.
**Never** send a password, 2FA code, login code or anything from `id_ed25519` / an age key file to a chat.

> **Pins (Amendment 2):** commit `1434ddf34d4a0654afc09643a64d0f642f033186`, sha256 `2c514d8c723f4042da4a2e9dcd267a584d3b25eed3212a7c717c82e58f30c6ca`.
> Use this runbook only after the final emulated-VM run against the pinned kit has passed and the owner has approved the VM.

## Before you start (2 minutes)
- Phone charged; iSH open. In iSH: `ssh-keygen -lf .ssh/id_ed25519.pub` → note the first 8 characters of the fingerprint.
- iSH keys: **Esc** = tap `^` then `[`. **Paste** = the clipboard icon on the iSH toolbar. **Arrow keys** = drag on the four-arrow key.
- If SSH drops at any point: `ssh root@IP`, then `su - author`, then `bench` → you are back where you were.

## 1. Create the VM (Linode console, Safari) — only after the coordinator's cost question and your approval
Linodes → Create Linode: **Debian 12**, region **Sydney**, **Shared CPU → Linode 4 GB**, label **`bench-author-1`**, root password from
your password manager, SSH key **phone** ticked, firewall **`bench-fw`**, **Backups off**. Create.
**You should see:** RUNNING, an IPv4 address and a Linode ID. Send the coordinator the **label and Linode ID** only.

## 2. Connect and download the pinned script (iSH)
```
ssh root@IP
```
Type `yes` at the fingerprint question, then your key passphrase.
```
curl -fsSLO https://raw.githubusercontent.com/Sydneyanon/agentsmith-multihub/1434ddf34d4a0654afc09643a64d0f642f033186/deploy/bench-vm/benchvm.sh
```
```
sha256sum benchvm.sh
```
**You should see:** exactly `2c514d8c723f4042da4a2e9dcd267a584d3b25eed3212a7c717c82e58f30c6ca` (Amendment 2). **If not: stop**, `rm benchvm.sh`, tell the coordinator.

## 3. Set up, install the kit, lock, verify (VM, as root)
```
bash benchvm.sh setup author
```
```
bash benchvm.sh kit
```
```
bash benchvm.sh lock
```
```
bash benchvm.sh verify author
```
**You should see:** the last line `RESULT: PASS`. Screenshot the whole verify output. Check that the **V05** fingerprint starts with the
8 characters you noted. `kit` takes several minutes (it downloads and builds); let it finish. No reboot is needed at any point.
**If anything says ERROR or FAIL: stop and screenshot.** Do not edit any file to make it pass (rule O11 decides what happens next).

## 4. Log in to Claude once (VM)
```
su - author
```
```
bench
```
```
bench-claude
```
Choose the subscription login → long-press the link, Copy → open in Safari → Authorize → copy the code → back in iSH, paste with the
clipboard icon → return. **Paste the code only into iSH, never into a chat.** Trust the folder: Yes.
Then type `/mcp`: every listed server must show disabled `○` (if one is enabled: select it, return, choose Disable). Then `/exit`.

## 5. Verify again, then the manual checks
In a second SSH window as root (or `exit` twice to get back to root):
```
bash benchvm.sh verify author
```
**You should see:** `RESULT: PASS` again (now logged in). Screenshot.
Then the coordinator walks you through M1–M5 and the hidden-marker probe (V-I0) — about 15 minutes. Nothing is authored before all pass.

## If something goes wrong
| what you see | what to do |
|---|---|
| `sha256sum` differs | stop; `rm benchvm.sh`; tell the coordinator |
| SSH: Connection refused / timeout right after creation | wait 1 minute (still booting), try again |
| `Broken pipe` | reconnect: `ssh root@IP`, `su - author`, `bench` |
| any ERROR / FAIL / RESULT: FAIL | stop, screenshot, tell the coordinator; do not retry by hand |
| stuck in a text editor (`~` lines) | Esc (`^` then `[`), type `:q!`, return |
| typed into the phone instead of the VM (`-ash: … not found`) | harmless; reconnect |

## When the coordinator says the VM is finished
Linodes → `bench-author-1` → ⋯ → **Delete** → type the label. Screenshot the empty list and the deletion event. In iSH:
`ssh-keygen -R IP`.
