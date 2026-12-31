"""A virtual pet that lives in Home Assistant."""

from __future__ import annotations

import hashlib
import logging
from pathlib import Path
from typing import Any

from homeassistant.auth.permissions.const import POLICY_CONTROL, POLICY_READ
from homeassistant.components import persistent_notification, websocket_api
from homeassistant.components.frontend import add_extra_js_url
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import (
    SIGNAL_CONFIG_ENTRY_CHANGED,
    ConfigEntry,
    ConfigEntryChange,
)
from homeassistant.const import ATTR_ENTITY_ID, Platform
from homeassistant.core import (
    Event,
    HomeAssistant,
    ServiceCall,
    ServiceResponse,
    SupportsResponse,
    callback,
)
from homeassistant.exceptions import (
    ServiceValidationError,
    Unauthorized,
    UnknownUser,
)
from homeassistant.helpers import (
    config_validation as cv,
    entity_registry as er,
    issue_registry as ir,
)
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.service import async_register_admin_service
from homeassistant.helpers.typing import ConfigType
from homeassistant.util import dt as dt_util
import voluptuous as vol

from . import (
    activity_support,
    app_api,
    app_games,
    channel,
    crate_push,
    family_bedtime,
    habitat,
    household_hop,
    model,
    notify,
    outing,
    pond_channel,
    rates as R,
    shells,
    tasting,
    together_ws,
    turns,
)
from .const import (
    ATTR_ACTION,
    ATTR_CATEGORY,
    ATTR_CONFIG_ENTRY_ID,
    ATTR_ENABLED,
    ATTR_END,
    ATTR_FINISH,
    ATTR_FROM_STATE,
    ATTR_GAME,
    ATTR_GUESS,
    ATTR_HEADLINE,
    ATTR_HELD,
    ATTR_HOURS,
    ATTR_MATCH,
    ATTR_REACTION,
    ATTR_SOURCE,
    ATTR_TEXT,
    ATTR_TO_STATE,
    ATTR_TOPIC,
    CARD_FILENAME,
    CONF_AQI,
    CONF_INDOOR_TEMP,
    CONF_NEXT_WORLD,
    CONF_RAIN,
    CONF_SOLAR,
    CONF_WEATHER,
    DOMAIN,
    FRONTEND_URL,
    HOUSE_CATEGORIES,
    SERVICE_FAST_FORWARD,
    SERVICE_HOP,
    SERVICE_MY_DAY,
    SERVICE_NOTIFY_ME,
    SERVICE_PERSON_CHECK,
    SERVICE_PLAY_GAME,
    SERVICE_REACT,
    SERVICE_SET_PERSON_BIRTHDAY,
    SERVICE_SET_SHELL,
    SERVICE_SHARE_NEWS,
    SERVICE_VISIT,
    STORE_VERSION,
    VERSION,
)
from .coordinator import (
    PetConfigEntry,
    PetCoordinator,
    PetStore,
    RenameError,
    async_rename,
)
from .defaults import default_weather
from .home import news_text
from .look import LookView, PostcardView
from .model import GAMES, birthday_next, valid_birthday
from .people import (
    ANSWERS,
    ASK_AGAIN_KINDS,
    MEMORY_DOOR10_TAGS,
    MEMORY_LISTS,
    MEMORY_TAG_KINDS,
    People,
    _memory_day,
    async_erase_unless_allowed,
)
from .react import REACTIONS

_LOGGER = logging.getLogger(__name__)

# The options of the weather section: the migration fills the field only when
# none of them is set (the player has already chosen how the pet sees the sky).
WEATHER_SECTION = (CONF_RAIN, CONF_INDOOR_TEMP, CONF_AQI, CONF_SOLAR, CONF_WEATHER)

PLATFORMS = [
    Platform.BINARY_SENSOR,
    Platform.BUTTON,
    Platform.SELECT,
    Platform.SENSOR,
    Platform.SWITCH,
]

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

# Fired by the Home Assistant app when a notification button is pressed.
EVENT_NOTIFICATION_ACTION = "mobile_app_notification_action"

NOTIFY_ME_SCHEMA = vol.Schema(
    {
        vol.Required(ATTR_ENTITY_ID): cv.entity_id,
        vol.Required(ATTR_ENABLED): cv.boolean,
    }
)
# A finish the card draws, or None for the world's own. Whether the pet has
# grown into it is the coordinator's call.
SHELL_FINISH = vol.Any(None, vol.In(R.SHELL_FINISHES))
SET_SHELL_SCHEMA = vol.Schema(
    {
        vol.Required(ATTR_ENTITY_ID): cv.entity_id,
        # Left out (as an automation's UI can't send null): the world's own.
        vol.Optional(ATTR_FINISH, default=None): SHELL_FINISH,
    }
)
VISIT_SCHEMA = vol.Schema(
    {
        vol.Required(ATTR_ENTITY_ID): cv.entity_id,
        # Lines the card already queued at this look (an older card sends none).
        vol.Optional("queued", default=0): vol.All(vol.Coerce(int), vol.Range(0, 6)),
        vol.Optional("birthday_delivery", default=False): bool,
        # Note kinds this card can say beyond the first ones ("deed"): the server
        # makes those only for a card that names them (an older card sends none).
        vol.Optional("knows", default=list): vol.All(
            [vol.All(str, vol.Length(max=32))], vol.Length(max=16)
        ),
    }
)
PLAY_GAME_SCHEMA = vol.Schema(
    {
        vol.Required(ATTR_ENTITY_ID): cv.entity_id,
        vol.Optional(ATTR_GAME, default="left_right"): vol.In(list(GAMES)),
        # Without a guess, the call starts a game and returns its opening.
        vol.Optional(ATTR_GUESS): vol.In(
            sorted({g for gs in GAMES.values() for g in gs})
        ),
        # End the game in progress instead (the card's "maybe later").
        vol.Optional(ATTR_END, default=False): cv.boolean,
        vol.Optional("session"): vol.Match(r"^[0-9a-f]{32}$"),
        vol.Optional("revision"): vol.All(vol.Coerce(int), vol.Range(min=0)),
        # The card on a shared screen: a berry dig is the household's, not the
        # signed-in user's (the screen's own claim, as on the channel).
        vol.Optional("shared", default=False): cv.boolean,
    }
)
# virtual_pet.hop (Hop of the Day). "board": today's board (the pet's, the
# same on every screen; no person). "settle": the card's move list for a board
# it played to the nest, replayed and paid. `id`, `moves` and `shared` are the
# settle's; board ignores them. `moves` may be one letter over the cap, so the
# server answers too_long, while a huge string is refused here.
_HOP_FIELDS = vol.Schema(
    {
        vol.Required(ATTR_ENTITY_ID): cv.entity_id,
        vol.Required(ATTR_ACTION): vol.In(["board", "settle", "hint"]),
        vol.Optional("id"): vol.All(cv.string, vol.Length(max=32)),
        vol.Optional("moves"): vol.All(
            cv.string, vol.Length(max=max(R.HOP_MAX_MOVES, crate_push.MAX_MOVES) + 1)
        ),  # the longer cap here; _hop_moves_fit holds Hop to its own
        vol.Optional("shared", default=False): cv.boolean,
        # The crate-push board game: the board (round absent = the next one to
        # pay) and its settle (`id`, `moves`, `round`). Absent is Hop.
        vol.Optional("game", default="hop"): vol.In(["hop", "crate-push"]),
        vol.Optional("level", default="normal"): vol.In(crate_push.LEVELS),
        vol.Optional("round"): vol.All(
            vol.Coerce(int), vol.Range(min=1, max=crate_push.MAX_ROUND)
        ),
        # A practice board (crate push only; `board` and `hint`, never `settle`).
        vol.Optional("practice", default=False): cv.boolean,
    }
)


def _hop_moves_fit(data: dict[str, Any]) -> dict[str, Any]:
    """Hop's move list keeps its own, shorter cap (one letter over, so the
    server answers too_long); crate push's cap is its own (crate_push.py)."""
    if data["practice"] and (
        data["game"] == "hop" or data[ATTR_ACTION] == "settle" or "round" not in data
    ):
        raise vol.Invalid("practice is a crate push board", path=["practice"])
    if data["game"] == "hop" and data[ATTR_ACTION] == "hint":
        raise vol.Invalid("a hint is for crate push", path=[ATTR_ACTION])
    if data["game"] == "hop" and len(data.get("moves", "")) > R.HOP_MAX_MOVES + 1:
        raise vol.Invalid("the move list is too long", path=["moves"])
    return data


HOP_SCHEMA = vol.All(_HOP_FIELDS, _hop_moves_fit)
SHARE_NEWS_SCHEMA = vol.Schema(
    {
        vol.Required(ATTR_ENTITY_ID): cv.entity_ids,
        vol.Required(ATTR_HEADLINE): vol.All(
            cv.string,
            lambda v: news_text(v, R.NEWS_HEADLINE_MAX),
            vol.Length(min=1, msg="the headline is empty"),
        ),
        vol.Optional(ATTR_TOPIC): vol.All(
            cv.string, lambda v: news_text(v, R.NEWS_TOPIC_MAX)
        ),
    }
)
# virtual_pet.react (ha-signals H8). The text never raises (a blank one is no
# text, a long one is cut), so no player's words reach a log in an error.
REACT_SCHEMA = vol.Schema(
    {
        vol.Required(ATTR_ENTITY_ID): cv.entity_ids,
        vol.Required(ATTR_CATEGORY): vol.In(HOUSE_CATEGORIES),
        # The entity that changed: read for its domain and H3 / H6's options,
        # kept nowhere.
        vol.Optional(ATTR_SOURCE): vol.Any(None, cv.entity_id),
        vol.Optional(ATTR_FROM_STATE): vol.Any(None, cv.string),
        vol.Optional(ATTR_TO_STATE): vol.Any(None, cv.string),
        vol.Optional(ATTR_HELD): vol.Any(None, vol.Coerce(float)),
        vol.Optional(ATTR_MATCH): vol.Any(None, cv.string),
        vol.Optional(ATTR_REACTION): vol.In(REACTIONS),
        vol.Optional(ATTR_TEXT): lambda v: news_text(v, R.REACT_TEXT_MAX) or None,
    }
)
FAST_FORWARD_SCHEMA = vol.Schema(
    {
        vol.Required(ATTR_HOURS): vol.All(
            vol.Coerce(float), vol.Range(min=0.1, max=168)
        ),
        vol.Optional(ATTR_CONFIG_ENTRY_ID): cv.string,
    }
)
# Admin: set a person's birthday, its phone switch and what the pet calls them on a
# birthday line (birthday plan 1.7). Values are checked in the handler, so a bad one
# is refused without a schema error that could carry it.
SET_PERSON_BIRTHDAY_SCHEMA = vol.Schema(
    {
        vol.Required("user_id"): cv.string,
        vol.Optional("birthday"): cv.string,
        vol.Optional("birthday_phone"): cv.boolean,
        vol.Optional("call_me"): cv.string,
        # A pet whose notifications this person gets (the birthday push needs one).
        vol.Optional("notify_pet"): cv.entity_id,
    }
)

PERSON_CHECK_SCHEMA = vol.Schema({vol.Required("user_id"): cv.string})


CARD_PATH = Path(__file__).parent / "frontend" / CARD_FILENAME
CARD_LOADER_FILENAME = "hatch-card-loader.js"


def _card_hash(path: Path | None = None) -> str | None:
    """First 8 hex of the card file's sha256, or None if it can't be read."""
    path = CARD_PATH if path is None else path
    try:
        return hashlib.sha256(path.read_bytes()).hexdigest()[:8]
    except FileNotFoundError:
        # The card is built from src/card/ and gitignored: a copy of
        # custom_components/ from a branch or a git clone has none.
        _LOGGER.error(
            "The card file %s is missing: run `node scripts/build-card.js` in "
            "the repo, or install the release zip through HACS",
            path,
        )
        return None
    except OSError as err:
        _LOGGER.debug("card hash unavailable, using plain version: %s", err)
        return None


def _card_resource() -> tuple[str, str | None]:
    loader = CARD_PATH.with_name(CARD_LOADER_FILENAME)
    if loader.is_file():
        return loader.name, _card_hash(loader)
    return CARD_FILENAME, _card_hash()


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Serve the card, load it on every dashboard, register the debug service."""
    # Long cache headers: every URL the card asks for carries ?v=VERSION, so an
    # update fetches new files and a reload doesn't re-ask for 1,400 sprites.
    await hass.http.async_register_static_paths(
        [StaticPathConfig(FRONTEND_URL, str(Path(__file__).parent / "frontend"), True)]
    )
    # Each pet's notification picture: its frame on a badge in its shell's colour,
    # and a postcard of its big days.
    hass.http.register_view(LookView(hass))
    hass.http.register_view(PostcardView(hass))
    # The card's URL carries the version and a hash of the card file, so
    # browsers fetch a changed card even when VERSION was not bumped (dev, a
    # forgotten bump). The hash is taken once, here: a dev edit to the card
    # needs an HA restart to show up, as before.
    filename, card_hash = await hass.async_add_executor_job(_card_resource)
    version = f"{VERSION}-{card_hash}" if card_hash else VERSION
    add_extra_js_url(hass, f"{FRONTEND_URL}/{filename}?v={version}")
    # What the pets know about each person, shared; the loaded pets; and the
    # re-call notification each person gets for all of them.
    people = People(hass)
    await people.async_load()
    # Who watches each pet on the private channel (virtual_pet/subscribe), by
    # config entry: in memory, and outliving a reload's coordinator.
    hass.data[DOMAIN] = {
        "people": people,
        "pets": {},
        "recalls": notify.Recalls(),
        "watchers": {},
        # Taken once, like the card's hash above.
        "asset_manifest": await hass.async_add_executor_job(app_api.manifest_hash),
    }
    websocket_api.async_register_command(hass, websocket_answer)
    websocket_api.async_register_command(hass, websocket_follow)
    websocket_api.async_register_command(hass, websocket_forget_birthday)
    websocket_api.async_register_command(hass, websocket_birthday_line)
    websocket_api.async_register_command(hass, websocket_birthday_phone)
    websocket_api.async_register_command(hass, websocket_baby_talk)
    websocket_api.async_register_command(hass, websocket_memory)
    websocket_api.async_register_command(hass, websocket_memory_get)
    websocket_api.async_register_command(hass, websocket_memory_forget)
    websocket_api.async_register_command(hass, websocket_photos)
    websocket_api.async_register_command(hass, websocket_forget_me)
    websocket_api.async_register_command(hass, websocket_ask_again)
    websocket_api.async_register_command(hass, websocket_subscribe)
    websocket_api.async_register_command(hass, websocket_notify_me)
    websocket_api.async_register_command(hass, websocket_linked)
    websocket_api.async_register_command(hass, websocket_greeted)
    websocket_api.async_register_command(hass, websocket_deed)
    websocket_api.async_register_command(hass, websocket_my_day)
    websocket_api.async_register_command(hass, websocket_open_on)
    websocket_api.async_register_command(hass, websocket_rest_offer)
    websocket_api.async_register_command(hass, websocket_rest)
    websocket_api.async_register_command(hass, websocket_set_shell)
    websocket_api.async_register_command(hass, websocket_lay_egg)
    websocket_api.async_register_command(hass, websocket_rename)
    websocket_api.async_register_command(hass, websocket_collect)
    websocket_api.async_register_command(hass, websocket_collection)
    activity_support.register(hass)
    pond_channel.register(hass)
    outing.register(hass)
    habitat.register(hass)
    websocket_api.async_register_command(hass, together_ws.websocket_together)
    websocket_api.async_register_command(hass, together_ws.websocket_comfort_call)
    family_bedtime.register(hass)
    household_hop.register(hass)
    turns.register(hass)
    shells.register(hass)
    tasting.register(hass)
    app_api.register(hass)
    app_games.register(hass)

    @callback
    def phone_changed(_change: ConfigEntryChange, entry: ConfigEntry) -> None:
        """A phone renamed, removed or turned off: its repair may be over."""
        if entry.domain == "mobile_app":
            notify.shared_name_over(hass)

    async_dispatcher_connect(hass, SIGNAL_CONFIG_ENTRY_CHANGED, phone_changed)

    async def fast_forward(call: ServiceCall) -> ServiceResponse:
        entries: list[PetConfigEntry] = hass.config_entries.async_loaded_entries(DOMAIN)
        if entry_id := call.data.get(ATTR_CONFIG_ENTRY_ID):
            entries = [e for e in entries if e.entry_id == entry_id]
        if not entries:
            raise ServiceValidationError(
                translation_domain=DOMAIN, translation_key="no_pet"
            )
        results = {}
        for entry in entries:
            results[entry.entry_id] = await entry.runtime_data.async_fast_forward(
                call.data[ATTR_HOURS]
            )
        return results

    async def set_person_birthday(call: ServiceCall) -> None:
        """Admin only (async_register_admin_service). Nothing is created for an
        unknown user id; a bad value refuses the whole call."""
        data = call.data
        if await hass.auth.async_get_user(data["user_id"]) is None:
            raise ServiceValidationError(
                translation_domain=DOMAIN, translation_key="unknown_user"
            )
        birthday = data.get("birthday")
        if birthday is not None and not valid_birthday(birthday):
            raise ServiceValidationError(
                translation_domain=DOMAIN, translation_key="bad_birthday"
            )
        call_me = data["call_me"].strip() if "call_me" in data else None
        if call_me is not None and len(call_me) > 16:
            raise ServiceValidationError(
                translation_domain=DOMAIN, translation_key="bad_call_me"
            )
        pets = list(hass.data[DOMAIN]["pets"].values())
        if not pets:
            raise ServiceValidationError(
                translation_domain=DOMAIN, translation_key="no_pet"
            )
        # Checked before anything changes: an unknown pet refuses the whole call.
        notify_pet = pet_for(data["notify_pet"]) if "notify_pet" in data else None
        await pets[0].async_set_person_birthday(
            data["user_id"], birthday, data.get("birthday_phone"), call_me
        )
        if notify_pet is not None and notify_pet.state is not None:
            await notify_pet.async_set_notify(data["user_id"], True)

    async def person_check(call: ServiceCall) -> ServiceResponse:
        """Admin only: what the birthday needs for one person, read back (their
        data, which pets notify them, the phones HA knows for them). Inside the
        household: the admin who set it reads it."""
        user_id = call.data["user_id"]
        user = await hass.auth.async_get_user(user_id)
        if user is None:
            raise ServiceValidationError(
                translation_domain=DOMAIN, translation_key="unknown_user"
            )
        pets = list(hass.data[DOMAIN]["pets"].values())
        if not pets:
            raise ServiceValidationError(
                translation_domain=DOMAIN, translation_key="no_pet"
            )
        person = pets[0].people.data["people"].get(user_id) or {}
        local = dt_util.now()
        birthday = pets[0]._birthday_prefs(user_id, local)
        upcoming = birthday_next(person.get("birthday"), local.date().isoformat())
        year = birthday.get("birthday_after_year") or str(
            upcoming.year if upcoming else local.year
        )
        configured = upcoming is not None
        daily_status = "pending" if birthday.get("birthday_in") == 0 else "scheduled"
        greeting = daily_status
        if not configured:
            greeting = "not_configured"
        elif person.get("birthday_displayed") == year:
            greeting = "confirmed"
        elif person.get("noted", {}).get("your_birthday") == year:
            greeting = "unconfirmed"
        notify_pets = [
            p.state.name
            for p in pets
            if p.state is not None and user_id in p.state.notify_users
        ]
        phones = notify.phones(hass, user_id)
        attempt = pets[0].people.birthday_pushes.get(user_id)
        phone = daily_status
        retry = None
        if not configured or not person.get("birthday_phone"):
            phone = "disabled"
        elif person.get("birthday_phone_accepted") == year:
            phone = "accepted"
        elif person.get("birthday_sent") == year:
            phone = "unconfirmed"
        elif not notify_pets:
            phone = "no_pet_route"
        elif attempt and attempt[0] == local.date().isoformat():
            if attempt[1] == float("inf"):
                phone = "sending"
            else:
                phone = "retrying"
                retry = dt_util.as_local(
                    dt_util.utc_from_timestamp(attempt[1])
                ).isoformat()
        elif not phones:
            phone = "no_phone_route"
        return {
            "user": user.name,
            "birthday": person.get("birthday"),
            "birthday_phone": bool(person.get("birthday_phone")),
            "call_me": person.get("call_me"),
            "birthday_in": birthday.get("birthday_in"),
            "notify_pets": notify_pets,
            "phones": phones,
            "birthday_delivery": {
                "year": year if configured else None,
                "greeting": greeting,
                "phone": phone,
                "phone_retry_at": retry,
                "presents": [
                    p.birthday_present_status(user_id, year, birthday)
                    for p in pets
                    if p.state is not None and configured
                ],
            },
        }

    def pet_of(call: ServiceCall) -> PetCoordinator:
        """The loaded pet that owns the call's entity."""
        return pet_for(call.data[ATTR_ENTITY_ID])

    def pet_for(entity_id: str) -> PetCoordinator:
        """The loaded pet that owns this entity."""
        entity = er.async_get(hass).async_get(entity_id)
        entry = (
            hass.config_entries.async_get_entry(entity.config_entry_id)
            if entity and entity.config_entry_id
            else None
        )
        if (
            entry is None
            or entry.domain != DOMAIN
            or getattr(entry, "runtime_data", None) is None
        ):
            raise ServiceValidationError(
                translation_domain=DOMAIN, translation_key="no_pet"
            )
        return entry.runtime_data

    async def playing(call: ServiceCall) -> PetCoordinator:
        """The call's pet, for a login that may press its play button. Home
        Assistant checks no entity permission for our own services. A call with
        no user (an automation) isn't asked."""
        pet = pet_of(call)
        if (user_id := call.context.user_id) is None:
            return pet
        user = await hass.auth.async_get_user(user_id)
        if user is None:
            raise UnknownUser(context=call.context, permission=POLICY_CONTROL)
        button = er.async_get(hass).async_get_entity_id(
            "button", DOMAIN, f"{pet.pet_id}_play"
        )
        if not button or not user.permissions.check_entity(button, POLICY_CONTROL):
            raise Unauthorized(
                context=call.context, entity_id=button, permission=POLICY_CONTROL
            )
        return pet

    async def notify_me(call: ServiceCall) -> None:
        # Anyone signed in may opt themselves in or out; nobody else.
        user_id = call.context.user_id
        if user_id is None:
            raise ServiceValidationError(
                translation_domain=DOMAIN, translation_key="not_signed_in"
            )
        await pet_of(call).async_set_notify(user_id, call.data[ATTR_ENABLED])

    async def signed_in(call: ServiceCall) -> str | None:
        """The person calling (None for a system user); nobody: an error."""
        user_id = call.context.user_id
        if user_id is None:
            raise ServiceValidationError(
                translation_domain=DOMAIN, translation_key="not_signed_in"
            )
        user = await hass.auth.async_get_user(user_id)
        return user_id if user is not None and not user.system_generated else None

    async def visit(call: ServiceCall) -> ServiceResponse:
        # The card says who's looking in. What the pet tells them comes back
        # to them alone, in the response.
        if user_id := await signed_in(call):
            return await pet_of(call).async_visit(
                user_id,
                call.data["queued"],
                call.data["birthday_delivery"],
                call.data["knows"],
            )
        return {"notes": []}

    async def my_day(call: ServiceCall) -> None:
        # Each person opts themselves in or out; nobody else.
        if user_id := await signed_in(call):
            await pet_of(call).async_set_my_day(user_id, call.data[ATTR_ENABLED])

    async def set_shell(call: ServiceCall) -> None:
        # For automations. A service call is logged with whoever made it; the
        # card uses the websocket command, which isn't.
        await pet_of(call).async_set_shell(call.data[ATTR_FINISH])

    async def play_game(call: ServiceCall) -> ServiceResponse:
        pet = await playing(call)
        kind = call.data[ATTR_GAME]
        guess = call.data.get(ATTR_GUESS)
        # Missing receipts from old cards fail closed, including on Left or Right.
        expected = (call.data.get("session", ""), call.data.get("revision", -1))
        if call.data[ATTR_END]:
            return await pet.async_end_game(
                kind, call.context, call.data["shared"], expected
            )
        if guess is not None and guess not in GAMES[kind]:
            raise ServiceValidationError(
                translation_domain=DOMAIN,
                translation_key="wrong_guess",
                translation_placeholders={
                    "guess": guess,
                    "guesses": " or ".join(GAMES[kind]),
                },
            )
        return await pet.async_play_game(
            guess, call.context, kind, call.data["shared"], expected
        )

    async def hop(call: ServiceCall) -> ServiceResponse:
        # A settle pays and a paid round's hint spends its neat find, so both need
        # what play_game does. A board only shows (it pins the day's, the same for
        # everyone), and practice changes nothing.
        if call.data["game"] == "crate-push":
            if call.data["practice"]:
                if call.data[ATTR_ACTION] == "hint":
                    return await pet_of(call).async_crate_practice_hint(
                        call.data["round"],
                        call.data.get("id", ""),
                        call.data.get("moves", ""),
                    )
                return await pet_of(call).async_crate_practice_board(call.data["round"])
            if call.data[ATTR_ACTION] == "settle":
                return await (await playing(call)).async_crate_push_settle(
                    call.data["level"],
                    call.data.get("round"),
                    call.data.get("id", ""),
                    call.data.get("moves", ""),
                    call.context,
                )
            if call.data[ATTR_ACTION] == "hint":
                return await (await playing(call)).async_crate_push_hint(
                    call.data["level"],
                    call.data.get("round"),
                    call.data.get("id", ""),
                    call.data.get("moves", ""),
                )
            return await pet_of(call).async_crate_push_board(
                call.data["level"], call.data.get("round")
            )
        if call.data[ATTR_ACTION] == "settle":
            # A settle with no id or no moves is answered, not raised: no id
            # matches no board (board_changed), no moves is illegal at 0.
            return await (await playing(call)).async_hop_settle(
                call.data.get("id", ""),
                call.data.get("moves", ""),
                call.context,
                call.data["shared"],
            )
        return await pet_of(call).async_hop_board()

    async def share_news(call: ServiceCall) -> ServiceResponse:
        # One pet that isn't loaded doesn't keep the news from the others.
        pets: dict[str, PetCoordinator] = {}
        for entity_id in call.data[ATTR_ENTITY_ID]:
            try:
                pet = pet_for(entity_id)
            except ServiceValidationError:
                continue
            pets[pet.pet_id] = pet
        if not pets:
            raise ServiceValidationError(
                translation_domain=DOMAIN, translation_key="no_pet"
            )
        return {
            pet_id: pet.share_news(call.data[ATTR_HEADLINE], call.data.get(ATTR_TOPIC))
            for pet_id, pet in pets.items()
        }

    async def react(call: ServiceCall) -> ServiceResponse:
        category = call.data[ATTR_CATEGORY]
        custom = category == "custom"
        if custom and ATTR_REACTION not in call.data:
            raise ServiceValidationError(
                translation_domain=DOMAIN, translation_key="no_reaction"
            )
        pets: dict[str, PetCoordinator] = {}
        for entity_id in call.data[ATTR_ENTITY_ID]:
            try:
                pet = pet_for(entity_id)
            except ServiceValidationError:
                continue
            pets[pet.pet_id] = pet
        if not pets:
            raise ServiceValidationError(
                translation_domain=DOMAIN, translation_key="no_pet"
            )
        return {
            pet_id: pet.react(
                category,
                source=call.data.get(ATTR_SOURCE),
                from_state=call.data.get(ATTR_FROM_STATE),
                to_state=call.data.get(ATTR_TO_STATE),
                held=call.data.get(ATTR_HELD),
                match=call.data.get(ATTR_MATCH),
                reaction=call.data.get(ATTR_REACTION) if custom else None,
                # Words only with Custom; with a category, its own lines.
                text=call.data.get(ATTR_TEXT) if custom else None,
            )
            for pet_id, pet in pets.items()
        }

    hass.services.async_register(
        DOMAIN, SERVICE_NOTIFY_ME, notify_me, schema=NOTIFY_ME_SCHEMA
    )

    hass.services.async_register(
        DOMAIN,
        SERVICE_VISIT,
        visit,
        schema=VISIT_SCHEMA,
        supports_response=SupportsResponse.OPTIONAL,
    )
    hass.services.async_register(
        DOMAIN, SERVICE_MY_DAY, my_day, schema=NOTIFY_ME_SCHEMA
    )
    hass.services.async_register(
        DOMAIN, SERVICE_SET_SHELL, set_shell, schema=SET_SHELL_SCHEMA
    )

    hass.services.async_register(
        DOMAIN,
        SERVICE_PLAY_GAME,
        play_game,
        schema=PLAY_GAME_SCHEMA,
        supports_response=SupportsResponse.OPTIONAL,
    )

    hass.services.async_register(
        DOMAIN,
        SERVICE_HOP,
        hop,
        schema=HOP_SCHEMA,
        supports_response=SupportsResponse.OPTIONAL,
    )

    hass.services.async_register(
        DOMAIN,
        SERVICE_SHARE_NEWS,
        share_news,
        schema=SHARE_NEWS_SCHEMA,
        supports_response=SupportsResponse.OPTIONAL,
    )
    hass.services.async_register(
        DOMAIN,
        SERVICE_REACT,
        react,
        schema=REACT_SCHEMA,
        supports_response=SupportsResponse.OPTIONAL,
    )

    async def notification_button(event: Event) -> None:
        """A button on a pet's phone notification (mobile_app) was pressed."""
        parsed = notify.parse_action(str(event.data.get("action", "")))
        if parsed is None:
            return
        entry = hass.config_entries.async_get_entry(parsed[0])
        if entry is None or entry.domain != DOMAIN:
            return
        coordinator = hass.data[DOMAIN]["pets"].get(entry.entry_id)
        if coordinator is not None:
            await coordinator.async_notification_button(
                parsed[2], event.context, parsed[1]
            )

    hass.bus.async_listen(EVENT_NOTIFICATION_ACTION, notification_button)

    async_register_admin_service(
        hass,
        DOMAIN,
        SERVICE_FAST_FORWARD,
        fast_forward,
        schema=FAST_FORWARD_SCHEMA,
        supports_response=SupportsResponse.OPTIONAL,
    )
    async_register_admin_service(
        hass,
        DOMAIN,
        SERVICE_SET_PERSON_BIRTHDAY,
        set_person_birthday,
        schema=SET_PERSON_BIRTHDAY_SCHEMA,
    )
    async_register_admin_service(
        hass,
        DOMAIN,
        SERVICE_PERSON_CHECK,
        person_check,
        schema=PERSON_CHECK_SCHEMA,
        supports_response=SupportsResponse.ONLY,
    )
    return True


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/answer",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("question"): vol.In([*ANSWERS, "birthday", "fav_visitor"]),
        vol.Required("answer"): cv.string,
        # A follow-up's typed text (F1): any value passes the schema, so a schema
        # failure (logged at ERROR with the value) can never echo it; the handler
        # takes only a string, cleans and cuts it (people.clean_text).
        vol.Optional("text"): object,
        # "anything big this week?": the day they picked (opp #2), an ISO date.
        vol.Optional("day"): cv.string,
        vol.Optional("shared"): bool,
        # A big day's or weekend's tag (memory plan M2): any value passes the schema, so
        # a schema failure can never log it; the pet checks it against the fixed list.
        vol.Optional("tag"): object,
    }
)
@websocket_api.async_response
async def websocket_answer(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """An answer to a pet's question ("what's your favourite weather?").

    A websocket command, not a service: a service call is an event on the bus,
    and the recorder would keep the answer. Only for the person asking.
    """
    entity = er.async_get(hass).async_get(msg["entity_id"])
    # Only a loaded pet: a disabled entry may still hold its old coordinator.
    pet: PetCoordinator | None = (
        hass.data[DOMAIN]["pets"].get(entity.config_entry_id) if entity else None
    )
    if pet is None:
        connection.send_error(msg["id"], "no_pet", "No pet owns that entity")
        return
    free = (
        "birthday",
        "fav_visitor",
    )  # checked by the pet (a date; its world's visitors)
    if msg["question"] not in free and msg["answer"] not in ANSWERS[msg["question"]]:
        connection.send_error(msg["id"], "invalid_answer", "Not an answer to that")
        return
    # Never a shared screen's text: it's one person's, said back only to them.
    text = None if msg.get("shared") else msg.get("text")
    try:
        kept = await pet.async_answer(
            connection.user.id,
            msg["question"],
            msg["answer"],
            text,
            msg.get("day"),
            # Only a card that says it isn't a shared screen may add to memory
            # (memory plan R3, M1 B1); an old card or a shared one keeps the
            # answer as ever, and memory is left alone.
            private=msg.get("shared") is False,
            tag=msg.get("tag"),
        )
    except ValueError:
        connection.send_error(msg["id"], "not_asked", "It didn't ask that")
        return
    # A follow-up's yes: {"until": its last day}, so the typing browser keeps its own copy
    # of the words that long (owner Q1 A on critique s2632); else nothing.
    connection.send_result(msg["id"], kept)


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/follow",
        vol.Required("entity_id"): cv.entity_id,
        # A first look or a tab's return, or the game picker (F6).
        vol.Optional("at", default="look"): vol.In(["look", "picker"]),
        # Read a game's beat without marking it said (see PetCoordinator.async_follow).
        vol.Optional("hold", default=False): bool,
    }
)
@websocket_api.async_response
async def websocket_follow(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """A follow-up beat due for the person asking (F1): {kind, beat, text?} or
    {}. Theirs only (connection.user.id), and said once across their screens. A
    websocket command, so nothing of it is on the event bus or recorded."""
    entity = er.async_get(hass).async_get(msg["entity_id"])
    pet: PetCoordinator | None = (
        hass.data[DOMAIN]["pets"].get(entity.config_entry_id) if entity else None
    )
    if pet is None or pet.state is None:
        connection.send_error(msg["id"], "no_pet", "No pet owns that entity")
        return
    connection.send_result(
        msg["id"], await pet.async_follow(connection.user.id, msg["at"], msg["hold"])
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/forget_birthday",
        vol.Required("entity_id"): cv.entity_id,
    }
)
@websocket_api.async_response
async def websocket_forget_birthday(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Forget the signed-in person's birthday (and don't ask again)."""
    entity = er.async_get(hass).async_get(msg["entity_id"])
    pet: PetCoordinator | None = (
        hass.data[DOMAIN]["pets"].get(entity.config_entry_id) if entity else None
    )
    if pet is None:
        connection.send_error(msg["id"], "no_pet", "No pet owns that entity")
        return
    await pet.async_forget_birthday(connection.user.id)
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/birthday_line",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("shared"): bool,
        vol.Optional("shown"): vol.All(str, vol.Length(min=32, max=32)),
    }
)
@websocket_api.async_response
async def websocket_birthday_line(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Reserve or acknowledge the signed-in viewer's line on a personal card."""
    if msg["shared"] or connection.user.system_generated:
        connection.send_error(msg["id"], "shared", "A birthday line is personal")
        return
    entity = er.async_get(hass).async_get(msg["entity_id"])
    pet: PetCoordinator | None = (
        hass.data[DOMAIN]["pets"].get(entity.config_entry_id) if entity else None
    )
    if pet is None or pet.state is None:
        connection.send_error(msg["id"], "no_pet", "No pet owns that entity")
        return
    result = await pet.async_birthday_line(connection.user.id, msg.get("shown"))
    connection.send_result(msg["id"], result)


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/forget_me"})
@websocket_api.async_response
async def websocket_forget_me(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Forget my data: the signed-in person's record in the people store (their
    birthday, answers and settings for every pet), theirs only. Bonds stay. A
    websocket command, so nothing about it is on the event bus or recorded."""
    people: People = hass.data[DOMAIN]["people"]
    user = connection.user.id
    pets = hass.data[DOMAIN]["pets"]
    entries = {entry.entry_id for entry in hass.config_entries.async_entries(DOMAIN)}
    entries.update(pets)
    try:
        async with people.lock(user):
            for entry_id in entries:
                people.queue_erasure(entry_id, user)
            # Store the work list together with the person's erasure. A reload
            # finishes its part before the next channel snapshot.
            await people.forget(user)
            for entry_id in entries:
                pet = pets.get(entry_id)
                if pet is None or pet.state is None:
                    continue
                try:
                    await _erase_pet_user(pet, user)
                except Exception:
                    continue  # keep this entry pending, still try every other pet
                if pets.get(entry_id) is pet:
                    people.finish_erasure(entry_id, user)
            await people.async_save_now()
            # A pet that isn't running (disabled, unloaded, failed to set up) keeps
            # its part queued, and saved: async_setup_entry finishes it before the
            # pet runs again, async_remove_entry drops it. Only a running pet that
            # failed is worth a retry.
            if any(
                user in people.pending_erasure(key) and pets.get(key) is not None
                for key in entries
            ):
                raise OSError("Pending pet erasure")
    except Exception:
        connection.send_error(
            msg["id"],
            "erase_pending",
            "Could not finish saving. Reload unavailable pets and retry Forget my data.",
        )
        return
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/ask_again",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("kind"): vol.In(ASK_AGAIN_KINDS),
        # No default, and refused unless False: a card that forgets the flag, or a
        # shared screen, changes nothing (a card-honesty guard, as the gift path).
        vol.Required("shared"): bool,
    }
)
@websocket_api.async_response
async def websocket_ask_again(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Ask me again (memory plan M0-c): the signed-in person's favourite of this
    kind is dropped and the pet asks it afresh on a later look. Only on their own
    screen. A websocket command, so the choice stays off the event bus."""
    if msg["shared"] is not False:
        connection.send_error(
            msg["id"], "shared", "That is asked again on its person's own screen"
        )
        return
    entity = er.async_get(hass).async_get(msg["entity_id"])
    pet: PetCoordinator | None = (
        hass.data[DOMAIN]["pets"].get(entity.config_entry_id) if entity else None
    )
    if pet is None:
        connection.send_error(msg["id"], "no_pet", "No pet owns that entity")
        return
    await pet.async_ask_again(connection.user.id, msg["kind"])
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/memory",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("enabled"): bool,
        # No default, and refused unless False, before anything else (memory plan
        # R3): a card that forgets the flag, or a shared screen, changes nothing.
        vol.Required("shared"): bool,
    }
)
@websocket_api.async_response
async def websocket_memory(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """The signed-in person's memory on or off, for every pet (memory plan M1a).
    On only through a pet whose option allows it; off always, and it erases. A
    websocket command, never a service: who turned it on isn't recorded."""
    if msg["shared"] is not False:
        connection.send_error(
            msg["id"], "shared", "That is changed on its person's own screen"
        )
        return
    entity = er.async_get(hass).async_get(msg["entity_id"])
    pet: PetCoordinator | None = (
        hass.data[DOMAIN]["pets"].get(entity.config_entry_id) if entity else None
    )
    if pet is None:
        connection.send_error(msg["id"], "no_pet", "No pet owns that entity")
        return
    try:
        await pet.async_set_memory(connection.user.id, msg["enabled"])
    except ValueError:
        connection.send_error(msg["id"], "not_asked", "Not on this pet")
        return
    connection.send_result(msg["id"])


def _memory_pet(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> PetCoordinator | None:
    """The memory page's commands (plan M3a): refused unless `shared` is False,
    before the pet lookup; then the pet. None: the error is sent."""
    if msg["shared"] is not False:
        connection.send_error(
            msg["id"], "shared", "That is changed on its person's own screen"
        )
        return None
    entity = er.async_get(hass).async_get(msg["entity_id"])
    pet: PetCoordinator | None = (
        hass.data[DOMAIN]["pets"].get(entity.config_entry_id) if entity else None
    )
    if pet is None:
        connection.send_error(msg["id"], "no_pet", "No pet owns that entity")
    return pet


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/memory_get",
        vol.Required("entity_id"): cv.entity_id,
        # Any value passes the schema (so its failure log echoes none); refused
        # unless False, before anything else (memory plan R3, M3a).
        vol.Required("shared"): object,
    }
)
@websocket_api.async_response
async def websocket_memory_get(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """The signed-in person's memory, for the card's "things you told me" page
    (memory plan M3a): theirs only, fetched on open and kept by no one. Refused
    where this pet's option is off. A websocket command, so nothing is on the bus."""
    if (pet := _memory_pet(hass, connection, msg)) is None:
        return
    try:
        view = pet.memory_get(connection.user.id)
    except ValueError:
        connection.send_error(msg["id"], "not_asked", "Not on this pet")
        return
    connection.send_result(msg["id"], view)


def _forget_target(msg: dict) -> dict[str, Any] | None:
    """`memory_forget`'s fields, checked here and not in the schema (plan section
    5, B1): a vol.In would put the value in HA's log. None: not something to forget."""
    kind = msg.get("list")
    if kind == "pattern":
        tag, weekday = msg.get("tag"), msg.get("weekday")
        if (
            isinstance(tag, str)
            and tag in MEMORY_DOOR10_TAGS
            and type(weekday) is int  # not a bool, not "1"
            and 0 <= weekday <= 6
        ):
            return {"tag": tag, "weekday": weekday}
        return None
    if not isinstance(kind, str) or kind not in MEMORY_LISTS:
        return None
    day, tag_kind = msg.get("day"), msg.get("kind")
    if not isinstance(day, str) or not _memory_day(day):
        return None
    if kind != "tags":
        return {"day": day}
    if isinstance(tag_kind, str) and tag_kind in MEMORY_TAG_KINDS:
        return {"day": day, "tag_kind": tag_kind}
    return None


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/memory_forget",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("shared"): object,
        # Every field typed object, checked in the handler (plan section 5, B1).
        vol.Required("list"): object,
        vol.Optional("day"): object,
        vol.Optional("kind"): object,
        vol.Optional("tag"): object,
        vol.Optional("weekday"): object,
    }
)
@websocket_api.async_response
async def websocket_memory_forget(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Forget one thing on the "things you told me" page (memory plan M3a): one
    entry by its key, or a weekday pattern's entries. Theirs only. An erase, so it
    works where this pet's option is off (FM 2026-11-05); nothing there is
    `{forgot: 0}`. A websocket command, so nothing is on the bus."""
    if (pet := _memory_pet(hass, connection, msg)) is None:
        return
    if (target := _forget_target(msg)) is None:
        connection.send_error(msg["id"], "invalid", "Not something to forget")
        return
    forgot = await pet.async_memory_forget(connection.user.id, msg["list"], **target)
    connection.send_result(msg["id"], {"forgot": forgot})


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/birthday_phone",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("enabled"): bool,
    }
)
@websocket_api.async_response
async def websocket_birthday_phone(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Whether the signed-in person's phone hears "happy birthday" (off by
    default). A websocket command, so the choice stays off the event bus."""
    entity = er.async_get(hass).async_get(msg["entity_id"])
    pet: PetCoordinator | None = (
        hass.data[DOMAIN]["pets"].get(entity.config_entry_id) if entity else None
    )
    if pet is None:
        connection.send_error(msg["id"], "no_pet", "No pet owns that entity")
        return
    await pet.async_set_birthday_phone(connection.user.id, msg["enabled"])
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/baby_talk",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("enabled"): bool,
    }
)
@websocket_api.async_response
async def websocket_baby_talk(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Simpler words from babies and children on the signed-in person's cards
    (off by default). A websocket command, so the choice stays off the event
    bus."""
    entity = er.async_get(hass).async_get(msg["entity_id"])
    pet: PetCoordinator | None = (
        hass.data[DOMAIN]["pets"].get(entity.config_entry_id) if entity else None
    )
    if pet is None:
        connection.send_error(msg["id"], "no_pet", "No pet owns that entity")
        return
    await pet.async_set_baby_talk(connection.user.id, msg["enabled"])
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/photos",
        vol.Required("entity_id"): cv.entity_id,
    }
)
@websocket_api.async_response
async def websocket_photos(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """The signed-in person's photos from this pet's family, for their journal.
    A websocket command, so they reach only that person."""
    entity = er.async_get(hass).async_get(msg["entity_id"])
    pet: PetCoordinator | None = (
        hass.data[DOMAIN]["pets"].get(entity.config_entry_id) if entity else None
    )
    if pet is None:
        connection.send_error(msg["id"], "no_pet", "No pet owns that entity")
        return
    connection.send_result(msg["id"], {"photos": pet.photos(connection.user.id)})


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/subscribe",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("shared"): bool,
    }
)
@callback
def websocket_subscribe(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """The private channel: the signed-in person's own view of a pet (their
    bond, their switches, their moments) and the house's, pushed to this
    connection alone as it changes. A shared screen gets the house's only."""
    pet = activity_support.pet_for(hass, connection, msg["entity_id"])
    if pet is None:  # also mid-reload: the card asks again
        connection.send_error(msg["id"], "no_pet", "No pet owns that entity")
        return
    user, shared = connection.user.id, msg["shared"]

    @callback
    def send(payload: dict) -> None:
        if connection.user.permissions.check_entity(msg["entity_id"], POLICY_READ):
            connection.send_message(websocket_api.event_message(msg["id"], payload))

    admin = connection.user.is_admin
    token, connection.subscriptions[msg["id"]] = channel.add(
        hass, pet.pet_id, user, shared, send, admin
    )
    connection.send_result(msg["id"])
    send(pet.channel_snapshot(token, user, shared, admin))


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/notify_me",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("enabled"): bool,
    }
)
@websocket_api.async_response
async def websocket_notify_me(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """The signed-in person's phone hears this pet, or stops. A websocket
    command, so who opted in isn't recorded (the service stays, for
    automations)."""
    entity = er.async_get(hass).async_get(msg["entity_id"])
    pet: PetCoordinator | None = (
        hass.data[DOMAIN]["pets"].get(entity.config_entry_id) if entity else None
    )
    if pet is None:
        connection.send_error(msg["id"], "no_pet", "No pet owns that entity")
        return
    await pet.async_set_notify(connection.user.id, msg["enabled"])
    # Whether this person has a phone the pet can reach (the Home Assistant app,
    # signed in as them): the card says so when there is none, and why, as nothing
    # would arrive (UX audit 2026-12-23, U2 and V9). Told to the asker only.
    why = notify.why_no_phone(hass, connection.user.id)
    connection.send_result(
        msg["id"], {"phone": False, "why": why} if why else {"phone": True}
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/linked",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("other"): cv.entity_id,
    }
)
@callback
def websocket_linked(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """The card played the infrared link between two of the house's pets: each
    counts the other once today, for the social meter (top10 §6). Nothing about
    who was looking is kept."""
    registry = er.async_get(hass)
    pets = hass.data[DOMAIN]["pets"]
    found = []
    for key in ("entity_id", "other"):
        entity = registry.async_get(msg[key])
        found.append(pets.get(entity.config_entry_id) if entity else None)
    one, two = found
    if one is None or two is None or one is two:
        connection.send_error(msg["id"], "no_pet", "Two different pets are needed")
        return
    one.social_link(two.pet_id)
    two.social_link(one.pet_id)
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/greeted",
        vol.Required("entity_id"): cv.entity_id,
    }
)
@callback
def websocket_greeted(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """The card played the day's visitor to someone, on any screen (a shared
    one too, which the hourly `visit` call never credits): the pet counts a
    greeted visitor for the social meter, once a day and only while the visit
    is on. It carries nobody's name, and nothing about who was looking is kept."""
    entity = er.async_get(hass).async_get(msg["entity_id"])
    pet: PetCoordinator | None = (
        hass.data[DOMAIN]["pets"].get(entity.config_entry_id) if entity else None
    )
    if pet is None:
        connection.send_error(msg["id"], "no_pet", "No pet owns that entity")
        return
    pet.social_greet()
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/deed",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("kind"): vol.In(tuple(model.DEED_BEATS)),
        vol.Optional("what"): vol.All(str, vol.Length(max=32)),
    }
)
@websocket_api.async_response
async def websocket_deed(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Something the signed-in person did on their own screen that only the card
    saw (plan deeds D3): the tenth pat in a run, a finished outing or species
    play, the name they chose. Fixed words only; a thing this kind doesn't name
    is dropped. Kept on their own bond and said back to them alone, later."""
    entity = er.async_get(hass).async_get(msg["entity_id"])
    pet: PetCoordinator | None = (
        hass.data[DOMAIN]["pets"].get(entity.config_entry_id) if entity else None
    )
    if pet is None:
        connection.send_error(msg["id"], "no_pet", "No pet owns that entity")
        return
    user = connection.user
    if user.system_generated:
        connection.send_result(msg["id"], {"kept": False})
        return
    what = msg.get("what")
    if what not in model.DEED_BEATS[msg["kind"]]:
        what = None
    kept = await pet.async_deed_beat(user.id, msg["kind"], what)
    connection.send_result(msg["id"], {"kept": kept})


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/my_day",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("enabled"): bool,
    }
)
@websocket_api.async_response
async def websocket_my_day(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Let the pets notice the signed-in person's day, or stop. A websocket
    command, so who turned it on isn't recorded (the service stays, for
    automations)."""
    entity = er.async_get(hass).async_get(msg["entity_id"])
    pet: PetCoordinator | None = (
        hass.data[DOMAIN]["pets"].get(entity.config_entry_id) if entity else None
    )
    if pet is None:
        connection.send_error(msg["id"], "no_pet", "No pet owns that entity")
        return
    await pet.async_set_my_day(connection.user.id, msg["enabled"])
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/open_on",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("enabled"): bool,
        vol.Required("scope"): vol.In(("me", "house")),
        # No default, and "me" is refused unless False: a card that forgets the flag,
        # or a shared screen, changes no one's choice (as ask_again; FM, audit s2739).
        vol.Required("shared"): bool,
    }
)
@websocket_api.async_response
async def websocket_open_on(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """The pet the signed-in person's card opens on (scope "me"), or the one
    shared screens open on (scope "house", admins only; plan favourite-resting
    §5.4). A websocket command, so the choice stays off the event bus."""
    if msg["scope"] == "me" and msg["shared"] is not False:
        connection.send_error(
            msg["id"], "shared", "That is chosen on its person's own screen"
        )
        return
    if msg["scope"] == "house" and not connection.user.is_admin:
        connection.send_error(
            msg["id"], websocket_api.ERR_UNAUTHORIZED, "Only an admin sets this"
        )
        return
    entity = er.async_get(hass).async_get(msg["entity_id"])
    pet: PetCoordinator | None = (
        hass.data[DOMAIN]["pets"].get(entity.config_entry_id) if entity else None
    )
    if pet is None:
        connection.send_error(msg["id"], "no_pet", "No pet owns that entity")
        return
    await pet.async_set_open_on(
        connection.user.id, msg["enabled"], house=msg["scope"] == "house"
    )
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/rest_offer",
        vol.Required("entity_id"): cv.entity_id,
        # Refused unless False, as open_on: a shared screen answers for no one.
        vol.Required("shared"): bool,
    }
)
@websocket_api.async_response
async def websocket_rest_offer(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """The signed-in person answered the offer to rest the others (plan
    favourite-resting §6.4). It only sets the answer; "Forget my data" clears
    it. The rests themselves are separate `rest` calls."""
    if msg["shared"] is not False:
        connection.send_error(
            msg["id"], "shared", "That is answered on its person's own screen"
        )
        return
    entity = er.async_get(hass).async_get(msg["entity_id"])
    pet: PetCoordinator | None = (
        hass.data[DOMAIN]["pets"].get(entity.config_entry_id) if entity else None
    )
    if pet is None:
        connection.send_error(msg["id"], "no_pet", "No pet owns that entity")
        return
    await pet.async_set_rest_offer(connection.user.id)
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/rest",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("enabled"): bool,
    }
)
@websocket_api.async_response
async def websocket_rest(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Rest the pet, or wake it (plan favourite-resting §4.2): the household's
    switch, so anyone signed in may flip it, and who did isn't recorded. An
    egg can't rest (an "egg" error); off works for any pet."""
    entity = er.async_get(hass).async_get(msg["entity_id"])
    pet: PetCoordinator | None = (
        hass.data[DOMAIN]["pets"].get(entity.config_entry_id) if entity else None
    )
    if pet is None:
        connection.send_error(msg["id"], "no_pet", "No pet owns that entity")
        return
    if await turns.async_flip(pet, msg["enabled"]) != "ok":
        connection.send_error(msg["id"], "egg", "An egg can't rest")
        return
    connection.send_result(msg["id"], {"resting": msg["enabled"]})


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/set_shell",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("finish"): SHELL_FINISH,
    }
)
@websocket_api.async_response
async def websocket_set_shell(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Dress the pet in a shell finish, or its world's own (null). The card's
    only way to: a websocket command, so who picked it is in no logbook (the
    set_shell service is, and stays for automations). The picker is on a
    person's own screen only, so the person is passed on for a deed on their
    own bond (plan deeds D3)."""
    entity = er.async_get(hass).async_get(msg["entity_id"])
    pet: PetCoordinator | None = (
        hass.data[DOMAIN]["pets"].get(entity.config_entry_id) if entity else None
    )
    if pet is None:
        connection.send_error(msg["id"], "no_pet", "No pet owns that entity")
        return
    try:
        user = connection.user
        await pet.async_set_shell(
            msg["finish"], None if user.system_generated else user.id
        )
    except ServiceValidationError:
        connection.send_error(msg["id"], "shell_locked", "Not grown into that yet")
        return
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/lay_egg",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("generation"): vol.All(int, vol.Range(min=1)),
        vol.Optional("species"): vol.Any(None, str),
        # Present for a separate shell. Retrying the same request finds the same entry.
        vol.Optional("request_id"): vol.Match(r"^[0-9a-f]{32}$"),
        # A separate shell's world (plan world-pick); the parent's next world if left out.
        vol.Optional("world"): str,
    }
)
@websocket_api.async_response
async def websocket_lay_egg(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Lay in the current shell or create a separate Home Assistant device."""
    registry = er.async_get(hass)
    entity = registry.async_get(msg["entity_id"])
    pet: PetCoordinator | None = (
        hass.data[DOMAIN]["pets"].get(entity.config_entry_id)
        if entity and entity.platform == DOMAIN
        else None
    )
    if pet is None or pet.state is None:
        connection.send_error(msg["id"], "no_pet", "The companion is unavailable")
        return

    request_id = msg.get("request_id")
    if request_id:
        if not connection.user.is_admin:
            connection.send_error(
                msg["id"], "admin_required", "Only an admin can add a shell"
            )
            return
    else:
        button = registry.async_get_entity_id("button", DOMAIN, f"{pet.pet_id}_lay_egg")
        if not button or not connection.user.permissions.check_entity(
            button, POLICY_CONTROL
        ):
            connection.send_error(msg["id"], "read_only", "This login can't lay an egg")
            return

    generation = msg["generation"]
    species = msg.get("species")
    use_choice = "species" in msg
    if not request_id:
        if species is not None and species not in pet.egg_roster:
            connection.send_error(
                msg["id"], "bad_species", "Choose a creature from this world"
            )
        elif await pet.async_lay_egg(
            generation=generation, choice=species, use_choice=use_choice
        ):
            connection.send_result(msg["id"])
        else:
            connection.send_error(
                msg["id"], "not_now", "The companion can't lay an egg now"
            )
        return

    unique_id = f"egg-{pet.pet_id}-{request_id}"
    home = pet.config_entry.data.get(CONF_NEXT_WORLD) or pet.world
    world = msg.get("world") or home
    cat = await shells.catalog(hass)
    if world not in cat.worlds:
        connection.send_error(msg["id"], "bad_world", "That world isn't ready")
        return
    data: dict[str, Any] = {}
    if hass.config_entries.async_entry_for_domain_unique_id(DOMAIN, unique_id) is None:
        if species is not None and species not in pet.egg_roster:
            connection.send_error(
                msg["id"], "bad_species", "Choose a creature from this world"
            )
            return
        seed = pet.prepare_separate_egg(generation, species, use_choice=use_choice)
        if seed is None:
            connection.send_error(
                msg["id"], "not_now", "The companion can't lay an egg now"
            )
            return
        if seed["species"] not in (None, *cat.roster(world)):
            seed["species"] = None  # a creature of another world: a surprise there
        data = {"seed": seed, "world": world}
    # A retry of the same request finds the entry the first one made.
    entry = await shells.async_new_entry(
        hass, connection, msg["id"], unique_id, "separate_egg", data
    )
    if entry is None:
        return
    connection.send_result(msg["id"], {"name": entry.title})


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/rename",
        vol.Required("entity_id"): cv.entity_id,
        # Any value passes the schema (a schema failure is logged with it); the
        # handler takes only a clean string of 1-20 characters (bad_name).
        vol.Required("name"): object,
    }
)
@websocket_api.async_response
async def websocket_rename(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Name the new generation, in its first day (egg or baby), for any login that
    may control the pet. A websocket command is not covered by the service layer's
    permission check, so this one asks for POLICY_CONTROL itself. Like set_shell,
    who renamed isn't recorded. A not_ready answer is retryable: the entry is
    reloading (a lay that moved the world)."""
    entity = er.async_get(hass).async_get(msg["entity_id"])
    if entity is None or entity.platform != DOMAIN or not entity.config_entry_id:
        connection.send_error(msg["id"], "no_pet", "No pet owns that entity")
        return
    if not connection.user.permissions.check_entity(msg["entity_id"], POLICY_CONTROL):
        connection.send_error(msg["id"], "read_only", "This login can't name the pet")
        return
    try:
        name = await async_rename(hass, entity.config_entry_id, msg["name"])
    except RenameError as err:
        connection.send_error(msg["id"], err.code, "The pet was not renamed")
        return
    connection.send_result(msg["id"], {"name": name})


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/collect",
        vol.Required("entity_id"): cv.entity_id,
        # V-E review #1: optional, so V-C's {type, entity_id} tap still works;
        # `shared` has no default, so the gift path can't fail open.
        vol.Optional("gift", default=False): bool,
        vol.Optional("shared"): bool,
        vol.Optional("present_shown"): vol.All(str, vol.Length(min=32, max=32)),
    }
)
@websocket_api.async_response
async def websocket_collect(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """The basket tap (plan visitors v2 §3): the finds waiting, in order, as
    {id, world, new, from?}, and the basket empties for every screen. Any
    login, shared and read-only too (the basket is the household's). A
    websocket command, so who tapped isn't recorded. Nothing is awaited
    before the read-and-clear: a second tap gets [].

    With `gift: true` it is instead the caller's own gift (plan visitors v2
    §5): {gift: {id, world}} or {gift: null}, never the basket. Only when the
    screen says `shared: false` outright; absent or true is refused with
    `shared` (a card bug's guard: `shared` is the client's own claim, as on
    subscribe). Without `gift` the basket path is unchanged and `shared`
    ignored. A `present_shown` token completes the caller's private reveal."""
    entity = er.async_get(hass).async_get(msg["entity_id"])
    pet: PetCoordinator | None = (
        hass.data[DOMAIN]["pets"].get(entity.config_entry_id) if entity else None
    )
    if pet is None or pet.state is None:
        connection.send_error(msg["id"], "no_pet", "No pet owns that entity")
        return
    if msg["gift"] or "present_shown" in msg:
        if msg.get("shared") is not False:
            connection.send_error(
                msg["id"], "shared", "A gift is taken on its person's own screen"
            )
            return
        if "present_shown" in msg:
            acknowledged = await pet.async_present_shown(
                connection.user.id, msg["present_shown"]
            )
            connection.send_result(msg["id"], {"acknowledged": acknowledged})
            return
        gift = pet.take_gift(connection.user.id)
        if gift is not None:
            await pet.async_save_now()  # save the gift and unfinished reveal together
            pet._push_watchers()
        connection.send_result(msg["id"], {"gift": gift})
        return
    finds = pet.collect()
    connection.send_result(msg["id"], {"finds": finds})
    if finds:
        await pet.async_save_now()  # review V-B #18: never revealed twice


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/collection",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("shared"): bool,
    }
)
@websocket_api.async_response
async def websocket_collection(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """The collection page's read (plan visitors v2 §4): {world, visitors:
    [id], finds: {id: day}} for the pet's current world. Any login, read-only
    too. `shared` is required like subscribe's: an unshared screen also gets
    `gifts`, the caller's own given finds of this world (V-E). Pure: no
    advance, no save, no publish."""
    entity = er.async_get(hass).async_get(msg["entity_id"])
    pet: PetCoordinator | None = (
        hass.data[DOMAIN]["pets"].get(entity.config_entry_id) if entity else None
    )
    if pet is None or pet.state is None:
        connection.send_error(msg["id"], "no_pet", "No pet owns that entity")
        return
    connection.send_result(
        msg["id"], pet.collection_view(connection.user.id, msg["shared"])
    )


async def async_migrate_entry(hass: HomeAssistant, entry: PetConfigEntry) -> bool:
    """Bring an old entry up to date.

    Minor 2 (ha-signals H2): a pet with nothing set in the weather section
    starts on the house's weather, once. After that the options are the
    player's: clearing the field keeps it clear. Only a lower minor is touched,
    and a minor is never lowered."""
    if entry.version > 1:
        return False
    if entry.minor_version < 2:
        options = dict(entry.options)
        weather = (
            None
            if any(options.get(k) for k in WEATHER_SECTION)
            else default_weather(hass)
        )
        if weather:
            options[CONF_WEATHER] = weather
            _LOGGER.debug("weather default set")
        hass.config_entries.async_update_entry(entry, options=options, minor_version=2)
    return True


async def _erase_pet_user(pet: PetCoordinator, user: str) -> None:
    pet._moved.pop(user, None)
    pet._private.pop(user, None)
    await pet.async_forget_games(user)
    pet.async_set_updated_data(pet.state)


async def async_setup_entry(hass: HomeAssistant, entry: PetConfigEntry) -> bool:
    """Wake the pet up."""
    coordinator = PetCoordinator(hass, entry)
    await coordinator.async_load()
    await coordinator.async_config_entry_first_refresh()
    people = coordinator.people
    # Check again after each await. A different user may have requested an
    # erase while setup was still outside the registry.
    while pending := people.pending_erasure(entry.entry_id):
        user = pending[0]
        async with people.lock(user):
            await coordinator.async_forget_games(user)
            people.finish_erasure(entry.entry_id, user)
            await people.async_save_now()
    entry.runtime_data = coordinator
    hass.data[DOMAIN]["pets"][entry.entry_id] = coordinator
    coordinator.async_start_channel()  # a card open across a reload: a snapshot
    recalls: notify.Recalls = hass.data[DOMAIN]["recalls"]
    for send in recalls.clear_stale(
        list(coordinator.state.notify_users) if coordinator.state else [],
        _recall_sender(hass),
    ):
        hass.async_create_background_task(send, f"{DOMAIN} notify")
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    coordinator.async_start_home()
    turns.start(hass)  # take turns resting: the nightly timer, a missed turn
    return True


def _recall_sender(hass: HomeAssistant) -> notify.Send:
    """Clears the re-call notification with no pet to send it."""

    async def send(users: list[str], text: str) -> None:
        await notify.send(hass, users, text, notify.RECALL_TAG)

    return send


def _refresh_recalls(hass: HomeAssistant) -> None:
    """A removed pet no longer asks in anyone's re-call notification (the
    last one too: no pet left to send it)."""
    data = hass.data.get(DOMAIN, {})
    recalls: notify.Recalls | None = data.get("recalls")
    if recalls is None:
        return
    pets: dict[str, PetCoordinator] = data["pets"]
    asking = [a for pet in pets.values() if (a := pet.asking()) is not None]
    for send in recalls.update(
        asking, None, dt_util.utcnow().timestamp(), _recall_sender(hass)
    ):
        hass.async_create_background_task(send, f"{DOMAIN} notify")


async def async_unload_entry(hass: HomeAssistant, entry: PetConfigEntry) -> bool:
    """Put the pet away. The coordinator saves itself on shutdown."""
    pets: dict[str, PetCoordinator] = hass.data[DOMAIN]["pets"]
    if not await hass.config_entries.async_unload_platforms(entry, PLATFORMS):
        return False
    pets.pop(entry.entry_id, None)
    if pets:  # a reload of the only pet (options) keeps its bundle
        _refresh_recalls(hass)
    else:
        turns.stop(hass)
    return True


async def async_remove_entry(hass: HomeAssistant, entry: PetConfigEntry) -> None:
    """Delete the pet's save file when the integration is removed. Backups of a
    damaged one (.damaged.*) are the owner's to delete: its repair named them."""
    for key in ("missing_entities", "world_not_ready", "save_damaged"):
        ir.async_delete_issue(hass, DOMAIN, f"{key}_{entry.entry_id}")
    persistent_notification.async_dismiss(hass, f"{DOMAIN}_{entry.entry_id}_welcome")
    if DOMAIN in hass.data:
        channel.gone(hass, entry.entry_id)
        # No card opens on it any more (favourite §5.2). Best effort: a stale id
        # is ignored on read anyway, and the people store may not be there.
        people: People | None = hass.data[DOMAIN].get("people")
        if people is not None and people.drop_open_on(entry.entry_id):
            await people.async_save_now()
        if people is not None:
            await turns.async_settle(hass)  # two pets left: both up
    _refresh_recalls(hass)
    # Memory allowed on no pet left (this one gone): everyone's is erased, as an
    # options save turning it off would (memory plan section 5, FM Q-C).
    await async_erase_unless_allowed(hass, entry.entry_id)
    await PetStore(hass, STORE_VERSION, f"{DOMAIN}.{entry.entry_id}").async_remove()
    if (people := hass.data.get(DOMAIN, {}).get("people")) and people.pending_erasure(
        entry.entry_id
    ):
        for user in people.pending_erasure(entry.entry_id):
            people.finish_erasure(entry.entry_id, user)
        await people.async_save_now()
