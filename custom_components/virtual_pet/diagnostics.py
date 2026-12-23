"""Diagnostics download: the pet's state and what it senses, for tuning and bugs.

Entity IDs from the options and people's names are redacted, so the file can be
shared in an issue without giving the house away.
"""

from __future__ import annotations

from typing import Any

from homeassistant.components.diagnostics import REDACTED, async_redact_data
from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util

from . import model
from .const import (
    CONF_APPLIANCES,
    CONF_AQI,
    CONF_BEDTIME_LIGHTS,
    CONF_CHORES,
    CONF_COOLING,
    CONF_DASHBOARD,
    CONF_FIREPLACE,
    CONF_HEATING,
    CONF_INDOOR_TEMP,
    CONF_LUX,
    CONF_MOON_ALTITUDE,
    CONF_MOON_ILLUMINATION,
    CONF_MOON_PHASE,
    CONF_MOTION,
    CONF_MUSIC,
    CONF_RAIN,
    CONF_ROOM_LIGHTS,
    CONF_SOLAR,
    CONF_TV,
    CONF_WEATHER,
    CONF_ZONE,
    PRIVATE_READINGS,
)
from .coordinator import PetConfigEntry

# Which entities the owner mapped says a lot about their house.
REDACT_OPTIONS = {
    CONF_APPLIANCES,
    CONF_AQI,
    CONF_BEDTIME_LIGHTS,
    CONF_CHORES,
    CONF_COOLING,
    CONF_DASHBOARD,  # the house's dashboard paths
    CONF_FIREPLACE,
    CONF_HEATING,
    CONF_INDOOR_TEMP,
    CONF_LUX,
    CONF_MOON_ALTITUDE,
    CONF_MOON_ILLUMINATION,
    CONF_MOON_PHASE,
    CONF_MOTION,
    CONF_MUSIC,
    CONF_RAIN,
    CONF_ROOM_LIGHTS,
    CONF_SOLAR,
    CONF_TV,
    CONF_WEATHER,
    CONF_ZONE,
}
# People: who cared for the pet, who gets its notifications, and who's close.
# "player": whose Berry dig it is.
# "social": the social meter's days (top10 §6).
# The people store isn't in diagnostics. If a later dump adds it, these go (a person's
# follow-ups and asks, fresh-expand F1; their typed text and mood are never stored).
# Its own set: "likes" is a voice key in the pet's debug, so the shared ones can't hold it.
REDACT_PEOPLE = {
    "follow",
    "follow_asked",
    "follow_last",
    "follow_miss",
    "asked",
    "likes",
    "birthday",
    "zone",
    "alarms",
    "memory",  # memory plan M1a: never in the dump (R4)
}

REDACT_STATE = {
    "by",
    "who",  # deeds D4: the account behind a care-log row or a granted wish
    "notify_users",
    "bonds",
    "user",
    "for",
    "for_name",
    "player",
    "social",
}


def _saved(pet: model.PetState) -> dict[str, Any]:
    """The save, with every key this version doesn't know redacted: a later
    version's (after a downgrade) may be private, and nothing here says so."""
    saved = pet.to_dict()
    for key in getattr(pet, "unknown", {}):
        saved[key] = REDACTED
    # Parked digs are keyed by HA user id: kept apart, but not saying whose.
    slots = iter(range(1, len(pet.parked) + 1))
    saved["parked"] = {
        slot if slot == model.PARK_HOUSEHOLD else f"person {next(slots)}": game
        for slot, game in saved.get("parked", {}).items()
    }
    return saved


async def async_get_config_entry_diagnostics(
    hass: HomeAssistant, entry: PetConfigEntry
) -> dict[str, Any]:
    """Everything needed to see how the pet is living, minus the house."""
    coordinator = entry.runtime_data
    pet = coordinator.state
    assert pet is not None
    now = dt_util.utcnow().timestamp()
    settings = coordinator.settings
    mood, flags, reason = model.mood(pet, now, settings)
    return {
        "world": coordinator.world,
        "roster": list(coordinator.roster),
        "options": async_redact_data(dict(entry.options), REDACT_OPTIONS),
        # PRIVATE_READINGS: the titles a dream can be about.
        "pet": async_redact_data(_saved(pet), REDACT_STATE | PRIVATE_READINGS),
        # For tuning, without saying whose: each person's points, highest first.
        "bond_points": sorted((b["points"] for b in pet.bonds.values()), reverse=True),
        "now": {
            "stage": model.life_stage(pet),
            "mood": mood,
            "flags": flags,
            "says": reason,
            "requests": model.requests(pet, now, settings),
            "weight_band": model.weight_band(pet),
            "whine_rate_per_hour": round(model.whine_rate(pet), 4),
            "upbringing": model.upbringing(pet),
            "upbringing_score": round(model.upbringing_score(pet), 1),
            "personality": pet.personality,
            "trait_progress": model.trait_progress(pet),
            "rhythm_today": settings.rhythm(dt_util.now().date())._asdict(),
            "character": coordinator.character._asdict(),
        },
        "calculation": async_redact_data(
            dict(coordinator.debug), REDACT_OPTIONS | PRIVATE_READINGS
        ),
        # "user": whose bond grew.
        "moments": async_redact_data(
            list(coordinator.moments), PRIVATE_READINGS | {"user", "nickname"}
        ),
    }
