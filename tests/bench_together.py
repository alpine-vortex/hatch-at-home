"""Opt-in browser integration for the normal card bench. Run explicitly, see bench README."""

from __future__ import annotations

import asyncio
import json
import os
from pathlib import Path

from homeassistant.helpers import entity_registry as er
import pytest

from custom_components.virtual_pet import activity_support, rates, together

from .test_channel import command, pushed, subscribe
from .test_together import companion as companion, enabled as enabled, open_play_wish

BENCH = Path(__file__).resolve().parents[1] / "dev/bench/together"


@pytest.mark.parametrize(
    ("species", "lose_reply"),
    [(species, True) for species in sorted(together.ACTIVITIES)]
    + [("bird", False), ("squirrel", False)],
)
async def test_card_board_save(hass, enabled, hass_ws_client, species, lose_reply):
    """Check autosave and recovery after a lost reply through the normal card."""
    browser = os.environ["HATCH_TEST_BROWSER"]
    assert browser in ("firefox", "chromium")
    enabled.state.species = species
    enabled.world = together.WORLDS[species]
    if os.environ.get("HATCH_TEST_PET_LEAD") == "1":
        assert species in {"beaver", "firefly", "hamster", "treefrog"}
        enabled.state.unknown["together"] = together.Progress(
            6, ("B", "A", "B", "A", "B"), "a" * 32, "a" * 64
        ).store(activity_support.incarnation(enabled))
    open_play_wish(enabled)
    enabled.state.happiness = 70
    # Match the bench's actual life-stage entity name without rewriting its requests.
    entity_id = "sensor.bench_0_life_stage"
    er.async_get(hass).async_update_entity(
        "sensor.pip_life_stage", new_entity_id=entity_id
    )
    client = await hass_ws_client(hass)
    observer = await hass_ws_client(hass)
    gameplay = (await subscribe(observer, shared=True, entity_id=entity_id))["house"][
        "gameplay"
    ]
    initial = {"pet_ref": gameplay["pet_ref"], "together": gameplay["together"]}
    assert initial["pet_ref"] == activity_support.incarnation(enabled)

    process = await asyncio.create_subprocess_exec(
        "node",
        str(BENCH / "ha-check.js"),
        browser,
        species,
        "retry" if lose_reply else "autosave",
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
    )

    async def reply(data):
        process.stdin.write(json.dumps(data).encode() + b"\n")
        await process.stdin.drain()

    async def receive():
        line = await asyncio.wait_for(process.stdout.readline(), 10)
        assert line, "Browser closed before completing the round"
        return json.loads(line)

    try:
        await reply(initial)
        first = await receive()
        assert first.keys() == together.FIELDS
        saved = await command(client, "together", **first)
        assert saved["result"]["result"] == "ok"
        (event,) = await pushed(observer)
        view = event["house"]["gameplay"]["together"]
        assert view["revision"] == initial["together"]["revision"] + 1
        assert view["outcome"] == "B"
        assert enabled.state.wish["granted"]
        assert enabled.state.happiness == 70 + rates.WISH_HAPPINESS
        assert (
            sum(b["points"] for b in enabled.state.bonds.values())
            == rates.BOND_WISH_POINTS
        )
        if lose_reply:
            # Disconnect after HA has actually published.
            await client.close()
            await reply(None)
            retry = await receive()
            assert retry == first
            new = await hass_ws_client(hass)
            saved = await command(new, "together", **retry)
        assert saved["result"] == {"result": "ok", **view}
        await reply(saved["result"])
        assert await asyncio.wait_for(process.wait(), 8) == 0
        assert await pushed(observer) == []
        assert together.view(enabled) == view
        assert enabled.state.happiness == 70 + rates.WISH_HAPPINESS
        assert (
            sum(b["points"] for b in enabled.state.bonds.values())
            == rates.BOND_WISH_POINTS
        )
    finally:
        process.stdin.close()
        if process.returncode is None:
            process.terminate()
            await process.wait()
