"""The shell and CI tooling: the release's Validate check, scripts/pick-sections and gate --auto."""

import json
import os
from pathlib import Path
import shutil
import subprocess

import pytest
import yaml

ROOT = Path(__file__).resolve().parent.parent


def run(cwd: Path, *cmd: str, **env: str) -> subprocess.CompletedProcess[str]:
    """Run a command without this checkout's git settings leaking in."""
    clean = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    return subprocess.run(
        cmd, cwd=cwd, env=clean | env, capture_output=True, text=True, check=False
    )


def commit(repo: Path) -> None:
    """Commit everything in a scratch repo."""
    for cmd in (
        ("git", "add", "-A"),
        ("git", "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "t"),
    ):
        done = run(repo, *cmd)
        assert done.returncode == 0, done.stderr


def script(path: Path, text: str) -> None:
    """Write an executable stub."""
    path.write_text(text)
    path.chmod(0o755)


# --- release.yml: publish only a commit Validate has passed on


@pytest.fixture
def release_check(tmp_path):
    """Run the release job's Validate step against a stubbed gh; answer(sha) is the API's."""
    if shutil.which("jq") is None:
        pytest.skip("jq not installed")
    workflow = yaml.safe_load((ROOT / ".github/workflows/release.yml").read_text())
    steps = workflow["jobs"]["release"]["steps"]
    names = [step.get("name") for step in steps]
    assert "Validate passed on this commit" in names
    assert names.index("Validate passed on this commit") < names.index("Publish")
    step = steps[names.index("Validate passed on this commit")]

    repo = tmp_path / "repo"
    repo.mkdir()
    run(repo, "git", "init", "-q")
    (repo / "a").write_text("a")
    commit(repo)
    sha = run(repo, "git", "rev-parse", "HEAD").stdout.strip()
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()

    def check(runs: list[dict[str, str]] | None, raw: str | None = None):
        body = tmp_path / "body.json"
        body.write_text(raw if raw is not None else json.dumps({"workflow_runs": runs}))
        # gh api URL --jq FILTER: refuse any URL but this commit's successful runs.
        script(
            bin_dir / "gh",
            f"""#!/bin/bash
[ "$1" = api ] && [ "$3" = --jq ] || exit 9
case "$2" in
  "repos/o/r/actions/workflows/validate.yml/runs?head_sha={sha}&status=success&"*) ;;
  *) echo "wrong url $2" >&2; exit 9 ;;
esac
{"echo boom >&2; exit 1" if runs is None and raw is None else f'jq -r "$4" {body}'}
""",
        )
        return run(
            repo,
            "bash",
            "-e",
            "-c",
            step["run"],
            PATH=f"{bin_dir}:{os.environ['PATH']}",
            REPO="o/r",
        )

    return check


@pytest.mark.parametrize("event", ["workflow_dispatch", "push"])
def test_release_goes_on_after_a_green_validate(release_check, event):
    """A dispatched run on a branch, or main's own, is enough."""
    done = release_check([{"event": event}, {"event": "pull_request"}])
    assert done.returncode == 0, done.stdout + done.stderr


@pytest.mark.parametrize("runs", [[], [{"event": "pull_request"}]])
def test_release_stops_without_a_green_validate(release_check, runs):
    """No run, or only a pull request's (it ran the merge ref)."""
    done = release_check(runs)
    assert done.returncode == 1
    assert "::error::Validate has not passed on" in done.stdout


@pytest.mark.parametrize("raw", [None, "", "not json", '{"message": "Forbidden"}'])
def test_release_stops_when_the_runs_cannot_be_read(release_check, raw):
    """A failed call, or an answer that isn't a list of runs, is not a pass."""
    done = release_check(None, raw)
    assert done.returncode == 1
    assert "::error::Couldn't read the Validate runs" in done.stdout


# --- scripts/pick-sections and gate --auto


@pytest.fixture
def card_repo(tmp_path):
    """A small repo with the real scripts, one commit on origin/main."""
    repo = tmp_path / "repo"
    for d in ("scripts", "src/card", "docs", "tests"):
        (repo / d).mkdir(parents=True)
    for name in ("gate", "pick-sections"):
        shutil.copy2(ROOT / "scripts" / name, repo / "scripts" / name)
    script(repo / "scripts/test", "#!/bin/bash\necho '1 passed'\n")
    (repo / "scripts/card-check.js").write_text(
        'if (want("feeding")) {\n  _feed();\n}\nif (want("shell")) {\n  _shell();\n}\n'
    )
    (repo / "src/card/manifest.txt").write_text("style.js\ncard.js\n")
    (repo / "src/card/style.js").write_text("const S = `\n.wakepill { top: 0 }\n`;\n")
    (repo / "src/card/card.js").write_text(
        "class C {\n  _feed() {\n    return 1;\n  }\n}\n"
    )
    (repo / "docs/a.md").write_text("a\n")
    (repo / "tests/test_a.py").write_text("a = 1\n")
    run(repo, "git", "init", "-q")
    commit(repo)
    run(repo, "git", "update-ref", "refs/remotes/origin/main", "HEAD")
    return repo


def edit(repo: Path, path: str, old: str, new: str) -> None:
    """Change a file in the scratch repo and commit it."""
    file = repo / path
    text = file.read_text()
    assert old in text
    file.write_text(text.replace(old, new))
    commit(repo)


def pick(repo: Path) -> str:
    """What pick-sections prints."""
    done = run(repo, "scripts/pick-sections")
    assert done.returncode == 0, done.stderr
    return done.stdout.strip()


def test_a_card_part_no_section_matches_picks_all(card_repo):
    """CSS has no method to look up, so card-check can't be narrowed."""
    edit(card_repo, "src/card/style.js", "top: 0", "top: 1px")
    assert pick(card_repo) == "all"


def test_an_unmatched_part_is_not_hidden_by_a_matched_one(card_repo):
    """Each changed part has to match by itself."""
    edit(card_repo, "src/card/card.js", "return 1", "return 2")
    assert pick(card_repo) == "feeding"
    edit(card_repo, "src/card/style.js", "top: 0", "top: 1px")
    assert pick(card_repo) == "all"


def test_docs_and_tests_pick_nothing(card_repo):
    """They can't change the card."""
    edit(card_repo, "docs/a.md", "a", "b")
    edit(card_repo, "tests/test_a.py", "1", "2")
    assert pick(card_repo) == ""


def test_gate_auto_fails_when_pick_sections_does(card_repo):
    """No origin/main to diff against is a failure, not an empty pick."""
    run(card_repo, "git", "update-ref", "-d", "refs/remotes/origin/main")
    done = run(card_repo, "scripts/gate", "--auto")
    assert done.returncode == 1, done.stdout
    assert "gate: FAIL scripts/pick-sections" in done.stdout


def test_gate_auto_passes_a_docs_change(card_repo):
    """The empty pick still means there is nothing to look at."""
    edit(card_repo, "docs/a.md", "a", "b")
    done = run(card_repo, "scripts/gate", "--auto")
    assert done.returncode == 0, done.stdout + done.stderr
    assert "nothing for card-check" in done.stdout
