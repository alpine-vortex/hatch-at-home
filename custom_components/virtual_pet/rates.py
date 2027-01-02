"""Every tunable number for the pet, in one place.

Rates are *per hour* and are applied over the real time that has passed, so
changing the tick interval never changes how fast the pet lives. Stats run
0-100. Hunger is a fullness meter: 100 is stuffed, 0 is starving.
"""

from __future__ import annotations

# --- Clock -----------------------------------------------------------------

TICK_MINUTES = 5  # how often the coordinator advances the pet
MAX_STEP_SECONDS = 300  # the simulation never takes a bigger bite than this
# A gap longer than this while HA is running (the clock jumped: an NTP sync,
# a resumed VM) is frozen like downtime instead of lived through. Restart
# downtime is always frozen entirely, so it needs no cap.
MAX_LIVE_GAP_MINUTES = 30
NAP_INTO_NIGHT_MINUTES = 60  # a nap this close to bedtime lasts the night
# Seconds. The pet's and the people's stores save this long after a change; the
# Store also writes once more on shutdown, so only a crash loses up to this much.
SAVE_DELAY = 60
# Seconds. Each new change pushes the Store's delayed write back, so a sensor that
# changes every few seconds would put it off until shutdown: a store that has
# waited this long is written at once (saving.CappedSave).
SAVE_MAX_DELAY = 300

# --- Decay while awake (per hour) ----------------------------------------

HUNGER_DECAY = 5.0  # full to calling in ~15 h
HAPPINESS_DECAY = 4.0
ENERGY_DECAY = 5.0
DISCIPLINE_DECAY = 0.25  # per awake hour: habits fade unless reminded (~4 a day)

# --- Each pet's own rhythm (model.day_rhythm) --------------------------------

# Two pets with the same rates, wake time and care called, woke and dozed off in
# the same tick for ever. Each day, each pet's hunger and happiness drain up to
# this much slower than the rates here (a new amount each day, so which pet asks
# first changes too). Never faster, and not energy: balance_sim.py's bands
# (2026-12-14, 30 seeds) hold anywhere in 0.9-1.0 on hunger and happiness, but a
# pet 5-10% faster on any need misses them (a missed supper reaches the health
# floor, a weekend player's pet leaves the healthy weight), and so does slower
# energy with slower hunger (a responder's pet gets heavy).
PACE_SPREAD = 0.10
# And its day runs up to this many minutes behind the house's, a new amount each
# day: it wakes that long after the wake time, and dozes off that much later when
# nobody puts it to bed. This is what parts two pets' mornings and energy (a night
# tops both up to full). The bands hold with a lag of 30 or 40; at 60 a missed
# supper reaches the health floor.
LAG_MAX_MINUTES = 30
# A pet's lean (its character's hunger_lean and happiness_lean, -1 to 1, for
# life) tilts each day's pace inside the range above: the draw's distance from
# the rates is raised to 2 ** (lean * PACE_LEAN), so a lean of 1 drains nearer
# the rates (hungry or bored sooner) and -1 nearer the slow end. Any day can
# still go either way; over a week one pet tends to ask first.
PACE_LEAN = 1.0

# --- Each pet's own character (model.character_for) -------------------------

# Fixed for a pet's life (each generation its own), so two pets, even of one
# kind, sound, move and talk a little differently. Voice and pace only: no
# balance effect.
VOICE_SEMITONES = 2.0  # its babble this much higher or lower than its kind's
TALK_PACE_SPREAD = 0.12  # it types and babbles this much faster or slower
IDLE_PACE_SPREAD = 0.15  # its idle moves come this much more or less often
# A house moment (the sunset, the TV, the washer) reaches its card up to this
# late, after the house's own 10 s debounce; only its words and cue wait, the
# house and the bus hear it at once (card _liveMoment).
NOTICE_MAX_SECONDS = 40
# Now and then it lets a quiet moment pass unremarked (the sun, the TV, the
# weather): this share of them, its own between the two.
SHRUG_CHANCE = (0.05, 0.25)

# --- While asleep (per hour) ----------------------------------------------

ASLEEP_HUNGER_FACTOR = 0.4  # hunger drains at 40% speed overnight
ASLEEP_HAPPINESS_FACTOR = 0.0  # dreams are neutral
ENERGY_REGEN_ASLEEP = 12.0  # an 8 h night refills ~96 energy
NAP_WAKE_ENERGY = 95.0  # a daytime nap ends here

# --- Health (per hour) ----------------------------------------------------

HEALTH_REGEN = 1.0  # when fed, clean and well
HEALTH_STARVING = -3.0  # while hunger is 0
HEALTH_PER_OLD_POOP = -1.0  # each poop older than POOP_OLD_MINUTES
HEALTH_SICK = -2.0
HAPPINESS_SICK = -1.0
HEALTH_FLOOR = 1.0  # the pet never dies by default
HEALTHY_HUNGER_MIN = 30.0  # regen needs at least this much in the tummy

# --- Care actions -----------------------------------------------------------

FEED_HUNGER = 35.0  # ordinary portion, also the sitter's meal
FEED_LARGE = 65.0  # a hungry pet can eat more, up to FEED_FULL_AT
WEIGHT_PER_FOOD = 0.14  # per point actually eaten at a player meal
FEED_FULL_AT = 95.0  # refuses a meal above this
SNACK_HUNGER = 10.0
SNACK_HAPPINESS = 15.0
SNACK_HEALTH = -2.0
SNACK_POOP_CHANCE = 0.3
PLAY_HAPPINESS = 20.0
PLAY_ENERGY = -10.0
PLAY_HUNGER = -5.0
PLAY_MIN_ENERGY = 15.0
MEDICINE_HEALTH = 25.0
MEDICINE_HAPPINESS = -5.0  # it tastes bad
# Praise can't be farmed (Wave 0 PR 0e; balance_sim's praise_bot and praise
# spam): inside one window each press gives less, then nothing; after the
# day's first PRAISE_FULL_PER_DAY presses that gave any, the tired gain from a
# window's first press only.
PRAISE_WINDOW_GAINS = (8.0, 4.0, 2.0)  # happiness, press by press in a window
PRAISE_COOLDOWN_MINUTES = 30  # a praise window
PRAISE_FULL_PER_DAY = 3
PRAISE_TIRED_HAPPINESS = 1.0
# Discipline from praise only after care that met a need, once per action
# (balance_sim's careful vs responder_praise; PR 0e).
PRAISE_DISCIPLINE = 2.0
PRAISE_AFTER_CARE_MINUTES = 10
SCOLD_DISCIPLINE = 25.0  # scolding a fake call
SCOLD_UNFAIR_HAPPINESS = -10.0  # scolding for nothing
PRAISE_WHINING_DISCIPLINE = -10.0  # praising a fake call
WAKE_IN_NIGHT_HAPPINESS = -5.0  # turning lights-out off during sleep hours

# --- Weight (0-100; a healthy pet stays in the middle band) ----------------
# Meals scale to the appetite they fill; snacks tip it up, play and
# games bring it down.

WEIGHT_START = 50.0
WEIGHT_FEED = 4.75
WEIGHT_SNACK = 6.0
WEIGHT_PLAY = -3.0
WEIGHT_GAME = -3.0
WEIGHT_CHORE_TREAT = 2.0
WEIGHT_BURN = 0.5  # per awake hour
# Above 50 the burn grows with weight: burn x (1 + WEIGHT_RESTORE x (weight - 50)).
# Without it weight is an open integrator and a small change in burn or feed
# moves a fortnight's result by tens of points.
WEIGHT_RESTORE = 0.1
WEIGHT_STARVING = -1.0  # per hour while hunger is 0
WEIGHT_HEAVY_ABOVE = 75.0  # heavy: no health regen, and a risk of getting sick
WEIGHT_LIGHT_BELOW = 25.0  # light: no health regen until it's fed up again
WEIGHT_HEAVY_SICK_HAZARD = 0.02  # chance per hour of getting sick while heavy

# --- Games (the card's play button) -------------------------------------------

GAME_ROUNDS = 5
GAME_WIN_AT = 3  # right guesses out of GAME_ROUNDS
GAME_WIN_HAPPINESS = 30.0  # left/right is luck: a game pays at least like Play
# Higher or Lower is mostly skill (a good player wins ~92% of games), so a win
# pays just over plain play, so its expected payout (0.92 x 21 + 0.08 x 12 =
# 20.3) is not below Play's 20; at 30 it would be the best happiness button.
SKILL_GAME_WIN_HAPPINESS = 21.0
GAME_LOSE_HAPPINESS = 12.0
# Berry dig, the slower game: win at this many berries banked. Best play wins
# about 76% (tests/test_dig.py simulates it), so a win pays a little more
# than Higher or Lower: 0.764 * 23 + 0.236 * 12 = 20.4, at least Play's 20.
DIG_WIN_AT = 5
DIG_WIN_HAPPINESS = 23.0
GAME_IDLE_MINUTES = 3  # an unfinished game is dropped after this
OPENING_KEEP_MINUTES = 30  # a dropped Higher or Lower opening is shown again
# Hop of the Day (hop.py; plan 2026-11-02-hop-of-the-day): a settle's move
# list is capped; the generator draws at most HOP_CANDIDATES boards before the
# hand-made fallback stands in, and drops one whose solve passes HOP_STATE_CAP
# states (the hint's search, ship 5, has the same cap).
HOP_MAX_MOVES = 200
# The day's first win pays the dig's 23 (once a day, so it can't be farmed);
# the day's first tidy also pays one find of the pet's world.
HOP_WIN_HAPPINESS = 23.0
# Crate push (crate_push.py; plan 2026-11-08-crate-push §5): every solved round pays by its level and costs
# a finished game, like any game; the energy it costs is what limits the rounds. The player-trait bonus is
# on top, so the hardest level stays at the 30 the left/right game pays (nothing should beat it, above).
CRATE_PUSH_WIN_HAPPINESS = {"easy": 14.0, "normal": 20.0, "hard": 26.0}
HOP_CANDIDATES = 60
HOP_STATE_CAP = 100_000

# --- Chores: a done to-do item earns the pet a treat --------------------------

CHORE_TREAT_HUNGER = 10.0
CHORE_TREAT_HAPPINESS = 10.0
CHORE_TREATS_PER_DAY = 5
CHORE_TREATS_WAITING = CHORE_TREATS_PER_DAY  # all kept while it sleeps or rests

# --- Poop -------------------------------------------------------------------

DIGEST_MINUTES = 120  # a meal comes out about this long after eating
DIGEST_JITTER_MINUTES = 30
MAX_POOPS = 3
# A poop's clock stops while the pet sleeps (model._poops_sleep). The pet still
# asks at 8 h, but a cleaning call stays open for POOP_REPLY_MINUTES, so a person
# who looks in twice a day (08:00 and 20:00, 07:00 and 20:00) finds it open and
# is not scored a miss (scripts/care_rhythm_sim.py).
POOP_CALL_MINUTES = 480  # the pet complains once a poop has sat this long
POOP_REPLY_MINUTES = (
    240  # the first cleaning call stays open this long (others: CALL_WINDOW_MINUTES)
)
POOP_OLD_MINUTES = 660  # older poop hurts health and risks sickness
POOP_SICK_HAZARD = 0.08  # chance per hour, per old poop, of getting sick

# --- Calls ------------------------------------------------------------------

CALL_WINDOW_MINUTES = 20
RESUME_MIN_MINUTES = 10  # a call paused by sleep has at least this long on waking
# A missed need still unmet asks again this long after the miss, at most once
# per this long per pet (balance_sim.py: responder_miss1 stays healthy).
RECALL_HOURS = 4.0
# On the phones, this many re-calls with nobody caring for a pet of theirs in
# between, then one at most this often. The card and the model keep asking as before.
RECALL_PATIENCE = 2
RECALL_SLOW_HOURS = 20.0  # re-calls come in steps of 4 h: this lands once a day
# reason: (calls below, re-arms above)
CALL_THRESHOLDS: dict[str, tuple[float, float]] = {
    "hunger": (25.0, 40.0),
    "happiness": (25.0, 40.0),
    "energy": (20.0, 40.0),
}
# Resting (plan favourite-resting §3.3): entering refills hunger, happiness
# and energy to at least this, above every call level and its re-arm.
REST_FLOOR = 55.0
# Entering rest refills (and settles a call and the misses) at most once in this
# many hours (owner 2026-11-02, R1-1); a rest inside it only pauses.
REST_REFILL_HOURS = 12
FAKE_CALL_RATE = 0.12  # fake calls per awake hour while everything is fine
FAKE_CALL_MIN_HAPPINESS = 60.0
LONELY_CALL_RATE = 0.1  # "a bit lonely" calls per awake hour at happiness 25-40
# Discipline makes whining rarer: at 100 it whines this much less often.
FAKE_CALL_DISCIPLINE_DAMPING = 0.75

# --- Sickness ---------------------------------------------------------------

SICK_BELOW_HEALTH = 25.0
SICK_MISSES = 4  # this many care misses in a day makes the pet sick
SICK_MISS_WINDOW_HOURS = 24

# --- Sleep ------------------------------------------------------------------

DEFAULT_BEDTIME = "23:00"
DEFAULT_WAKE_TIME = "07:00"
DROWSY_BEFORE_BED_MINUTES = 30
FALL_ASLEEP_ANYWAY_MINUTES = 60  # left up past bedtime, it dozes off itself
COLLAPSE_ENERGY = 0.0  # at or below this, it falls asleep where it is

# --- Mood -------------------------------------------------------------------

HUNGRY_BELOW = 35.0
SLEEPY_BELOW = 30.0
BORED_BELOW = 35.0
EXCITED_MINUTES = 15  # play, praise or a snack keeps it excited this long

# --- Life stages (hours of age, aging pauses while resting) -----------------

STAGE_STARTS: list[tuple[str, float]] = [
    ("egg", 0.0),
    ("baby", 0.5),
    ("child", 24.0),
    ("teen", 120.0),
    ("adult", 336.0),  # about two weeks
]
# The card's tricks (E8 LS-a): one a month from the adult's start, this many (F7 asks
# "should I learn a new trick?" only while one is left).
TRICKS_COUNT = 3

# --- Shell finishes: the device's plastic, per pet ------------------------

# Every finish the card draws (its FINISHES, in the same order; the bench keeps
# a third copy). A pet's shell is one of these, or None for its world's own.
SHELL_FINISHES: tuple[str, ...] = (
    "woodland", "aqua", "grove", "celestial", "dune", "clear", "glitter", "glow",
    "speckle", "stripes", "hearts", "stars", "gingham", "dots", "camo", "waves",
    "scales", "leaves", "paws", "constellation", "rainbow", "twotone", "sunset",
    "smoke",
)  # fmt: skip
# The show-offs are earned: open once the pet has reached this stage (and kept
# after). Every other finish is open from the egg.
SHELL_UNLOCKS: dict[str, str] = {
    "glitter": "teen",
    "glow": "teen",
    "smoke": "teen",
    "sunset": "teen",
    "constellation": "teen",
    "stars": "teen",
}

# --- Upbringing: decided on reaching adulthood, kept for life ---------------

# score = care weight x care + the rest x discipline averaged hour by hour;
# care = (1 - miss share) x wellbeing + miss share x (100 - cost x counted
# misses). Wellbeing: the share of waking hours not sick with every meter at
# UPBRINGING_WELL_MIN or more. Tuned with balance_sim --check (PR 0e).
UPBRINGING_CARE_WEIGHT = 0.75
UPBRINGING_MISS_SHARE = 0.2
UPBRINGING_MISS_COST = 2.0  # care points per counted miss
UPBRINGING_WELL_MIN = 10.0
MISSES_COUNTED_PER_DAY = 2  # a local day's misses past this cost nothing more
# Highest first: the first grade whose score the pet reaches.
UPBRINGING_GRADES: list[tuple[str, float]] = [
    ("devoted", 80.0),
    ("steady", 50.0),
    ("scrappy", 0.0),
]
DEVOTED_DECAY_FACTOR = 0.8  # a devoted adult gets hungry and bored more slowly
SCRAPPY_WHINE_FACTOR = 1.5  # a scrappy adult whines more (it never hurts it)

# --- Log --------------------------------------------------------------------

CARE_LOG_SIZE = 20

# --- The sitter (plan 2026-11-04-sitter-visits §3.2, §3.6) ------------------
# Nobody home for HOME_AWAY_AFTER_HOURS: a sitter looks after the pet. Its
# needs decay as normal; the sitter's round tops them up at set times. Tuned on
# the real model by dev/sitter_sim.py (plan §3.2a); re-run it when one changes.

SITTER_ROUNDS_HOURS = (1.0, 5.0, 9.0, 13.0)  # after wake time, on the wall clock
SITTER_SUPPER_BEFORE_BED_HOURS = 1.0  # the last round never later than this
SITTER_FEED_BELOW = 65.0  # a round feeds a pet hungrier than this
SITTER_SUPPER_BELOW = 80.0  # the last round's: so it isn't hungry at wake
SITTER_PLAY_BELOW = 65.0  # a round plays (at PLAY_MIN_ENERGY or more)
SITTER_PLAY_ENERGY = -5.0  # a gentle play: its own costs, not PLAY_*
SITTER_PLAY_HUNGER = -2.5
SITTER_PLAY_WEIGHT = -1.5
SITTER_LOG_ROWS = 8  # the sitter's rows the care log keeps, at most

# --- Home influences (phase 3). Bonuses only; the house never drains. -------

HOME_BONUS_CAP = 3.0  # per hour, per stat, all home signals combined
HOME_SUN_HAPPINESS = 1.0
HOME_SNOW_HAPPINESS = 1.5
HOME_MUSIC_HAPPINESS = 1.5
HOME_TV_HAPPINESS = 0.5
HOME_SUNNY_SOLAR = 300.0  # W/m² from a weather station means proper sun
HOME_COMFORT_LOW_C = 18.0  # below: shivers, asks for a blanket
HOME_COMFORT_HIGH_C = 26.5  # above: sweats, asks for a fan
HOME_BRIGHT_LEVEL = 0.5  # a room light at half brightness or more, at night
HOME_BRIGHT_LUX_AT_NIGHT = 100.0
HOME_DIM_LEVEL = 0.35  # evening lights this low feel cozy
HOME_BAD_AQI = 100.0
HOME_MOON_HAPPINESS = 1.0  # awake under a full moon
HOME_FULL_MOON_ILLUMINATION = 0.97  # lit fraction that counts as full
HOME_NEW_MOON_ILLUMINATION = 0.03
# --- Generations (phase 4) ---------------------------------------------------

LAY_EGG_AFTER_ADULT_HOURS = 7 * 24.0  # the owner may let it lay an egg after this

# --- Traits (phase 4): learned from the house, kept for life. Bonuses only. ---

TRAIT_NIGHT_OWL_HOURS = 10.0  # awake inside sleep hours
TRAIT_MUSIC_LOVER_HOURS = 12.0  # awake with music playing
TRAIT_HOMEBODY_SHARE = 0.75  # of awake time with someone home...
TRAIT_HOMEBODY_MIN_AWAKE_HOURS = 48.0  # ...over at least this much awake time
TRAIT_HAPPINESS = 0.5  # per hour: a night owl up late, a homebody with company
NIGHT_OWL_STAY_UP_FACTOR = 2.0  # stays up this much longer before dozing off
# Hours awake under a house flag that teach the other traits.
TRAIT_FLAG_HOURS: dict[str, tuple[str, float]] = {
    "sun_lover": ("sunny", 20.0),
    "fireside": ("fireside", 10.0),
    "moon_child": ("full_moon", 3.0),  # a full moon only lasts a night or two
    "storm_watcher": ("rainy", 15.0),
    "couch_potato": ("watching_tv", 12.0),
    "social_butterfly": ("greeting", 2.5),  # about 15 arrivals of 10 minutes
    "snow_child": ("snowy", 6.0),
    "breeze_rider": ("windy", 10.0),
    "fog_wanderer": ("foggy", 8.0),
    "thunder_heart": ("storm", 2.0),  # thunder is rare: a couple of hours of it
}
# Traits counted in events rather than hours.
TRAIT_EARLY_BIRD_MORNINGS = 7  # mornings the house stirred soon after wake time
TRAIT_EARLY_BIRD_WINDOW_MINUTES = 60  # "soon": the first stir within this of wake time
TRAIT_HELPER_CHORES = 10  # chore treats handed over
TRAIT_PLAYER_GAMES = 15  # games played to the end (a dropped one does not count)
EARLY_BIRD_MORNING_MINUTES = 120  # an early bird is happier this long after wake time
HELPER_TREAT_HAPPINESS = 4.0  # a helper's extra per chore treat (at ★)
PLAYER_WIN_HAPPINESS = 4.0  # a player's extra per won game (at ★)
# A pet keeps at most this many traits for life; an inherited one counts.
TRAIT_CAP = 4
# Temperament: rolled at hatching, a factor on each trait's threshold, so pets in
# the same house don't all learn the same traits first.
TEMPERAMENT_RANGE = (0.6, 1.6)
# Effects grow with the level (★ to ★★★): an inherited trait the pet also learns
# for itself goes up one level.
TRAIT_MAX_LEVEL = 3
TRAIT_LEVEL_SCALE = {1: 1.0, 2: 1.5, 3: 2.0}

HOME_BEDTIME_WINDOW_MINUTES = 60  # dark-and-quiet works this long before bedtime
HOME_QUIET_MINUTES = 10  # no motion for this long counts as quiet
HOME_HOLD_MINUTES = 10  # an unavailable sensor keeps its last value this long
HOME_DEBOUNCE_SECONDS = 10.0
# A watched entity's change wakes the pet only if it changes what the pet reads
# (watcher.Signature): a band the pet uses (dark or bright, sunny, comfy) or a
# reading that moved at least this share of itself, and at least the floor below.
# Anything smaller waits for the next tick (TICK_MINUTES).
HOME_REACT_SHARE = 0.25
HOME_REACT_LUX = 5.0
HOME_REACT_SOLAR = 25.0  # W/m²
HOME_REACT_AQI = 10.0
HOME_REACT_RAIN = 0.5  # in the gauge's unit; any rain at all is a band of its own
HOME_REACT_KMH = 5.0
HOME_REACT_INDOOR_C = 0.5  # no share: a fixed step
HOME_REACT_OUTDOOR_C = 1.0  # no share
HOME_REACT_LIGHT = 0.1  # a room light's brightness, 0-1; no share
HOME_REACT_MOON = 0.02  # the lit fraction, 0-1; no share
HOME_GREETING_MINUTES = 10
HOME_DOORBELL_COOLDOWN_MINUTES = 30  # between doorbell moments, one per pet (memory)
HOME_DOORBELL_FRESH_SECONDS = 60  # a press older than this was not just now
HOME_MEDIA_COOLDOWN_MINUTES = 20  # between comments on what's on TV or playing
NEWS_COOLDOWN_MINUTES = 30  # between bits of news shared with virtual_pet.share_news
NEWS_HEADLINE_MAX = 60  # characters, so the bubble leaves the pet in view
NEWS_TOPIC_MAX = 20
# virtual_pet.react (ha-signals H8): each category's own wait, so a washer and a
# dishwasher finishing minutes apart are both said, and a short gap across all of
# them so two bubbles never stack. A dropped call starts neither.
REACT_COOLDOWN_MINUTES = 10
REACT_GAP_SECONDS = 20
REACT_TEXT_MAX = 40  # a custom line is speech: the bubble's line, not news's 60
HOUSE_MOMENTS_KEPT = 3  # at most this many house moments in the public list
HOME_GREETING_COOLDOWN_MINUTES = 30  # GPS jitter shouldn't cause repeat greetings
# Weather the pet remarks on (cosmetic). Wind from the weather entity's speed,
# for providers that seldom report the "windy" condition.
HOME_WINDY_KMH = 30.0  # sustained, about Beaufort 5
HOME_GUSTY_KMH = 50.0
HOME_WEATHER_GAP_MINUTES = 20  # between any two weather remarks (absorbs showers)
HOME_WEATHER_COOLDOWN_MINUTES = 90  # before the same remark again
HOME_SUN_OUT_AFTER_HOURS = 2.0  # of daytime cloud before "the sun came out!"
HOME_HOT_DAY_C = 30.0  # outdoors, now or the forecast high
HOME_COLD_SNAP_C = -10.0  # outdoors, now or the forecast low
HOME_COLD_DAY_HIGH_C = 0.0  # a forecast high this low is a cold day too
HOME_FORECAST_SWING_C = 8.0  # a high this far from the day before is worth a word
HOME_FORECAST_REFRESH_MINUTES = 60
HOME_FORECAST_DELAY_MINUTES = 3  # after good morning, so the two don't collide
HOME_FORECAST_EVENING_HOURS = 3.0  # tomorrow's forecast, this long before bedtime
HOME_AWAY_AFTER_HOURS = 2.0  # empty this long: the sitter comes

# Answering a request
BLANKET_HAPPINESS = 10.0
FAN_HAPPINESS = 8.0
COMFORT_MINUTES = 120  # cozy (blanket) or cool (fan) lasts this long
HOUSE_ANSWERS_PER_DAY = (
    2  # the house turning heating or cooling on for the pet, a local day
)
ROBOT_MOMENTS_PER_DAY = 3  # a robot vacuum starting a run, a local day (memory)
APPLIANCE_COOLDOWN_MINUTES = 60  # one "done" an hour per appliance (memory)
APPLIANCE_RUN_MINUTES = 10  # a binary "on" or a power draw this long is a cycle
APPLIANCE_IDLE_MINUTES = 3  # at or under the watts this long: the cycle is over
APPLIANCE_WATTS = 5.0  # the default draw at or under which it isn't running (W)
COMFORT_HAPPINESS = 1.0  # per hour while cozy or cool
HOME_FIRE_HAPPINESS = 1.0  # a lit fireplace (counts toward the cap)

# Daily check-ins: a wish a day, and a dream in the morning (cosmetic but for
# the small happiness a granted wish gives).
WISH_HAPPINESS = 8.0  # once, when the day's wish comes true
WISH_SNACK_AFTER_HOUR = 12  # "a snack after lunch": local hour from which it counts
WISH_SAY_HI_AFTER_HOUR = 12  # "come say hi this afternoon"
WISH_FOR_CHANCE = 0.35  # a person's wish is aimed at a close friend
DREAM_SEEDS_KEPT = 12  # the day's moments a dream can be about
DREAM_SEED_HOURS = 30.0  # older seeds are forgotten
# A dream about one of its own finds (daily-variety 6): one morning in this many, by the
# day (finds come about 2.4 a day, so a find seed would otherwise win most mornings).
FIND_DREAM_EVERY_DAYS = 3
DREAM_PLAIN_CHANCE = (
    1.0  # with nothing to dream about: a plain dream (fresh-moment 6: every morning)
)
# World visitors (docs/plan-2026-11-01-visitors-v2.md §1): the server's day plan.
VISIT_CYCLE_DAYS = 7  # a visit on VISIT_DAYS of every VISIT_CYCLE_DAYS
VISIT_DAYS = 4
VISIT_HOURS = 3  # the window's length

# The social meter (top10 §6): a level 0-10 (five hearts, in halves) over a rolling
# SOCIAL_DAYS of the pet's own social life. A visitor someone greeted (looked in
# during its window, the pet awake) is worth SOCIAL_VISITOR halves, or
# SOCIAL_VISITOR_SOLO for a pet with no link all week (four good days still fill
# it); each neighbour
# met over the infrared link, SOCIAL_LINK a day. Display only: it changes nothing.
SOCIAL_DAYS = 7
SOCIAL_MAX = 10
SOCIAL_VISITOR = 2
SOCIAL_VISITOR_SOLO = 3
SOCIAL_LINK = 1
VISIT_DAY_STARTS = (9, 15)  # a day visitor's window starts in this hour range (local)
VISIT_NIGHT_STARTS = (19, 20)  # a night visitor's
VISIT_REPLAY_HOURS = 36  # allow the rest of this night and the following night
VISIT_LEAVES_FIND = 0.33  # a visitor leaves a find when its window ends
# The snail after rain (daily-variety 7b): when the house's rain stops in the day
# visitors' hours (VISIT_DAY_STARTS' first hour to its last start + VISIT_HOURS), a
# window this long, at most one a local day.
AFTER_RAIN_HOURS = 2
# Finds and the basket (plan visitors v2 §2-§3).
FIND_EVERY_HOURS = (3.0, 5.0)  # between rolls: about 4 h, jittered ±1 h
FIND_CHANCE = 0.6  # a roll finds something (about 2.4 finds on a normal day)
FIND_MET_WEIGHT = 0.5  # a find already in the collection: less likely, never 0
FIND_MISSING_WEIGHT = 1  # a condition true only for want of a signal (R5)
FIND_NIGHT_HOURS = (20, 6)  # finds and the card scene: 20:00-06:00 local without sun
FIND_FULL_MOON_DAYS = 1.5  # finds: full within 1.5 days of mid-cycle (3 nights)
BASKET_SIZE = 3  # finds waiting; more go straight to the collection
# Gifts (plan visitors v2 §5): per person, private, for a friend at
# BOND_FRIEND_LEVEL or more, on their own clock, never ranked.
GIFT_EVERY_DAYS = (6.0, 8.0)  # between gifts, calendar days, jittered
GIFT_ONLY_CHANCE = 1 / 6  # the world's gift-only find, until they have it
GIFT_HAD_WEIGHT = 0.2  # a find this person was already given
GIFT_COMMON_WEIGHT = 10  # a find at this basket weight or more is common: as is
GIFT_RARE_FACTOR = 2  # any rarer find (below it, retuned weights too) counts double
FAVOURITE_SNACK_CHANCE = 0.4  # a snack is its favourite (said at most once a day)

# A bond with each person (HA user). Points never go down. A typical day (a
# visit, a few care actions, a game) earns about 8.
BOND_VISIT_POINTS = 2  # the first look of the day
BOND_CARE_POINTS = 1
BOND_GAME_POINTS = 2
BOND_WISH_POINTS = 3  # granted the day's wish
BOND_DAILY_LIMIT = 8  # care and games, per person per day
# Points needed for levels 1-10: a week to level 5, about a month to level 10.
BOND_LEVELS = (0, 4, 10, 20, 34, 52, 75, 105, 145, 200)
BOND_NICKNAME_LEVEL = 4  # it picks a nickname for them
BOND_FAVOURITE_LEVEL = 6  # it picks its favourite of their games
BOND_PHOTO_LEVEL = 10  # best friends: it makes them a photo, once a generation
BOND_FRIEND_LEVEL = 3  # close enough to cheer when they come home, or wish on them
BOND_VISIT_EVERY_MINUTES = 60  # the card's visit call, per person (in memory)
FRIEND_HOME_EVERY_MINUTES = 30  # the cheer when a friend arrives, per person
TUCK_IN_EVENING_HOUR = 18  # lights out by hand from here (to 3 am) is tucking in
TUCK_IN_THANKS_HOURS = (4.0, 18.0)  # "you tucked me in last night", this long after

# "My day" (opt-in per person, wellbeing.py): what the pet notices, by bond level.
MY_DAY_STEPS_LEVEL = 2
MY_DAY_STEPS = 10000  # a milestone day
MY_DAY_USUAL_LEVEL = 4
MY_DAY_USUAL_DAYS = 14  # "usual": their median over this many days
MY_DAY_USUAL_MIN_DAYS = 5  # fewer days than this: no "usual" yet
MY_DAY_USUAL_MIN_STEPS = 1000  # a usual this low says nothing
MY_DAY_MORE = 1.3  # "more than usual": this many times their usual
MY_DAY_MORE_MIN_STEPS = 1500  # and at least this many steps more
MY_DAY_ACTIVE_LEVEL = 5  # a bike ride, a run, lots of stairs
MY_DAY_STAIRS = 10  # floors
MY_DAY_BEST_LEVEL = 7
MY_DAY_BEST_DAYS = 30  # "your most active day in weeks"
MY_DAY_BEST_MIN_DAYS = 7
MY_DAY_BEST_MIN_STEPS = 5000
MY_DAY_WEATHER_WALK_STEPS = 5000  # out in the rain or snow, without a usual
MY_DAY_SLEEP_LEVEL = 8
MY_DAY_RESTED_HOURS = 7.0  # and at least their usual

# Bond connections (people.py): what the pets know about each person, shared.
NOTES_PER_VISIT = 2  # private lines said at one look; the rest wait
LOOK_LINES = 3  # lines at one look, the card's own and the notes together
PEOPLE_WEATHER_DAYS = 4  # days of the house's weather kept
SEASON_TROPICS_LATITUDE = 23.5  # nearer the equator: no season talk
SEASON_START_DAYS = 3  # a season's first days: said in these or not at all (H7)
HOME_WARM_FIRST_C = 20.0  # outdoors at or above: the year's first warm day (E12)
ASK_LEVEL = 2  # questions ("how was your day?") from this bond level
ASK_MORNING_FROM = 5  # "did you sleep well?" from this hour to noon
ASK_LIKES_LEVEL = 3  # "what's your favourite weather?", then season
# One-time questions (favourite weather and season, your birthday, its
# catchphrase): in the later slot, in this window, a few days apart.
ASK_LIKES_FROM, ASK_LIKES_UNTIL = 11, 20
ASK_LIKES_TRIES = 2  # an unanswered one-time question: asked once more...
ASK_LIKES_AGAIN_DAYS = 14  # ...this many days later, then never
ASK_ONCE_GAP_DAYS = 3  # days between one person's one-time questions
BIRTHDAY_ASK_LEVEL = 4  # "when's your birthday?"
# The memory ask (memory plan M1b): "can i remember what you tell me?", after the
# birthday, once. Chosen on at most MEMORY_ASK_CHOSEN days in any ASK_LIKES_AGAIN_DAYS
# with no "shown" from the card (an old card never sends one, M1 S3; FM Q5), so it
# can't hold the later slot every day; then tried again.
MEMORY_ASK_LEVEL = 4
MEMORY_ASK_CHOSEN = 3
MEMORY_CHOSEN_KEPT = 7  # memory_chosen_days' length on disk (the loader's bound)
# The memory doors (plan section 6, "Door timing"; the hours went with plan deeds M2:
# a door is said at any waking look). Door 2 the day after a great day; doors 1 and 3
# on their day or up to MEMORY_DOOR_WAIT_DAYS later; doors 4, 5 and 12 at most once a week.
MEMORY_DOOR_WAIT_DAYS = 2
# The latest mood answer (deeds plan M3): one entry in a person's memory, dropped
# after this many days; a morning's sleep answer gets its line from this hour.
MOOD_KEEP_DAYS = 2
MOOD_EVENING_FROM = 18
MEMORY_DOOR_GAP_DAYS = 7
# Door 10 (memory plan M2): a weekday pattern said at most once in this many days, one
# spacing across every pattern (FM s2782 Q5).
MEMORY_DOOR10_GAP_DAYS = 28
# ... and only while the pattern's latest entry on its weekday is at most 8 weeks old
# (FM s2784 Q2): a season of lessons that ended stops being remarked on.
MEMORY_DOOR10_STALE_DAYS = 56
# Deeds (docs/plan-2026-12-23-deeds-and-memory.md): what a person did, said to them
# later. Kept on their bond with this pet.
DEEDS_CAP = 12  # a bond's deeds, oldest out
DEED_WAIT_DAYS = 3  # an unsaid deed waits this many days for a look, then goes
DEED_KEEP_DAYS = 30  # a said one is kept this long
DEEDS_PER_DAY = 2  # deed lines one person hears from one pet in a day
DEED_LATER_HOURS = 3.0  # the same day, a deed is said only this long after it
# A deed that could come every day is kept only this many days after the last of its
# kind and thing, so its line stays worth hearing (a granted wish, a tidy board).
DEED_GAP_DAYS = {
    "wish": 4,
    "tidy": 7,
    "ritual": 14,
    "answered": 4,
    "outing": 4,
    "flop": 7,
}
# Rituals (the plan's D5): a run is days in a row a person did one thing with this pet
# (a tuck, a meal, the day's board); its line comes at these lengths. A run that ends
# says nothing.
RITUAL_RUNS = (3, 7)
# The part of the day a person usually looks in: of their last RITUAL_LOOK_DAYS days
# with a look, RITUAL_PART_SHARE in one part. "my morning person" at most every
# RITUAL_PART_EVERY_DAYS, "you're early today" at most every RITUAL_EARLY_EVERY_DAYS.
RITUAL_LOOK_DAYS = 14
RITUAL_PART_SHARE = 10
RITUAL_PART_EVERY_DAYS = 28
RITUAL_EARLY_EVERY_DAYS = 7
DEED_MILESTONES = (10, 25, 50, 100)  # a person's finished games with one pet
CATCHPHRASE_LEVEL = 7  # "what should I say at the end of things?"
BIRTHDAY_QUIET_BELOW = 30.0  # happiness: below it, a quiet "happy birthday ♥"
BIRTHDAY_LINE_LEASE_SECONDS = 12
BIRTHDAY_PUSH_RETRY_SECONDS = 5 * 60
ASK_DAY_FROM = 16  # "how was your day?" on its rotation day
ASK_FALLBACK_DAYS = 4  # of 7 days, how_day may stand in for a kind not askable now
ASK_DREAM_BEFORE_BED_MINUTES = 240  # "what should I dream about?"
ASK_GUESS_FROM = 17  # "rain or sun tomorrow?"
GUESS_FROM_HOUR = 18  # the guessed day is judged from here, or the day after
JUST_HOME_HOURS = 2.0  # "how was your day?" after coming home, within this
ZONE_REMEMBER_HOURS = 8.0  # "back from the gym! so strong!" if home within this
ZONE_LEVEL = 3
HOME_COLD_C = 5.0  # coming home: "brr, it looks cold out there!"
HOME_HOT_C = 28.0  # coming home: "you must be thirsty!"
SENDOFF_LEVEL = 3
SENDOFF_HOURS = (6, 12)  # mornings only
EVENING_NOTE_MINUTES = 60  # the evening note: in the hour before bedtime
EVENING_NOTE_SPREAD = 40  # ...from its own minute of it, a new one each day
SENDOFF_PER_WEEK = 3
ALARM_LEVEL = 3
ALARM_EVENING_FROM = 19
ALARM_USUAL_MIN = 5  # alarms seen before there's a "usual"
ALARM_KEPT = 10
ALARM_EARLY_MINUTES = 45  # this much before their usual is early
ALARM_EARLY_WITHOUT_USUAL = 5 * 60 + 30  # before 5:30
UP_EARLY_FROM = 3  # "you're up before the sun!" from 3 am
DREAM_PICK_HOURS = 16.0  # last night's dream picks: made within this before waking
