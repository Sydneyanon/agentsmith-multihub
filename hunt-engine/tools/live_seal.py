"""The LIVE seal: a fingerprint in public, everything else private (AUTOPILOT.md live step L3; built 10 Dec 2026).
Called through seal_predictions.py:

  python3 hunt-engine/tools/seal_predictions.py live <live run dir> [--commit]
  python3 hunt-engine/tools/seal_predictions.py verify-live <public record> <SEAL-PRIVATE.json> <contents dir>

Why: in practice mode the seal copies the run's claims, lists and tests into holdout-runs/ and the push is the public
timestamp. In live mode those files are unfixed bugs in a live system and the repository is public, so the only thing
that may reach it is a fingerprint that proves WHEN the contents existed without saying anything about them.

What 'live' does (refused, exit 2, nothing written, unless MODE.json says live with TSK's dated word AND the run's own
RUN-MODE.json, written by `live_guard.py start`, says live, with an opaque run id `live-YYYYMMDD-xxxxxxxx`):
  1. copies the sealed contents into the git-ignored private area
     hunt-engine/bounties/packages/_seals/<run id>/contents/ : every regular file of the run folder except build
     output and the cloned code (EXCLUDE_DIRS; symlinks are not followed), plus each claim's own test file when it
     lives outside the run folder or inside an excluded folder (as `_claim_tests/<file name>`);
  2. draws a fresh random 32-byte secret for this run only;
  3. fingerprint = HMAC-SHA256(secret, canonical bytes) where the canonical bytes are, in UTF-8:
         live-seal-canon/1\\n
         run_id <run id>\\n
         sealed_at_utc <YYYY-MM-DDTHH:MM:SSZ>\\n
         files <n>\\n
     then one line per file, sorted by the relative path's UTF-8 bytes:
         <sha256 hex of the file's bytes> <size in bytes> <relative POSIX path>\\n
     (a path holding a newline, a carriage return or a tab is refused);
  4. writes the private seal file bounties/packages/_seals/<run id>/SEAL-PRIVATE.json (secret, manifest, fingerprint);
     hub_submissions.py sends it with each package as a text block inside the proof text;
  5. writes the ONE public file hunt-engine/live-seals/<run id>.json with exactly five keys: schema, run_id,
     sealed_at_utc, canon, fingerprint_hmac_sha256. No programme, platform, target, file name, claim id, title or count.
  With --commit it then runs live_guard.py's check, stages only that public file and commits it with the message
  `Live seal <run id>: fingerprint record only`. Pushing is the worker's, after `live_guard.py check --push`.

'verify-live' recomputes the fingerprint from the contents folder (every regular file in it) with the secret from the
private seal file, and exits 0 only if it equals the public record's fingerprint (and the two files name the same run
and time). Any changed, added or removed file, or another secret, gives exit 1. The secret is never printed."""
import hashlib, hmac, json, os, re, secrets, shutil, subprocess, sys
from pathlib import Path
sys.path.insert(0, os.path.dirname(__file__))
import apcommon as C

CANON = "live-seal-canon/1"
PUBLIC_SCHEMA = "live-seal-public/1"
PRIVATE_SCHEMA = "live-seal-private/1"
LIVE_ID_RE = re.compile(r"^live-\d{8}-[0-9a-f]{8}$")
TIME_RE = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$")
HEX64_RE = re.compile(r"^[0-9a-f]{64}$")
PUBLIC_KEYS = ("schema", "run_id", "sealed_at_utc", "canon", "fingerprint_hmac_sha256")
EXCLUDE_DIRS = {"workspace", "out", "cache", "node_modules", "target", "lib", ".git", "packages", "build", "artifacts",
                "broadcast", "__pycache__", "tools-bin", "vendor"}
BAD_PATH = re.compile(r"[\n\r\t]")


def public_dir(he=None): return Path(he or C.HE) / "live-seals"
def seals_dir(he=None): return Path(he or C.HE) / "bounties/packages/_seals"


def commit_message(run_id):
    return f"Live seal {run_id}: fingerprint record only"


# ---------- canonical form and fingerprint ----------
def walk(root):
    """every regular file under root (symlinks not followed) as sorted relative POSIX paths"""
    root = Path(root); out = []
    for dp, dns, fns in os.walk(root, followlinks=False):
        dns[:] = sorted(d for d in dns if not os.path.islink(os.path.join(dp, d)))
        for f in fns:
            p = Path(dp) / f
            if p.is_symlink() or not p.is_file(): continue
            rel = p.relative_to(root).as_posix()
            if BAD_PATH.search(rel): raise ValueError("a sealed path holds a newline, carriage return or tab")
            out.append(rel)
    return sorted(out, key=lambda s: s.encode("utf-8"))


def manifest(root):
    root = Path(root)
    return [{"path": rel, "size": (root / rel).stat().st_size, "sha256": hashlib.sha256((root / rel).read_bytes()).hexdigest()} for rel in walk(root)]


def canonical(run_id, sealed_at, files):
    files = sorted(files, key=lambda f: f["path"].encode("utf-8"))
    head = f"{CANON}\nrun_id {run_id}\nsealed_at_utc {sealed_at}\nfiles {len(files)}\n"
    return (head + "".join(f"{f['sha256']} {f['size']} {f['path']}\n" for f in files)).encode("utf-8")


def fingerprint(secret, run_id, sealed_at, files):
    return hmac.new(secret, canonical(run_id, sealed_at, files), hashlib.sha256).hexdigest()


def public_record(run_id, sealed_at, fp):
    return {"schema": PUBLIC_SCHEMA, "run_id": run_id, "sealed_at_utc": sealed_at, "canon": CANON, "fingerprint_hmac_sha256": fp}


def public_record_ok(rec):
    """True only for the exact five-key public shape with nothing else in it"""
    return (isinstance(rec, dict) and tuple(sorted(rec)) == tuple(sorted(PUBLIC_KEYS)) and rec["schema"] == PUBLIC_SCHEMA
            and rec["canon"] == CANON and isinstance(rec["run_id"], str) and bool(LIVE_ID_RE.match(rec["run_id"]))
            and isinstance(rec["sealed_at_utc"], str) and bool(TIME_RE.match(rec["sealed_at_utc"]))
            and isinstance(rec["fingerprint_hmac_sha256"], str) and bool(HEX64_RE.match(rec["fingerprint_hmac_sha256"])))


# ---------- modes ----------
def run_mode(run):
    """the run's own recorded mode file (live_guard.py start), or None if missing or unreadable"""
    try:
        d = json.loads((Path(run) / "RUN-MODE.json").read_text())
        return d if isinstance(d, dict) else None
    except (OSError, ValueError):
        return None


def live_refusal(run, he=None, today=None):
    """None if both MODE.json (with TSK's dated word) and the run's RUN-MODE.json say live; else the reason"""
    import mode_check as MC
    he = Path(he or C.HE)
    try:
        m = json.loads((he / "MODE.json").read_text())
    except (OSError, ValueError):
        return "MODE.json missing or unreadable"
    code, _ = MC.check(m, today or C.today())
    if code != 10: return "MODE.json does not say live with TSK's dated word"
    rm = run_mode(run)
    if rm is None: return "the run has no readable RUN-MODE.json (live_guard.py start writes it)"
    if rm.get("mode") != "live": return "MODE.json and the run's RUN-MODE.json disagree"
    if not LIVE_ID_RE.match(str(rm.get("run_id") or "")): return "the run's id is not an opaque live id"
    return None


# ---------- sealing ----------
def claim_tests(run):
    """claim test files that the run-folder walk would not pick up (outside the run, or under an excluded folder)"""
    run = Path(run); found = []
    for p in sorted((run / "hunt").glob("claims*.json")):
        try:
            d = json.loads(p.read_text())
        except (OSError, ValueError):
            continue
        for c in (d.get("claims", []) if isinstance(d, dict) else d) or []:
            if not isinstance(c, dict): continue
            for f in (c.get("proof_file"), c.get("test_file")):
                if not f or not isinstance(f, str): continue
                src = next((b / f for b in (run, run / "hunt", run.parent / "targets" / run.name) if (b / f).is_file()), None)
                if not src: continue
                try:
                    rel = src.resolve().relative_to(run.resolve())
                    if not (set(rel.parts[:-1]) & EXCLUDE_DIRS): continue   # already in the walk
                except ValueError:
                    pass
                if src.resolve() not in found: found.append(src.resolve())
    return found


def copy_contents(run, dest):
    run, dest = Path(run), Path(dest)
    for dp, dns, fns in os.walk(run, followlinks=False):
        dns[:] = sorted(d for d in dns if d not in EXCLUDE_DIRS and not os.path.islink(os.path.join(dp, d)))
        for f in fns:
            s = Path(dp) / f
            if s.is_symlink() or not s.is_file(): continue
            t = dest / s.relative_to(run); t.parent.mkdir(parents=True, exist_ok=True); shutil.copyfile(s, t)
    used = set()
    for s in claim_tests(run):
        name = s.name; i = 2
        while name in used: name = f"{s.stem}-{i}{s.suffix}"; i += 1
        used.add(name); t = dest / "_claim_tests" / name; t.parent.mkdir(parents=True, exist_ok=True); shutil.copyfile(s, t)


def seal(run, he=None, now=None, secret=None, today=None):
    """(exit code, one line). Writes the private seal and the public record; never prints the secret."""
    he = Path(he or C.HE); run = Path(run)
    why = live_refusal(run, he, today)
    if why: return 2, f"REFUSED: live seal: {why}; nothing written"
    run_id = run_mode(run)["run_id"]
    pub = public_dir(he) / f"{run_id}.json"; priv = seals_dir(he) / run_id
    if pub.exists() or priv.exists(): return 2, f"REFUSED: live run {run_id} is already sealed"
    sealed_at = now or C.now_utc()
    if not TIME_RE.match(sealed_at): return 2, "REFUSED: bad seal time"
    secret = secret or secrets.token_bytes(32)
    if len(secret) != 32: return 2, "REFUSED: the secret must be 32 bytes"
    contents = priv / "contents"
    try:
        copy_contents(run, contents)
        files = manifest(contents)
    except (OSError, ValueError) as e:
        shutil.rmtree(priv, ignore_errors=True)
        return 2, f"REFUSED: live seal could not copy the contents ({type(e).__name__}); nothing public written"
    fp = fingerprint(secret, run_id, sealed_at, files)
    C.write_json(priv / "SEAL-PRIVATE.json", {
        "schema": PRIVATE_SCHEMA, "_rule": "PRIVATE: never committed, pushed or printed. Travels to the hub inside each package's proof text.",
        "run_id": run_id, "sealed_at_utc": sealed_at, "canon": CANON, "fingerprint_hmac_sha256": fp, "secret_hex": secret.hex(),
        "contents_dir": "contents", "public_record": f"hunt-engine/live-seals/{run_id}.json", "files": files})
    C.write_json(pub, public_record(run_id, sealed_at, fp))
    return 0, f"live seal written: {pub.relative_to(he.parent) if pub.is_relative_to(he.parent) else pub} (fingerprint only; the private part is git-ignored)"


def commit(run_id, he=None, run=None):
    """guard, stage the public record only, commit it with the fixed message. (exit code, line)"""
    import live_guard as G
    he = Path(he or C.HE); root = he.parent
    code, line = G.check(run=run, he=he)
    if code: return code, line
    pub = public_dir(he) / f"{run_id}.json"
    r = subprocess.run(["git", "-C", str(root), "add", "--", str(pub)], capture_output=True, text=True)
    if r.returncode: return 2, "REFUSED: could not stage the public seal record"
    code, line = G.check(run=run, he=he)
    if code: return code, line
    r = subprocess.run(["git", "-C", str(root), "commit", "-q", "-m", commit_message(run_id), "--", str(pub)], capture_output=True, text=True)
    return (0, f"committed: {commit_message(run_id)}") if r.returncode == 0 else (2, "REFUSED: git commit failed")


# ---------- verifying ----------
def verify(public_path, private_path, contents):
    """(exit code, line): 0 only if the fingerprint recomputed from contents with the private secret matches"""
    try:
        pub = json.loads(Path(public_path).read_text()); prv = json.loads(Path(private_path).read_text())
        secret = bytes.fromhex(prv["secret_hex"])
    except (OSError, ValueError, KeyError, TypeError):
        return 1, "NOT VERIFIED: a seal file is missing or unreadable"
    if not public_record_ok(pub): return 1, "NOT VERIFIED: the public record is not in the public shape"
    if prv.get("run_id") != pub["run_id"] or prv.get("sealed_at_utc") != pub["sealed_at_utc"]:
        return 1, "NOT VERIFIED: the private seal names another run or time"
    if not Path(contents).is_dir(): return 1, "NOT VERIFIED: the contents folder cannot be read"
    try:
        files = manifest(contents)
    except (OSError, ValueError):
        return 1, "NOT VERIFIED: the contents folder cannot be read"
    fp = fingerprint(secret, pub["run_id"], pub["sealed_at_utc"], files)
    if hmac.compare_digest(fp, pub["fingerprint_hmac_sha256"]):
        return 0, f"VERIFIED: {pub['run_id']} sealed at {pub['sealed_at_utc']} ({len(files)} files)"
    return 1, "NOT VERIFIED: the fingerprint does not match (a file changed, was added or removed, or the secret is wrong)"


def main(argv):
    if argv and argv[0] == "live" and len(argv) >= 2:
        code, line = seal(argv[1]); print(line)
        if code == 0 and "--commit" in argv[2:]:
            code, line = commit(run_mode(argv[1])["run_id"], run=argv[1]); print(line)
        return code
    if argv and argv[0] == "verify-live" and len(argv) == 4:
        code, line = verify(argv[1], argv[2], argv[3]); print(line); return code
    print(__doc__); return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
