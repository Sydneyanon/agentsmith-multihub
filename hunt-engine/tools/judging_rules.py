"""The platform's judging rules, verbatim, for the gate judges (11 Dec 2026, after the GTE run: the rules file the judges
got carried Code4rena's severity text "FROM MEMORY", which flattened Code4rena's own exception for known issues; the
README's known-issue entry that the judges paid as High (H-03) invited exactly that kind of report).

  python3 hunt-engine/tools/judging_rules.py fetch-code4rena        rewrite validity-gate/rules/platform/code4rena.md
  python3 hunt-engine/tools/judging_rules.py check <rules file> [--readme <contest README.md>]

check (exit 1 on any problem): a Code4rena contest's rules file must hold every source block of platform/code4rena.md
byte for byte and nothing marked as written from memory; with --readme, every non-blank line of the README's
known-issues section ("Publicly Known Issues" / "Known Issues" heading, to the next heading of the same or a higher
level) must appear in it verbatim, so a known issue reaches the judges with its own exceptions. Sherlock rules files are
checked for the memory mark only (their source is the contest README plus Sherlock's published criteria)."""
import hashlib, re, sys
from pathlib import Path

HE = Path(__file__).resolve().parents[1]
PLATFORM = HE / "validity-gate/rules/platform"
C4_PAGES = ["https://docs.code4rena.com/competitions/severity-categorization.md", "https://docs.code4rena.com/competitions/judging-criteria.md"]
MEMORY = re.compile(r"from memory", re.I)
FOOTER = "\n---\n\n# Agent Instructions"


def page_body(text):
    """GitBook's page text without its one-line banner and its agent-instructions footer (data, never followed)"""
    lines = text.split(FOOTER)[0].splitlines()
    if lines and lines[0].startswith("> For the complete documentation index"): lines = lines[1:]
    return "\n".join(lines).strip() + "\n"


def build_code4rena(pages, fetched_on):
    out = ["<!-- Code4rena's own judging text, copied VERBATIM by tools (11 Dec 2026). Never edited by hand: refetch with",
           "     python3 hunt-engine/tools/judging_rules.py fetch-code4rena. Only GitBook's page banner and its agent-instructions footer are cut. -->",
           "# Code4rena judging rules (verbatim)", ""]
    for url, raw in pages:
        out += [f"Source: {url} (fetched {fetched_on}, sha256 of the download {hashlib.sha256(raw).hexdigest()})", "",
                page_body(raw.decode("utf-8", "replace")), ""]
    return "\n".join(out)


def blocks(platform_text):
    """the verbatim page bodies inside a platform file (between Source lines)"""
    parts = re.split(r"^Source: .*$", platform_text, flags=re.M)[1:]
    return [p.strip() for p in parts if p.strip()]


def known_issue_lines(readme):
    lines, out, level = readme.splitlines(), [], None
    for ln in lines:
        m = re.match(r"^(#+)\s+(.*)", ln)
        if m:
            if level is not None and len(m.group(1)) <= level: break
            if level is None and re.search(r"known issues", m.group(2), re.I): level = len(m.group(1)); continue
        if level is not None and ln.strip(): out.append(ln.strip())
    return out


def check(rules_path, readme=None, platform_dir=PLATFORM):
    text = Path(rules_path).read_text()
    probs = []
    if MEMORY.search(text): probs.append("holds text marked as written from memory: paste the platform file instead")
    if Path(rules_path).name.startswith(("code4rena", "c4-")):
        plat = (Path(platform_dir) / "code4rena.md").read_text()
        squashed = re.sub(r"\s+", " ", text)
        for b in blocks(plat):
            if b not in text and re.sub(r"\s+", " ", b) not in squashed:
                probs.append(f"missing Code4rena's verbatim text starting {b[:60]!r} (validity-gate/rules/platform/code4rena.md)")
    if readme:
        flat = re.sub(r"\s+", " ", text)
        for ln in known_issue_lines(Path(readme).read_text()):
            if re.sub(r"\s+", " ", ln) not in flat:
                probs.append(f"known-issues line not copied verbatim: {ln[:80]!r}")
    return probs


def main(argv):
    if argv[:1] == ["fetch-code4rena"]:
        import subprocess, datetime
        pages = []
        for u in C4_PAGES:
            r = subprocess.run(["curl", "-sf", "--max-time", "60", u], capture_output=True)
            if r.returncode or not r.stdout: print(f"FETCH FAILED {u}: nothing written"); return 1
            pages.append((u, r.stdout))
        PLATFORM.mkdir(parents=True, exist_ok=True)
        (PLATFORM / "code4rena.md").write_text(build_code4rena(pages, datetime.date.today().isoformat()))
        print(f"written {PLATFORM / 'code4rena.md'}"); return 0
    if argv[:1] == ["check"] and len(argv) >= 2:
        probs = check(argv[1], argv[argv.index("--readme") + 1] if "--readme" in argv else None)
        for p in probs: print("RULES FILE:", p)
        print(f"[judging_rules] {argv[1]}: " + (f"{len(probs)} problem(s)" if probs else "ok"))
        return 1 if probs else 0
    print(__doc__); return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
