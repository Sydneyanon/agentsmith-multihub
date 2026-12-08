"""Emit pluggable AI task files into <run>/ai-tasks/. No LLM is called by the engine."""
from pathlib import Path
from .common import ENGINE_ROOT

STEPS = ["01-hunt", "01b-review", "02-harness", "03-triage", "04-dedupe", "05-poc", "06-should-submit"]

def emit(run, ptypes=None, checklist=None, steps=STEPS):
    (run.dir / "ai-tasks/out").mkdir(parents=True, exist_ok=True)
    (run.dir / "ai-tasks/harness").mkdir(parents=True, exist_ok=True)
    (run.dir / "ai-tasks/certora").mkdir(parents=True, exist_ok=True)
    (run.dir / "ai-tasks/review").mkdir(parents=True, exist_ok=True)
    ck = f"\n   Checklist: `{checklist}`" if checklist else ""
    for s in steps:
        t = (ENGINE_ROOT / "prompts" / f"{s}.md").read_text()
        t = t.replace("{run}", str(run.dir)).replace("{engine}", str(ENGINE_ROOT)).replace("{ptypes}", ", ".join(ptypes or [])).replace("{checklist}", ck)
        t = t.replace("{{", "{").replace("}}", "}")
        (run.dir / "ai-tasks" / f"{s}.md").write_text(t)
    (run.dir / "ai-tasks/README.md").write_text(
        "# AI task files\n\nAny agent (Claude, Grok, ...) can fill these. The engine never calls an LLM.\n"
        "Order: 01-hunt -> 01b-review (2-3 independent reviewers, each claim backed by a forge test in ai-tasks/review/<letter>/) -> 02-harness (binds every claim as `/// claim <id>`) -> `hunt resume <run> --from-stage 2` -> 03-triage -> 04-dedupe -> 05-poc -> 06-should-submit.\n"
        "Certora: put `<name>.conf` + `<name>.spec` (CVL money rules, top 3-5) in `ai-tasks/certora/` and resume from stage 3.\n")
