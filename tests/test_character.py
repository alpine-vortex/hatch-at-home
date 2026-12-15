"""Each pet's own character: voice, pace, quirk and speech style, for life.

Two pets of one kind sounded, moved and talked the same. model.character_for
draws each pet's own from its id and birth; the card and the notifications read it
from the life_stage sensor's `character` attribute.
"""

from __future__ import annotations

from collections import Counter

import pytest

from custom_components.virtual_pet import model, rates as R

pytestmark = pytest.mark.own_rhythm


def test_a_character_is_the_pets_own_for_life():
    me = model.character_for("pet_a", 1000.0)
    assert model.character_for("pet_a", 1000.0) == me  # stable across restarts
    assert model.character_for("pet_b", 1000.0) != me  # another pet
    assert model.character_for("pet_a", 2000.0) != me  # its next generation
    assert abs(me.voice_semitones) <= R.VOICE_SEMITONES
    assert abs(me.talk_pace - 1) <= R.TALK_PACE_SPREAD
    assert abs(me.idle_pace - 1) <= R.IDLE_PACE_SPREAD
    assert 0 <= me.notice_seconds <= R.NOTICE_MAX_SECONDS
    assert R.SHRUG_CHANCE[0] <= me.shrug <= R.SHRUG_CHANCE[1]
    assert all(-1 <= lean <= 1 for lean in me.lean)
    assert me.lean == (me.hunger_lean, me.happiness_lean)
    assert me.quirk in model.QUIRKS
    assert me.style in model.SPEECH_STYLES
    assert -1 <= me.spot <= 1
    assert me.pastime in model.PASTIMES and me.greeting in model.GREETINGS


def test_characters_spread_over_every_choice():
    many = [model.character_for(f"pet_{i}", 1000.0 + i) for i in range(2000)]
    for field, choices in (
        ("quirk", model.QUIRKS),
        ("style", model.SPEECH_STYLES),
        ("pastime", model.PASTIMES),
        ("greeting", model.GREETINGS),
    ):
        counts = Counter(getattr(c, field) for c in many)
        assert set(counts) == set(choices)
        assert min(counts.values()) > len(many) / len(choices) * 0.8
    voices = [c.voice_semitones for c in many]
    assert (
        min(voices) < -0.9 * R.VOICE_SEMITONES and max(voices) > 0.9 * R.VOICE_SEMITONES
    )


def test_the_plain_character_is_its_kinds():
    plain = model.Character()
    assert (plain.voice_semitones, plain.talk_pace, plain.idle_pace) == (0.0, 1.0, 1.0)
    assert (plain.notice_seconds, plain.quirk, plain.style) == (0.0, None, "plain")
    assert plain.shrug == 0.0  # it remarks on every moment, as before
    assert plain.lean == (0.0, 0.0)  # its pace drawn evenly, as before
    # Nothing to be caught at: the card opens on it in its usual place, as before.
    assert (plain.spot, plain.pastime, plain.greeting) == (0.0, None, None)


def test_earlier_fields_stay_as_drawn_when_new_ones_are_added():
    # New fields are drawn last, so a pet's earlier ones (its voice, its leans)
    # are what its seeded draws gave before they were added.
    import random

    me = model.character_for("pet_a", 1000.0)
    rng = random.Random("character-pet_a-1000.0")
    voice = round(rng.uniform(-R.VOICE_SEMITONES, R.VOICE_SEMITONES), 2)
    talk = round(rng.uniform(1 - R.TALK_PACE_SPREAD, 1 + R.TALK_PACE_SPREAD), 3)
    assert (me.voice_semitones, me.talk_pace) == (voice, talk)
    for _ in range(2):
        rng.uniform(0, 1)  # idle pace and notice, then the two choices
    rng.choice(model.QUIRKS)
    rng.choice(model.SPEECH_STYLES)
    rng.uniform(*R.SHRUG_CHANCE)
    hunger = round(rng.uniform(-1.0, 1.0), 2)
    assert me.hunger_lean == hunger


def test_its_keepsake_is_one_of_its_first_finds_and_settles():
    state = model.PetState(name="Pip", born=0.0, last_updated=0.0)
    shared = {"button", "cookie", "lostsock", "brasskey"}
    assert model.keepsake(state, "hearth", "pet_a", shared) is None  # nothing found yet
    state.collection = {"hearth": {"finds": {"button": "2026-12-01"}}}
    assert model.keepsake(state, "hearth", "pet_a", shared) == "button"
    assert (
        model.keepsake(state, "woodland", "pet_a", shared) is None
    )  # another world's page
    finds = state.collection["hearth"]["finds"]
    finds.update({"cookie": "2026-12-02", "lostsock": "2026-12-03"})
    first = model.keepsake(state, "hearth", "pet_a", shared)
    assert first in ("button", "cookie", "lostsock")
    finds.update({"brasskey": "2026-12-09", "knittedheart": "2026-12-10"})
    assert (
        model.keepsake(state, "hearth", "pet_a", shared) == first
    )  # settled: later finds
    picks = {model.keepsake(state, "hearth", f"pet_{i}", shared) for i in range(30)}
    assert picks == {"button", "cookie", "lostsock"}  # two pets may treasure others
    state.collection = {"hearth": "broken"}
    assert model.keepsake(state, "hearth", "pet_a", shared) is None


async def test_the_card_reads_it_from_the_life_stage_sensor(hass) -> None:
    from homeassistant.const import CONF_NAME
    from pytest_homeassistant_custom_component.common import MockConfigEntry

    from custom_components.virtual_pet.const import DOMAIN
    from custom_components.virtual_pet.diagnostics import (
        async_get_config_entry_diagnostics,
    )
    from custom_components.virtual_pet.sensor import LifeStageSensor

    await hass.config.async_set_time_zone("UTC")
    entry = MockConfigEntry(
        domain=DOMAIN,
        title="Pip",
        data={CONF_NAME: "Pip", "new_pet": True},
        entry_id="pet_pip",
    )
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    born = entry.runtime_data.state.born
    mine = model.character_for("pet_pip", born)._asdict()
    assert hass.states.get("sensor.pip_life_stage").attributes["character"] == mine
    assert "character" in LifeStageSensor._unrecorded_attributes
    assert "keepsake" in LifeStageSensor._unrecorded_attributes
    stage = hass.states.get("sensor.pip_life_stage").attributes
    assert "keepsake" in stage and stage["keepsake"] is None  # nothing found yet
    # Simulate a saved collection with a gift-only item and an unknown id.
    pet = entry.runtime_data
    gift = next(f["id"] for f in pet.finds if f.get("gift_only"))
    public = next(f["id"] for f in pet.finds if not f.get("gift_only"))
    finds = {gift: "2026-12-01", "unknown": "2026-12-02"}
    pet.state.collection = {pet.world: {"finds": finds}}
    pet.async_update_listeners()
    assert hass.states.get("sensor.pip_life_stage").attributes["keepsake"] is None
    finds[public] = "2026-12-03"
    pet.async_update_listeners()
    assert hass.states.get("sensor.pip_life_stage").attributes["keepsake"] == public
    diag = await async_get_config_entry_diagnostics(hass, entry)
    assert diag["now"]["character"] == mine
