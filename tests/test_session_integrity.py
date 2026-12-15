"""A game move belongs to one opening and one screen revision."""

import random

import pytest

from custom_components.virtual_pet import model
from tests.test_dig import SETTINGS, Pile, at, hatched


def receipt(info):
    return info["session"], info["revision"]


@pytest.mark.parametrize("second", ["bob", None])
def test_stale_dig_cannot_move_or_park_someone_elses_basket(second):
    pet = hatched(at(9))
    rng = Pile("berry", "berry", "berry")
    ann, _ = model.start_game(pet, "dig", at(9), rng, player="ann")
    for _ in range(2):
        ann, _ = model.play_game(
            pet, "dig", at(9), rng, kind="dig", player="ann", expected=receipt(ann)
        )
    other, _ = model.start_game(pet, "dig", at(9), rng, player=second)
    other, _ = model.play_game(
        pet, "dig", at(9), rng, kind="dig", player=second, expected=receipt(other)
    )
    before = pet.to_dict()
    for stale in (receipt(ann), receipt(other)):
        assert model.end_game(pet, "dig", at(9), "ann", expected=stale) is None
        info, events = model.play_game(
            pet, "dig", at(9), rng, kind="dig", player="ann", expected=stale
        )
        assert info["result"] == "conflict" and not info["yours"] and not events
        assert pet.to_dict() == before
    assert pet.parked["ann"].basket == 2 and pet.game.basket == 1


def test_one_revision_one_guess_even_after_reload():
    pet = hatched(at(9))
    rng = random.Random(5)
    start, _ = model.start_game(pet, "higher_lower", at(9), rng)
    current, _ = model.play_game(
        pet, "higher", at(9), rng, kind="higher_lower", expected=receipt(start)
    )
    pet = model.PetState.from_dict(pet.to_dict())
    pet.call = model.Call("fake", at(9), at(9, 20))
    before = pet.to_dict(), rng.getstate()
    for kind, guess in [("higher_lower", "lower"), ("left_right", "left")]:
        info, events = model.play_game(
            pet, guess, at(9), rng, kind=kind, expected=receipt(start)
        )
        assert info["result"] == "conflict" and not events
        assert (pet.to_dict(), rng.getstate()) == before
    assert model.end_game(pet, "higher_lower", at(9), expected=receipt(start)) is None
    assert (
        model.end_game(pet, "higher_lower", at(9), expected=receipt(current)) == "ended"
    )


def test_reopening_a_parked_dig_invalidates_the_old_close():
    pet = hatched(at(9))
    rng = Pile("berry")
    model.start_game(pet, "dig", at(9), rng)
    info, _ = model.play_game(pet, "dig", at(9), rng, kind="dig")
    assert model.end_game(pet, "dig", at(9), expected=receipt(info)) == "parked"
    model.start_game(pet, "dig", at(9), rng)
    assert model.end_game(pet, "dig", at(9), expected=receipt(info)) is None
    assert pet.game.basket == 1


def test_switch_requires_enough_energy_after_the_drop():
    pet = hatched(at(9), energy=16)
    rng = random.Random(4)
    model.play_game(pet, "left", at(9), rng)
    before = pet.to_dict()
    info, _ = model.start_game(pet, "higher_lower", at(9), rng)
    assert info["result"] == "too_tired"
    assert pet.to_dict() == before
    assert model.start_game(pet, "left_right", at(9), rng)[0]["round"] == 1


@pytest.mark.parametrize("bad", [[], {}])
def test_optional_damage_does_not_erase_adulthood(bad):
    pet = hatched(at(9), age_hours=600)
    pet.species = "bird"
    pet.generation = 3
    pet.bonds = {"ann": {"points": 55}}
    pet.parked["bob"] = model.Game(at(9), at(9), kind="dig", player="bob", basket=2)
    data = pet.to_dict()
    data["call"] = {"reason": bad}
    data["game"] = data["parked"]["ann"] = {"kind": bad}
    loaded = model.PetState.from_dict(model.PetState.from_dict(data).to_dict())
    assert loaded.call is loaded.game is None
    assert loaded.parked == pet.parked and loaded.bonds == pet.bonds
    assert (loaded.age_hours, loaded.generation, loaded.species) == (600, 3, "bird")


@pytest.mark.parametrize("game", ["hop", "crate"])
@pytest.mark.parametrize("outcome", ["basket", "collection", "duplicate"])
def test_daily_find_reports_where_it_went(game, outcome):
    pet = hatched(at(9))
    day, world = "2026-12-12", "pond"
    known = {world: {"stone", "leaf"}}
    if outcome != "basket":
        for _ in range(model.R.BASKET_SIZE):
            model.add_find(
                pet,
                at(9),
                day,
                world,
                "leaf" if outcome == "collection" else "stone",
                known,
            )
    args = (None, world, [{"id": "stone", "weight": 1}], {}, known, random.Random(1))
    if game == "hop":
        pet.hop_day = {"day": day, "done": False, "tidy": False}
        info, events = model.settle_hop(pet, at(9), True, *args)
        assert pet.hop_day["tidy"]
    else:
        info, events = model.settle_crate_push(pet, at(9), day, "normal", True, *args)
        assert pet.crate_day["neat"]
    assert info["disposition"] == outcome
    assert [s["id"] for s in pet.dream_seeds if s["kind"] == "find"] == ["stone"]
    assert info["found"] == (outcome != "duplicate")
    assert any(e["type"] == "found" for e in events) == (outcome == "basket")
    assert pet.collection[world]["finds"]["stone"] == day


@pytest.mark.parametrize("exit_kind", ["quit", "idle", "switch"])
def test_unfinished_attempts_are_not_completions(exit_kind):
    pet = hatched(at(9))
    rng = random.Random(7)
    model.start_game(pet, "higher_lower", at(9), rng, player="ann")
    info, _ = model.play_game(
        pet, "lower", at(9), rng, kind="higher_lower", player="ann"
    )
    if exit_kind == "quit":
        model.end_game(pet, "higher_lower", at(9), "ann")
        opened, _ = model.start_game(pet, "higher_lower", at(9), rng, player="ann")
        assert opened["number"] == info["number"]
        assert pet.energy == 90
    elif exit_kind == "idle":
        model.advance(pet, at(9, 5), SETTINGS, rng)
    else:
        model.start_game(pet, "left_right", at(9), rng, player="ann")
    loaded = model.PetState.from_dict(pet.to_dict())
    assert model.games_played(loaded) == 0
    assert loaded.bonds["ann"]["exits"]["higher_lower"] == 1
    assert loaded.bonds["ann"]["points"] == 0
    counts = loaded.games["higher_lower"]
    assert counts["played"] == counts["dropped"] == 1
    assert counts.get("quit", 0) == int(exit_kind == "quit")


def test_board_favourite_and_clamped_pay():
    pet = hatched(at(9), happiness=96, energy=16)
    rng = random.Random(3)
    info, _ = model.settle_crate_push(
        pet, at(9), "2026-10-01", "hard", False, None, "pond", [], {}, {}, rng
    )
    assert info["reward"] == {"happiness": 4, "energy": -10}
    for day in range(1, 28):
        for _ in range(4):
            model.add_bond(pet, "ann", "game", f"2026-10-{day:02}", rng, "crate-push")
    assert pet.bonds["ann"]["favourite"] == "crate-push"
