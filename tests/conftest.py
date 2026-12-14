"""Shared fixtures."""

import os
from pathlib import Path
import random
import shutil
import subprocess
from types import SimpleNamespace

import pytest

from custom_components.virtual_pet import coordinator


@pytest.fixture(scope="session", autouse=True)
def built_card():
    """Join src/card/ into the card HA serves (scripts/build-card.js; gitignored)."""
    node = shutil.which("node")
    if node is None:
        pytest.exit("node required to build the card (scripts/build-card.js)", 1)
    root = Path(__file__).resolve().parent.parent
    subprocess.run([node, str(root / "scripts" / "build-card.js")], check=True)


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(enable_custom_integrations):
    """Let HA load custom_components/virtual_pet."""
    yield


@pytest.fixture(autouse=True)
def seeded_rng(monkeypatch):
    """Seed the pet's dice so random fakes and sickness rolls repeat run to run.

    PET_SEED picks another seed, to check that no test leans on a lucky roll.
    """
    seed = int(os.environ.get("PET_SEED", "0"))
    monkeypatch.setattr(
        coordinator, "random", SimpleNamespace(Random=lambda: random.Random(seed))
    )


@pytest.fixture(autouse=True)
def plain_rhythm(request, monkeypatch):
    """Every pet at the plain rates and wake time, with its kind's plain voice and
    words, so a test's numbers don't hang on its entry id, birth or the date
    (model.day_rhythm, model.character_for). Tests marked own_rhythm keep the
    real ones."""
    if request.node.get_closest_marker("own_rhythm") is None:
        plain = coordinator.model.Rhythm()
        monkeypatch.setattr(coordinator.model, "day_rhythm", lambda pet_id, day: plain)
        itself = coordinator.model.Character()
        monkeypatch.setattr(coordinator.model, "character_for", lambda *_: itself)
