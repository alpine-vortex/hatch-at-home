// --- fresh-expand copy (docs/plan-2026-11-01-fresh-expand.md; APPROVED 2026-11-01) ---
// Every table from here to the end marker is plain data and is named in
// scripts/copy-scan.js's COPY_TABLES, which card-check and node scan line by line.
// PERSONA_FRESH: each type's lines for the new keys, merged into PERSONA below.
// pat (P-a): a spoken pat while content or excited; praise (P-c): in place of "♥";
// game_win / game_lose (G-c): after a game's count line; reply_* (Q-a): how_day's answers;
// dream_<pick> (F2): the type's own story of a picked dream, with DREAM_STORIES' shared two;
// bigday_am / bigday_pm (F1): a big day's morning and evening; soft (E13): a softer morning.
// afternoon (daily-variety 3): the afternoon beat's last resort, sharing the day's key with
// thought (3b): the thought of the day, in turns with DAY_THOUGHTS' weekday and year lines.
const PERSONA_FRESH = {
  mellow: {
    pat: ["mm, right there ♪", "*melts a little* ahh ♥"],
    praise: ["mm, thanks... ♥", "aw, that's nice to hear ♪"],
    game_win: ["mm, nice game ♪"],
    game_lose: ["close one! that was cozy ♥"],
    reply_great: ["mm, a good day. nice ♥"],
    reply_ok: ["ok days can be cozy too ♪"],
    reply_tough: ["*leans on you* I'm here ♥"],
    dream_stars: ["I napped on a star all night ★"], dream_sea: ["I floated on the sea all night ♪"],
    dream_snacks: ["I dreamed I napped in a soft bun ♪"], dream_you: ["we napped in the sun in my dream ♥"],
    bigday_am: ["deep breath... you'll be ok ♥"], bigday_pm: ["phew, big day. sit with me ♥"],
    soft: ["let's go slow and easy today ♥", "mm, a soft day for you ♥"],
    afternoon: ["a lazy sort of afternoon ♪", "mm, prime nap hours now..."],
    thought: ["today feels like a slow one ♪", "mm, no rush today, I think", "a good day for doing very little",
      "today smells like warm blankets ♪", "slow days are the best days ♪"],
  },
  sweet: {
    pat: ["aw, you ♥", "that's so nice ♥ hehe"],
    praise: ["hehe, you're sweet ♥", "you make me so happy ♥"],
    game_win: ["you're so good at this ♥"],
    game_lose: ["that was fun anyway ♥"],
    reply_great: ["yay! I'm so glad ♥"],
    reply_ok: ["ok is nice too ♥"],
    reply_tough: ["*sits close* I'm here ♥"],
    dream_stars: ["I dreamed a star tucked me in ★"], dream_sea: ["I dreamed a seal gave me a hug ♥"],
    dream_snacks: ["I dreamed I shared cake with friends ♥"], dream_you: ["I dreamed we cuddled all night ♥"],
    bigday_am: ["sending you a big hug for today ♥"], bigday_pm: ["a hug for after your big day ♥"],
    soft: ["I saved you a hug today ♥", "a softer day for you, I hope ♥"],
    afternoon: ["an afternoon hello, just for you ♥", "a little afternoon hug for you ♥"],
    thought: ["today feels like a hug day ♥", "I think today will be kind ♥", "today's a good day to share ♥",
      "let's be gentle with today ♥", "something nice is coming today ♥"],
  },
  bouncy: {
    pat: ["hee! that tickles!", "pat pat! hup! ♪"],
    praise: ["yes! *happy hop*", "woo! I'm good! hup!"],
    game_win: ["woo! what a game! hup!"],
    game_lose: ["phew! rematch soon! hup"],
    reply_great: ["woo! great day! hooray! hup"],
    reply_ok: ["ok! more hops tomorrow, then!"],
    reply_tough: ["*hops over softly* I'm here ♥"],
    dream_stars: ["I bounced right up to the stars!"], dream_sea: ["I surfed a giant wave! wheee!"],
    dream_snacks: ["I dreamed of a snack race! I won!"], dream_you: ["we raced in my dream! you won! ♥"],
    bigday_am: ["big day! hup hup, go go! ♥"], bigday_pm: ["big day over! put your feet up ♥"],
    soft: ["*gentle hop* morning, pal ♥", "let's have an easy day, pal ♥"],
    afternoon: ["afternoon zoomies! ♪", "halfway through the day! hup!"],
    thought: ["today feels extra hoppy! hup!", "big bouncy day ahead! woo!", "I've got so many hops today!",
      "today's a go-go-go day! hup", "today I'll hop higher! woo!"],
  },
  starry: {
    pat: ["a pat for the star! ★", "my favourite kind of applause ★"],
    praise: ["a bow, thank you ★", "I'll take a bow for that ★"],
    game_win: ["a winning show! ★"],
    game_lose: ["bravo, both of us ★"],
    reply_great: ["a great day! bravo ★"],
    reply_ok: ["every show has quiet nights ★"],
    reply_tough: ["you're my star anyway ★"],
    dream_stars: ["I dreamed the stars gave me a bow ★"], dream_sea: ["the sea sang me a song in my dream ★"],
    dream_snacks: ["a cake threw me a party ★"], dream_you: ["you were my co-star last night ★"],
    bigday_am: ["today's your big show! ★"], bigday_pm: ["curtain's down. you showed up ★"],
    soft: ["today, you're the star ★", "here's to a brighter show today ★"],
    afternoon: ["the afternoon show is on! ★", "matinee time! take your seats ★"],
    thought: ["today's a day for a big finish ★", "the spotlight looks good today ★", "I sense a standing ovation ★",
      "today feels like opening night ★", "every day deserves an encore ★"],
  },
  old_soul: {
    pat: ["hm. that's rather nice.", "ah. just the thing."],
    praise: ["hm. kind of you.", "much obliged, friend."],
    game_win: ["a fine match, well played."],
    game_lose: ["hm. a good game, all told."],
    reply_great: ["hm. good to hear."],
    reply_ok: ["hm. ok days count too, friend."],
    reply_tough: ["hm. sit with me a while ♥"],
    dream_stars: ["I dreamed I counted the stars. hm."], dream_sea: ["I dreamed of a quiet, wide sea."],
    dream_snacks: ["I dreamed of soup. it was good."], dream_you: ["we had tea in my dream. nice ♥"],
    bigday_am: ["steady on today, friend."], bigday_pm: ["hm. a long day. rest now."],
    soft: ["hm. a kinder day ahead.", "take today slowly, friend."],
    afternoon: ["ah, the quiet part of the day.", "hm. a fine afternoon light."],
    thought: ["hm. today has a good shape to it.", "a day is a long time, friend.", "small things matter today. hm.",
      "hm. no hurry today, friend.", "today, I'll mind the little things."],
  },
  fancy: {
    pat: ["how very kind ♥", "mind the ribbons! ♥ hehe"],
    praise: ["oh, you flatter me ♥", "I do try, darling ♥"],
    game_win: ["you play beautifully ♥"],
    game_lose: ["a lovely little game ♥"],
    reply_great: ["how marvellous, darling ♥"],
    reply_ok: ["ok is perfectly fine, darling ♥"],
    reply_tough: ["come here, darling ♥"],
    dream_stars: ["I dreamed I wore a star crown ★"], dream_sea: ["I dreamed of a pearl just my size ♥"],
    dream_snacks: ["I dreamed of a fancy tea party ♥"], dream_you: ["we went to a ball in my dream ♥"],
    bigday_am: ["go shine today, darling ♥"], bigday_pm: ["feet up, darling. what a day ♥"],
    soft: ["a gentle day, darling ♥", "only nice things today ♥"],
    afternoon: ["afternoon tea, darling ♥", "the elegant hour, darling ♥"],
    thought: ["today calls for a little sparkle ♥", "a day for one's best ribbon ♥", "today feels terribly chic ♥",
      "let's make today rather lovely ♥", "a day to be fabulous, darling ♥"],
  },
  charming: {
    pat: ["oh, how delightful ♥", "a splendid pat, thank you"],
    praise: ["how lovely of you ♥", "what a splendid thing to say ♥"],
    game_win: ["a splendid victory ♥"],
    game_lose: ["a grand game, truly ♥"],
    reply_great: ["splendid news! ♥"],
    reply_ok: ["a fair day, then ♥"],
    reply_tough: ["tea and a cuddle, then ♥"],
    dream_stars: ["I danced with a comet last night ★"], dream_sea: ["I sailed a teacup across the sea ♪"],
    dream_snacks: ["I dreamed of a grand snack ball ♥"], dream_you: ["we waltzed all night in my dream ♥"],
    bigday_am: ["go on, have a splendid day ♥"], bigday_pm: ["here's to you, big day and all ♥"],
    soft: ["a lovely day to you ♥", "here's to a kinder day ♥"],
    afternoon: ["a delightful afternoon ♥", "what a splendid afternoon ♥"],
    thought: ["today has a splendid feel ♥", "a fine day for good manners ♥", "today, a little kindness ♥",
      "I've a delightful hunch today ♥", "a day worth a small bow ♥"],
  },
  plucky: {
    pat: ["hah! good pat ♥", "heh, not bad at all ♥"],
    praise: ["I'll do it even better! ♪", "heck yes, I'm good! hah"],
    game_win: ["hah! great game! ♥"],
    game_lose: ["rematch tomorrow. you're on! hah"],
    reply_great: ["heck yes! good day ♥"],
    reply_ok: ["ok's a win in my book ♥"],
    reply_tough: ["I've got you. *hug* ♥"],
    dream_stars: ["I raced a shooting star. I won! ★"], dream_sea: ["I dreamed I steered a big ship! hah"],
    dream_snacks: ["I climbed a mountain of muffins! hah"], dream_you: ["we were a team in my dream! hah ♥"],
    bigday_am: ["go get 'em today! hah ♥"], bigday_pm: ["you faced your big day! rest up ♥"],
    soft: ["fresh day, fresh start ♥", "I'm on your side today ♥"],
    afternoon: ["afternoon! going strong, hah", "second wind! let's go ♥"],
    thought: ["today I'm up for anything! hah", "today's a do-it day ♥", "nothing can stop me today! hah",
      "I'm feeling brave today ♥", "today, I go first! hah"],
  },
};
// P-b: now and then a spoken pat finds the sweet spot (any stage but a baby).
const PAT_SPOT = "that's the spot!! ♥";
// Touch (care reactions ship C, plan 5.4 and 14): the escalating pat's own lines. The tickle is the
// body's third pat, the flop is the tenth, the asleep one is a stir (1 in 4). Said through _patMayTalk.
const PAT_RUN_LINES = {
  ticklish: ["hehe, that tickles ♥"],
  flop: ["ok ok ♥ ...so cozy", "*melts into a puddle*"],
  asleep: ["mm..."],
};
// V-a (E3): a visitor seen here on VISIT_FRIEND_AFTER days is a friend; its greet is one
// of these half the time, in turns (turnPick). They name the visitor, never a person.
const VISIT_FRIENDS = {
  chickadee: ["my chickadee pal! dee-dee ♪", "chickadee! you came by ♪", "hi, little chickadee friend ♥"],
  stellersjay: ["my blue jay friend! hi!", "ooh, it's my jay pal ♪", "jay! looking so blue today ♥"],
  snail: ["the snail! my slow pal ♪", "hi, snail buddy, no rush ♥", "my snail friend! take it easy~"],
  pillbug: ["my pill bug pal! hi hi ♪", "oh, my roly-poly friend! ♥", "pill bug! good to see you ♪"],
  ladybird: ["my ladybird friend! ♪", "hi, spotty pal! ♥", "ladybird! my lucky friend ♪"],
  moth: ["my fuzzy moth friend ♪", "moth pal! hello, hello ♥", "hi, moth! my night buddy ♪"],
  robin: ["robin! my window pal ♪", "hi, robin friend! ♥", "my robin! looking cheery ♪"],
  mouse: ["shh... hi, mouse pal ♥", "my mouse friend! hi hi ♪", "mouse pal! a crumb's waiting ♪"],
  cricket: ["my cricket pal! cri-cri ♪", "cricket! my little singer ♥", "hi, cricket friend ♪"],
  gull: ["my gull pal! hello ♪", "gull friend! fresh from the sea ♪", "hi, gull! my sky buddy ♥"],
  shorecrab: ["hi hi, little crab pal ♪", "my sideways friend! ♥", "crab pal! snip snip ♪"],
  seastar: ["my sea star friend ✦", "hi, starry pal! ♥", "sea star! good to see you ♪"],
  dragonfly: ["my dragonfly pal! zoom ♪", "hi, shiny friend! ♥", "dragonfly! my zippy pal ♪"],
  strider: ["strider pal! hi hi ♪", "my water-walking friend ♥", "hi, strider buddy ♪"],
  heron: ["my tall heron friend ♥", "heron pal! happy fishing ♪", "hi, heron! my quiet pal ♪"],
  shootingstar: ["oh! my shooting star ✦", "my wishing star friend ✦", "my star friend! whoosh ✦"],
  nighthawk: ["my nighthawk pal ♪", "nighthawk! my night friend ♥", "hi, sky buddy! swoop ♪"],
  raccoon: ["the raccoon! my night buddy", "my masked friend! hi hi ♥", "raccoon pal! hello ♪"],
};
// S-a (E4): a morning's wake line, in turns; the last one only on a day with a dream
// (on another day its turn says the first).
const WAKE_LINES = ["*yaaawn*", "*yawn* ...morning already ♪", "*stretch* mm, cozy night ♪", "*yaaawn* ...hi, day ♪",
  "*blink blink* morning ♪", "*yawn* I had the best dream"];
// S-b: lights out after a visitor seen here today (by its name), else after today's sunset.
const NIGHT_VISITOR = [(v) => `night, little ${v} ♪`, (v) => `sweet dreams, ${v} ♪`];
const NIGHT_SUNSET = "night... what a nice sunset ♥";
// A new pet's first bedtime, said once (owner, 2026-11-02, UX review 4 Q5).
const FIRST_NIGHT = "my first night here... ♥";
// F-a: a meal by the device's clock (none from 22 to 05: "yum" only).
const MEAL_LINES = {
  breakfast: ["breakfast! ♪", "a good start to the day ♪", "morning munchies! yum", "breakfast time, yum ♥"],
  lunch: ["lunch! just what I needed", "a midday munch ♪", "lunch! yum yum ♪", "mm, a hearty lunch ♥"],
  supper: ["mm, a cozy supper ♥", "supper time! yum ♪", "a warm supper, mm ♥", "dinner! just right ♪"],
};
// F-b: now and then, on a day a visitor came by here.
const CRUMB_LINE = (v) => `saving a crumb for the ${v} ♪`;
// Rituals (the plan's D5), about this look: the part of the day this person usually looks in
// (`part`, said in that part, at most every four weeks), and a look well before it (`early`).
// Nothing for a late look or a missed day. The server decides; these are its note's lines.
const RITUAL_LINES = {
  part: {
    morning: ["my morning person ♥", "mornings are ours, aren't they ♥"],
    afternoon: ["my afternoon person ♥", "afternoons are ours, aren't they ♥"],
    evening: ["my evening person ♥", "evenings are ours, aren't they ♥"],
    night: ["my night owl ♥", "nights are ours, aren't they ♥"],
  },
  early: ["you're early today ♪", "oh! an early hello today ♪"],
};
// Deeds D4: another person's care since this screen last looked, said by name in the away
// note's place. Never on a shared screen (no names there) and never to the one who did it
// (their own deed line says it). The name is the last-care sensor's `by`, which the status page
// already shows. `cared`: a few acts of care by one person; `medicine`: one is enough.
// `tuck` and `wish`: the server's `named` visit note (last night's tuck, today's granted wish).
const NAMED_CARE = {
  medicine: (name) => `${name} gave me my medicine ♥`,
  tuck: (name) => `${name} tucked me in last night ♥`,
  wish: (name) => `${name} made my wish come true ♥`,
  cared: [(name) => `${name} took good care of me ♪`, (name) => `${name} looked after me ♥`,
    (name) => `I had a lovely time with ${name} ♪`],
};
// Deeds D0: beside a species-play invitation, when its keepsake is from the last finished play.
// Every species says these, so no body words (AGENTS.md, "Voice and wording").
const TOGETHER_RECALL = ["I kept this from last time ♪", "look, from the last time we played ♥", "I saved this from our last play ♪"];
// Deeds D1 (docs/plan-2026-12-23-deeds-and-memory.md): what this person did, said back to them
// on a later day, on their own screen only. By the deed's kind, then the thing (a game, a wish's
// kind; `generic` for one with no line here). An entry is a list, or `t` (later the same day),
// `y` (the day after) and `o` (two or three days after) where the words name the day. Each names the thing:
// a line that would be true of any day is not a deed's.
const DEED_LINES = {
  cured: { t: ["you made me better today ♥"], y: ["you made me better yesterday ♥", "all better, thanks to you ♥"], o: ["you made me better the other day ♥"] },
  wish: {
    play: ["you played with me, just as I wished ♪"],
    snack: ["you got me my after-lunch snack ♥"],
    bath: ["my bubble bath wish! that was you ♥"],
    praise: ["you said I'm good, just as I wished ♥"],
    generic: ["my wish came true, thanks to you ♥"],
  },
  best: {
    left_right: ["your left or right best! so sneaky ♪"],
    higher_lower: ["your higher or lower best! so lucky ♪"],
    dig: { t: ["your berry dig best today! wow ♪"], y: ["your berry dig best yesterday! wow ♪"], o: ["I keep thinking of your berry dig best ♪"] },
    generic: { t: ["you beat your best today! wow ♪"], y: ["you beat your best yesterday! wow ♪"], o: ["you beat your best the other day! wow ♪"] },
  },
  milestone: {
    g10: ["that was our tenth game together ♪"],
    g25: ["twenty-five games together! wow ♥"],
    g50: ["fifty games together! I love them ♥"],
    g100: ["a hundred games together!! ♥"],
    generic: ["so many games together ♥"],
  },
  // Rituals (the plan's D5): days in a row this person did one thing, at three and at seven.
  // Only ever a run that is going; one that ended has no line.
  ritual: {
    tuck3: ["three nights you've tucked me in ♥", "tucked in by you, three nights now ♥"],
    tuck7: ["a whole week of you tucking me in ♥"],
    meal3: ["three days in a row you've fed me ♪", "you've fed me three days running ♥"],
    meal7: ["a whole week of meals from you ♥"],
    board3: ["three days of boards with you ♪", "our third board day in a row ♪"],
    board7: ["a whole week of boards with you ♪"],
    generic: ["I love our little habits ♥"],
  },
  chose: {
    shell: ["I love the shell you picked ♥", "this shell! you picked well ♥"],
    name: ["I love the name you chose for me ♥", "my name! you chose so well ♥"],
    home: ["I love how you set up my home ♥", "my home looks lovely! thank you ♥"],
    generic: ["I love what you picked for me ♥"],
  },
  // Deeds D3: their care closed a call; a finished Tidepool outing (by its ending); the tenth pat.
  answered: { t: ["you came when I called today ♥"], y: ["you came when I called yesterday ♥", "I called, and there you were ♥"], o: ["you came when I called ♥"] },
  outing: {
    pool: ["I dreamed of the sea star we saw ♪", "that sea star! five wavy arms ♪"],
    ridge: ["our green sea glass! so shiny ♪", "the sea glass we found! so green ♪"],
    generic: ["what an outing we had ♪"],
  },
  flop: { t: ["you patted me till I flopped ♪"], y: ["so many pats yesterday! I flopped ♪"], o: ["all those pats the other day ♥"] },
  tidy: {
    hop: { t: ["today's hop, so tidy ♪"], y: ["yesterday's hop was so tidy ♪"], o: ["that tidy hop the other day ♪"] },
    "crate-push": { t: ["today's crates, so neat ♪"], y: ["yesterday's crates, so neat ♪"], o: ["those neat crates the other day ♪"] },
    generic: ["so tidy! I saw ♪"],
  },
  first: {
    left_right: ["our first left or right! I loved it ♪"],
    higher_lower: ["our first higher or lower! so fun ♪"],
    dig: { t: ["I loved our first berry dig today ♪"], y: ["I loved our first berry dig yesterday ♪"], o: ["I keep thinking of our first berry dig ♪"] },
    hop: { t: ["I loved our first hop board today ♪"], y: ["I loved our first hop board yesterday ♪"], o: ["I keep thinking of our first hop board ♪"] },
    "crate-push": { t: ["our first crate push today! so fun ♪"], y: ["our first crate push yesterday! so fun ♪"], o: ["I keep thinking of our first crate push"] },
    tuck: ["the first time you tucked me in ♥", "our first tuck-in! I slept so well ♥"],
    together: ["our first play like that! I loved it ♪"],
    outing: ["our first outing! I loved it ♪", "our first outing! what a day ♪"],
    generic: ["our first go at that! I loved it ♪"],
  },
};
// M-a: the day after a cure, at the first look. Never says "sick".
const CURED_LINES = ["feeling much better today ♪", "I feel all better today ♥"];
// G-a (E5): the game of the day, said once a day as the picker opens; a pet with no
// type yet says the generic one.
const GAME_PICK_LINES = {
  dig: "ooh, berry dig today ♪",
  left_right: "I'm extra sneaky today ♪",
  higher_lower: "I feel lucky today ♪",
  generic: "I picked a game for us ♪",
};
const LUCKY_LINE = "my lucky number! ★"; // G-b, over higher or lower's number
const DIG_WATCH = (v) => `the ${v} is watching ♪`; // D-a, a dig on a day it came by
const SHINY_LINE = "a shiny one! ✦"; // D-b, in place of "a berry!"
// W-a (E6): more ways to say a wish, in turns with its first line (WISHES[kind][0]).
const WISH_MORE = {
  play: ["a game today would be fun ♪", "I'm in a playing mood today ♪"],
  snack: ["a snack after lunch sounds nice ♥", "I've got room for an afternoon snack"],
  bath: ["I hope it's a bubble bath day ♪", "I'd love some bubbles today ♥"],
  praise: ["I'm hoping for a kind word today", "a little praise would be nice ♥"],
  tuck_in: ["a tuck-in tonight would be cozy ♥", "I'd love to be tucked in tonight"],
  sunset: ["a sunset together would be nice ♥", "I'd love to watch the sky tonight ♪"],
  music: ["some music today would be nice ♪", "I'm in the mood for a song ♪"],
  tv: ["a show together would be fun ♪", "I'd love some TV time today ♪"],
  chore: ["a chore treat would be lovely ♥", "I'm hoping for a chore treat ♪"],
  rain: ["I'd love to see some rain today ☂", "rain today would be fun to watch ☂"],
  say_hi: ["a hello this afternoon would be nice", "I'm hoping for an afternoon hello ♥"],
};
// A-a (E8): a first look after two days or more away; names nobody, says nothing of the gap.
const WELCOME_BACK = ["you're here! ♥ hop hop", "yay, a visit! ♥", "hello hello! ♥ come in"];
// B-a: a best friend's (bond 10) own screen, at most once a week. Never on a shared one.
const FAV_LINES = ["I made up a song for you ♪", "you're my favourite ♥", "I saved you the comfy spot ♥", "*hums your song* ♪"];
// M0-b (memory plan section 7; copy approved by the first mate, 2026-11-02): the
// favourite-weather note, said once a day on a matching day, a list per weather in turns
// (turnPick, `${device}|favweather`) so it doesn't repeat word for word.
const FAV_WEATHER_LINES = {
  sun: ["it's sunny, your favourite! ☀", "sunshine! your favourite ☀", "look, sun! just how you like it ☀", "a sunny one, for you! ☀"],
  rain: ["it's raining, your favourite! ☂", "rain! your favourite ☂", "listen, rain! just how you like it ☂", "a rainy one, for you! ☂"],
  snow: ["it's snowing, your favourite!! ❄", "snow! your favourite ❄", "look, snow! just how you like it ❄", "a snowy one, for you!! ❄"],
  storms: ["a storm! your favourite!", "thunder! your favourite ⚡", "listen, a storm! just how you like it", "a stormy one, for you!"],
};
// LS-a: an adult's new trick, the first look of each month it learns one.
const TRICK_LINES = ["look what I can do! ♪", "ta-da! a new trick ♪", "I learned a new move! ♪"];
// L-a (E9): over an infrared link, now and then the guest's news of today's visitor
// (or its dream, in DREAMS' words), and the host's answer.
const LINK_VISITOR_NEWS = (v) => `a ${v} came to see me today ♪`;
const LINK_NEWS_REPLY = "ooh, nice! ♪";
// V-b (E10): now and then a planned visitor brings a friend of its world; in place of the greet.
const PAIR_LINES = ["oh! a pair of friends ♪", "two visitors at once! ♪", "a little parade! hi hi ♪"];
// V-c: on a day with no visit, now and then a guest from another world, by its home world.
const VISIT_GUEST = {
  woodland: "a guest from the woods! ♪",
  terrarium: "a guest from the terrarium! ♪",
  hearth: "a visitor from a cozy house! ♪",
  tidepool: "a guest from the seaside! ♪",
  pond: "a guest from the pond! ♪",
  nightsky: "a guest from the night sky ✦",
};
// F3: the pet's own promise, every screen: [said on day 0, the payoff on day 4], by topic.
const PROMISE_LINES = {
  hop: ["I'm practising my hop! ♪", "I can hop higher now ♪"],
  spin: ["I'm practising a spin ♪", "look, a whole spin now! ♪"],
  song: ["I'm learning a new song ♪", "I learned my song! ♪ la la"],
};
const PROMISE_MID = "hup! getting there ♪"; // days 1-3, now and then, with the move done small
// Se-a (E12): the year's first warm day and the season's first fog, live.
const SEASON_FIRST_LINES = { warm: "first warm day! ☀ ♪", fog: "ooh, the first fog ♪" };
// ha-signals H7: a season's first day (season_start {season}); its lines and today bit.
const SEASON_START_LINES = {
  spring: ["first day of spring! ♪", "spring's here! hop hop ♪"],
  summer: ["summer's here! ☀ ♪", "first day of summer! ☀"],
  autumn: ["autumn's here! crunchy leaves ♪", "first day of autumn ♪"],
  winter: ["winter's here! ❄", "first day of winter! ❄"],
};
const SEASON_START_BITS = {
  spring: "saw spring begin", summer: "saw summer begin", autumn: "saw autumn begin", winter: "saw winter begin",
};
// F2: a picked dream's story (the sensor says what was picked, never who): the shared two
// and the type's own, in turns. Everyone hears it at the first look but "you", which only
// the asker's note tells (everyone else hears DREAM_FRIENDS); the asker's note then says
// only the tail. A stars, sea or snacks story comes back once, 2-4 days later.
const DREAM_STORIES = {
  stars: ["I dreamed I hopped star to star ★", "a star waved at me in my dream ★"],
  sea: ["I dreamed a wave carried me home ♪", "a little fish showed me a shell ♪"],
  snacks: ["I dreamed a cookie said hello! ♪", "I found a pie tree in my dream ♪"],
  you: ["I dreamed we had a picnic ♥", "you were in my dream! we sang ♪"],
};
const DREAM_TAIL = ["you picked it! ♥", "your idea! thank you ♥"];
const DREAM_CALLBACK = {
  stars: "my star dream was the best ★",
  sea: "I keep thinking of my sea dream ♪",
  snacks: "that snack dream... yum ♪",
};
// F1 big day (B7a): the question, its replies, the optional typed answer ({it}: their
// words, cut to 20), and the due day's morning and evening lines, with the text or not.
// Warm either way: never "you did it". Asked Sundays and Mondays for the week ahead, with
// the day picked next (owner Q3 A, opp #2); that day's evening asks how it went (opp #1).
const BIG_DAY = {
  q: "anything big this week?",
  which: "which day? ♪",
  yes: ["ooh! I'll cheer for you ♥"],
  no: ["a cozy week, then ♪"],
  what: "what is it?",
  how: "how did the big day go?",
  howText: (it) => `how did ${it} go?`,
  kept: "ok! I'll remember ♥",
  amText: [(it) => `good luck with ${it}! ♥`, (it) => `it's ${it} day! go go ♥`, (it) => `cheering you on: ${it} ♥`],
  am: ["good luck today! ♥", "big day! I'm cheering for you ♥", "you've got this today ♥"],
  pmText: [(it) => `hugs after ${it} ♥`, (it) => `${it} is done. rest up ♥`, (it) => `hugs, however ${it} went`],
  pm: ["big day done. come rest ♥", "however it went, I'm here ♥", "I saved you a cozy spot ♥"],
};
// E13: the morning after a tough day, on the answerer's own screen, once. It names nothing.
const SOFT_MORNING = ["hope today's a softer one ♥", "I'm right here today ♥", "a gentle day to you ♥",
  "I saved you a cozy spot ♥"];
// F4: the favourite visitor (B7d): its question, the reply, and its greet on that
// person's own screen, 1 visit in 2 (over a friend's line, E3).
const FAVV_LINES = {
  q: "who's your favourite visitor?",
  reply: (v) => `the ${v}! good pick ♪`,
  // Its greet, two by the day (owner Q3 A, critique gap 5), and the first look's line when
  // it came by while they were out (opp #4): on their own screen only.
  greet: [(v) => `your favourite, the ${v}! ♥`, (v) => `look who it is! your ${v} ♥`],
  missed: (v) => `your ${v} came by today ♥`,
};
// F5 weekend (B7d): asked on Fridays; "yes" takes the big day's typed step. Monday's
// line, with their words ({it}) or not.
const WEEKEND = {
  q: "anything fun this weekend?",
  yes: ["ooh, fun! ♪"],
  no: ["a restful one, then ♥"],
  monText: [(it) => `back from ${it}! ♥`, (it) => `hope ${it} was fun ♥`],
  mon: ["welcome back from the weekend ♪", "I saved you a Monday hug ♥"],
};
// F6 game (B7d): tomorrow's pick, and the picker's line the day after.
const GAME_TOMORROW = {
  q: "what should we play tomorrow?",
  reply: "ok! I'll get ready ♪",
  day: ["let's play your pick today ♪", "ready for your game ♪"],
};
// F7 trick (B7d): "yes" and it shows a trick it hadn't learned, 3 to 5 days on.
const TRICK_ASK = {
  q: "should I learn a new trick?",
  yes: ["ok! I'll practise ♪"],
  later: ["ok! another time ♪"],
  shown: ["I learned it! look ♪", "you said I should! ta-da ♪"],
};
// Memory (docs/plan-2026-11-02-memory.md M1b; copy APPROVED by the first mate 2026-11-02,
// Q2). The one-time ask at bond level 4, its two buttons and their replies.
const MEMORY_ASK = {
  q: "can I remember what you tell me?",
  yes: "yes",
  notNow: "not now",
  yesReply: "ok! I'll keep it safe ♥",
  notNowReply: "ok, no rush ♥",
};
// The doors (plan section 6), on the person's own screen only, while memory is on: door 2
// the morning after a "great" day; 4, 5 and 12 a repeated pick ({pick}: its label).
// Memory on by default (plan deeds M1): said once, the first look after it came on. The
// settings row "remember me" turns it off.
const MEMORY_DEFAULT_LINE = "I'll remember what you tell me ♥";
// The evening after "did you sleep well?" (deeds plan M3), by the answer the server kept:
// "not really" or "great" ("ok" is kept nowhere). Said once, on their own screen.
const SLEEP_WISH = {
  not_really: ["hope tonight's sleep is a good one ♥", "wishing you a deep sleep tonight ♥"],
  great: ["here's to another good sleep tonight ♪", "sleep as well tonight as last night ♥"],
};
const MEMORY_DOORS = {
  door2: "yesterday was a great one! ♥",
  door4: (pick) => `dreaming of ${pick} lately, hehe`,
  door5: (pick) => `you like to say ${pick}! ♥`,
  door12: (pick) => `${pick} is your pick, I'm ready!`,
};
// Memory's big-day tags (plan M2, section 6a; copy APPROVED by the first mate 2026-11-03).
// The chips inside the big day's and weekend's text step: the prompt, the eight labels
// (keys as the server's MEMORY_TAGS) and "no tag", the default.
const MEMORY_TAG_CHIPS = {
  q: "what kind of day is it?",
  labels: {
    exam: "exam", match: "match", show: "show", trip: "trip", party: "party", lesson: "lesson",
    work_thing: "work thing", something_else: "something else",
  },
  none: "no tag",
  change: "Change the tag", // the picked tag's button over the field: its spoken label (U12)
};
// Doors 1 (a week after a tagged big day), 3 (a year after), 10 (the eve of a weekday
// pattern) and 11 (the 12-month friendship day), by tag. They never say the day happened
// ("you told me", FM s2782 Q4); a tag with no line here says nothing.
const MEMORY_TAG_DOORS = {
  door1: {
    exam: "thinking of the exam you told me about",
    match: "thinking of the match you told me about",
    show: "thinking of the show you told me about",
    trip: "thinking of the trip you told me about",
    party: "thinking of the party you told me about",
    lesson: "thinking of the lesson you told me about",
  },
  door3: {
    match: "a year ago you told me about a match ♥",
    show: "a year ago you told me about a show ♥",
    trip: "a year ago you told me about a trip ♥",
    party: "a year ago you told me about a party ♥",
    lesson: "a year ago you told me about a lesson ♥",
  },
  door10: {
    match: "maybe a match tomorrow! go you ♥",
    show: "maybe a show tomorrow! break a leg ♥",
    lesson: "maybe a lesson tomorrow! have fun ♥",
  },
  door11: {
    exam: "a whole year! you told me about an exam",
    match: "a whole year! you told me about a match",
    show: "a whole year! you told me about a show",
    trip: "a whole year! you told me about a trip",
    party: "a whole year! you told me about a party",
    lesson: "a whole year! you told me about a lesson",
  },
};
// Doors 1 and 3 in the person's own words (deeds plan M4), when they typed some for that
// tagged day and memory kept them: the tag's line above stands in when there are none. They
// name the thing and no outcome. Only the server's reply to that person carries the words.
const MEMORY_TAG_DOORS_TEXT = {
  door1: (it) => `thinking of ${it} ♥`,
  door3: (it) => `${it}, a year ago ♥`,
};
// Door 6 (FM Q-B): the first time a favourite told while memory was on comes back, once
// per favourite, in place of that day's fav-weather or season line.
const MEMORY_TOLD = {
  sun: "sunshine! you said it's the best ♥",
  rain: "rain! you said it's cozy ♥",
  snow: "snow! you said it's the best ♥",
  storms: "a storm! you said you love them",
  season: (season) => `${season}! you told me it's the best`,
};
// HOUSE_LINES (ha-signals H3, owner-approved set D, 2026-11-01): the house answered the
// pet's request, not a person. heating = the blanket ask, cooling = the fan ask; bits are
// the evening's "today" and the away note's phrases. robot_out / robot_home: a robot
// vacuum started a run / went home (H4). washer / dishwasher / dryer / machine: a
// machine finished its cycle (H6, plan copy F). doorbell: a press (H5, plan copy G; said live, no bit). No PERSONA keys: every type says these.
const HOUSE_LINES = {
  heating: ["the heater's on! toasty ♪", "ooh, the house heard me! ♥", "warm air! that's better ♪"],
  cooling: ["ahh, a breeze! that's better ♪", "the house heard me! ahh ♪", "cool air! much better ♪"],
  robot_out: ["ooh, the robot's out! vroom", "here it comes! *hop hop*", "vroom vroom! ♪"],
  robot_home: ["the robot's back home ♪", "bye, robot! nap well ♪"],
  washer: ["the washer's finished! ♪"],
  dishwasher: ["the dishes are all done! ♪"],
  dryer: ["the dryer's done! warm socks ♪"],
  machine: ["ding! a machine finished ♪", "ooh, something's done! ♪"],
  doorbell: ["ding dong! eep!", "ooh, the doorbell! ♪", "ding dong! *perks up*"], // H5, channel only: no bit
  bits: { heating: "felt the house warm up", cooling: "felt the house cool down", robot: "watched the robot clean", machine: "heard a machine finish" },
};
// HOUSE_MOMENT_LINES (ha-signals H8, virtual_pet.react; DRAFT for the FM's review): what
// the pet says when the house moment blueprint (or an automation) names what changed, by
// category (const.py HOUSE_CATEGORIES). Not the house_answered lines: nothing was asked
// for. Plan Z's lines are folded in where they fit. custom: by reaction, when the player
// typed no words of their own (and an old card's only line for them).
const HOUSE_MOMENT_LINES = {
  heater: ["ooh, the heater's on! toasty ♪", "warm air coming! ♪", "cozy time! the heat's on ♪"],
  ac: ["the cool air's on! ahh ♪", "ooh, nice and cool ♪", "cool air! ahh, lovely ♪"],
  fan: ["whoosh! a breeze ♪", "the fan's on! wheee ♪", "ooh, windy! ♪"],
  washer: ["the washer's finished! ♪", "the laundry's all clean! ♪", "the washer's done! fresh ♪"],
  dryer: ["the dryer's done! warm socks ♪", "toasty laundry! ♪", "fluffy and warm! ♪"],
  dishwasher: ["the dishes are all done! ♪", "sparkly dishes! ♪", "all clean in there! ♪"],
  oven: ["ding! the oven's done ♪", "mm, something smells yummy ♪", "ooh, something's baked! ♪"],
  coffee: ["the coffee's ready! ♪", "mmm, coffee smell ♪", "bubble bubble! coffee ♪"],
  printer: ["ooh, the printer made something! ♪", "it's finished printing! ♪", "a new thing! ooh ♪"],
  ev: ["all charged up! ♪", "bzzt! all charged ♪", "the car's all full of zap ♪"],
  feeder: ["someone got dinner! ♪", "munch munch! dinnertime ♪", "ooh, food's served! ♪"],
  plants: ["the plants had a drink ♪", "glug glug! happy plants ♪", "the leaves look perky ♪"],
  delivery: ["ooh, a delivery came! ♪", "a parcel! ooh ♪", "something came for us! ♪"],
  timer: ["ding! time's up! ♪", "ding ding! ♪", "the timer rang! ♪"],
  internet: ["the internet's back! ♪", "we're back online! ♪", "the wifi's back! yay ♪"],
  custom: { hop: ["*hop hop* ♪"], cheer: ["yay! hooray! ♪"], cozy: ["mm, cozy ♪"], dance: ["♪ dance time! ♪"], startle: ["eep! oh! ♪"] },
};
// A retired parent's keepsake line in the journal (parent summary 9): "kept: weave a nest, grass (its favourite)".
const JOURNAL_COPY = {
  kept: "kept:",
  keptFavourite: "its favourite",
  keptLast: "its last",
};
// Settings and new-pet setup (docs/plan-2026-11-02-settings-setup.md §2, S2; copy
// APPROVED 2026-11-02).
const SETUP_COPY = {
  laySheetHeading: "a new egg", // N1
  layPrompt: "pick who hatches", // N2
  laySurprise: "surprise me", // N3
  layRetire: "retire & replace",
  layRetireNote: "your pet retires to the journal.",
  layReplaceNote: "the egg takes its place.",
  layReplaceShort: "egg takes this shell",
  laySeparate: "hatch in a separate shell",
  laySeparateNote: "keep your pet and add a new egg.",
  laySeparateShort: "keep both",
  layAdmin: "Home Assistant admin required.",
  layBack: "cancel",
  layLater: "not now", // owner, 2026-12-04: the chip moves to the status page for this pet
  layLaterAria: "not now: move lay an egg to Status",
  layLaterSaid: "the egg can wait! it's in Status ♪", // the chip's ✕: where it went
  layLink: "lay an egg ›", // the status page's way back to the sheet
  layOutside: "set in Home Assistant", // N25
  eggSurprise: "surprise", // N7
  eggComing: (creature) => `a ${creature.toLowerCase()} is coming`, // C15'
  // S3: naming the new generation (N12, the field's aria-label, is built where it is drawn).
  nameHeading: "a name for the egg", // N8
  nameSave: "name it", // N9
  nameKeep: (name) => `keep ${name}`, // N10
  nameRow: "name", // N11
  nameChange: "change", // N11
  nameSaved: (name) => `${name}! I like it ♥`, // N13
  nameBad: "keep it short, and not blank", // N14 (plan §13)
  nameTaken: "another pet here has that name", // N15
  nameNotNow: "only a new egg or baby can be named", // N16
  nameReadOnly: "this login can't name, sorry", // N17
  readOnly: "this login can't do that, sorry", // a care, Sleep or a game Home Assistant refused this login
  nameFailed: "hm, that name didn't stick ♪", // N18
  // S4: first run. The empty card's button for an admin (N19).
  addPet: "add a pet ›", // N19
  // S7: the shared screen's heading holds its switch, its note and, for an admin, this (N24, plan §13).
  sharedPrivacy: "sensor privacy is in the pet's options", // N24
};
// Settings UX fix 1 (review 1, F12/F14/F16; copy APPROVED by the first mate 2026-11-02, owner
// delegated): the sheet's notes in the pet's voice, lowercase, and the pet's word when the
// sheet closes after a change. Scanned like the rest.
const SETTINGS_COPY = {
  backToStatus: "‹ status", // F16: the sheet's back button (the picker keeps "‹ settings")
  notifyOn: "I'll ping your phone! ♪",
  notifyOff: "no phone pings, ok ♪",
  // UX audit 2026-12-23, U2: "notify me" is on and this person has no phone in the Home Assistant app.
  notifyNoPhone: "I can't find your phone yet", // the row's note says what to do (NO_PHONE_NOTE)
  notifyNoReach: "I can't reach your phone yet", // it is found, with a shared name or no way to send (V9)
  myDayOff: "ok, I won't peek",
  sharedOn: "shh, nothing personal here now",
  cantKeep: "this screen can't keep that, sorry",
  cantKeepSounds: "this screen can't keep sounds, sorry",
  myDayOn: "I'll notice your good days! ♥",
  phoneOn: "your phone will hear it on the day ♥",
  phoneOff: "just here, then ♪",
  babyTalkOn: "ok, baby talk for babies and kids ♥",
};
const SETTINGS_REACT = {
  monoOn: "ooh, all green! like the old days ♪",
  monoOff: "colours back! ♪",
  effectsOff: "nice and crisp ♪",
  shell: "new shell! I look so nice ♥",
  sharedOn: "ok! I'll keep our secrets ♥",
  notifyOn: "I'll ring if I need you ♥",
};
// Status UX fix 2 (review 2, F12/F14; copy APPROVED by the first mate 2026-11-02, owner
// delegated): an egg's hatching row, and the pet's word on a journal tile. Scanned like the rest.
const STATUS_COPY = {
  eggGrowing: "warm and growing ♪", // F12: more than 15 minutes to go
  eggSoon: "wiggling! any minute ♪", // 15 or fewer
  eggCracking: "cracking! ♥", // 6 or fewer
  tileRaised: (name) => `${name}! my old pal ♥`, // F14 (FM 2026-11-02: 40 with the longest name)
  tileUnmet: "not met one of those yet",
  friendsHint: "visitors and neighbours this week ♪", // UX8 F9 (FM 2026-11-02, owner delegated): a tap on the friends row
};
// Talking with the pet, UX fix 3 (review 3, F11/F12/F14; copy APPROVED by the first mate
// 2026-11-02, owner delegated): the blanket and the fan answered, the lay's "sure?" in the
// pet's voice, and "today" among the big day's days. Scanned like the rest.
const TALK_COPY = {
  blanket: "so cozy now... thank you ♥", // F11
  fan: "ahh, a breeze! thank you ♪", // F11
  today: "today", // F14
};
// Games and playtime UX fix 6 (review 6; first mate's decisions 2026-11-02, owner delegated
// copy): a parked dig kept, a resumed one, a tap on an empty basket's keep, and the card
// closing an idle dig (F8, F12, Q8). Scanned like the rest.
const GAME_COPY = {
  parked: "ok! I'll keep our pile safe ♪", // F8, a ✕ that parks the dig
  back: "we're back! dig or keep ♪", // F8, a dig carried on
  empty: "dig first! the basket's empty", // F12, keep on an empty basket
  idle: "let's dig another time ♪", // Q8, the card closes a dig left idle
  dugThere: "oh! you dug there too ♪", // UX6 F16, a screen adopts the same person's other screen's dig
};
// Resting (plan favourite-resting §4.6; copy APPROVED for R1 by the first mate 2026-11-02):
// idle chatter while resting, the odd hello on a visit, and the lines on leaving rest.
// Scanned like the rest: a resting pet is content, never sad or parked.
const RESTING_IDLE = ["just pottering about ♪", "comfy here! ☁", "having a lazy day, hehe", "this is a good spot ♪"];
const REST_LINES = {
  visit: "oh! hi ♥ I was just daydreaming",
  back: ["good stretch! I'm back ♪", "that was a nice rest!"],
};
// Species nature, N1 (docs/plan-2026-11-02-species-nature.md section 5.2-5.3): the body's own
// reaction to its sky, once a day, and the sunset and morning lines by clock. Action lines
// for the body, never a liking: the words "favourite", "fond" and "love" stay out of them.
const SKY_REACT = {
  sun: ["*turns toward the warm light*", "*soaks up a little sun*"],
  rain: ["*listens to the pitter patter*", "*shakes off a drop*"],
  snow: ["*watches the flakes drift*", "*blinks at all the white*"],
  fog: ["*peers into the mist*", "*sniffs the damp air*"],
  wind: ["*leans into the breeze*", "*gets nicely ruffled*"],
  fire: ["*soaks up the warmth*", "*stretches toward the warm air*"],
  moon: ["*gazes up at the moon*", "*bathes in the moonlight*"],
};
const CLOCK_LINES = {
  sunset: {
    day: ["*winds down for the evening*", "*settles in as the light fades*"],
    dusk: ["ooh, evening! *perks up* ♪", "the evening is here ♪ *wiggles*"],
    night: ["*stirs* the night is starting ♪", "*wakes right up* hello, dark ♪"],
  },
  good_morning: {
    day: ["morning!! what a bright one ♪", "rise and shine ♪ *bounces*"],
    dusk: ["morning... *stretch* getting there", "*slow blink* morning, more or less"],
    night: ["five more minutes... ♥", "*curls up tighter* too early..."],
  },
};
// Care reactions B1 (plan-2026-11-02-care-reactions.md 14, approved): a meal's 1-in-4 extra at
// its end, said bare in place of the meal line. tummy goes with the heart; burp only when heavy.
const FEED_LINES = {
  lick: ["*savours the last bite*"],
  tummy: ["*happy, full tummy*"],
  burp: ["*burp* ...pardon me"],
};
// Care reactions B2 (plan 14; "*gotcha!*" and "*pounce!*" approved, the smug row struck by the FM):
// a snack scene's line, said bare at the delight beat. catch: variants A, C and D; miss: B.
const SNACK_LINES = {
  catch: ["*gotcha!*"],
  miss: ["*pounce!*"],
};
// Care reactions D (plan 14; the FM approved these, 2026-11-02, Q4): the tuck and the wake, said bare. sigh: variant C's
// (the thanks, after the tuck, is the existing fell_asleep pools); peek: variant B's, as it looks out and dozes off;
// night: a night creature's, as it turns round; wake: a plain wake's stretch; groggy: a wake in the sleep window.
const LIGHTS_LINES = {
  sigh: ["*sighs, all snug*"],
  peek: ["*peeks out, then dozes*"],
  night: ["*one more look around*"],
  wake: ["*stretches*"],
  groggy: ["*blinks, squinting*"],
};
// Species nature, N2 (plan-2026-11-02-species-nature.md section 5.4, FM-approved copy): an
// *action* line per habit, said bare in place of a normal line on an opted-in _lines call
// (idle, find, visit, link_host). A cell is { text, move }: text a string or (home) => string
// (falsy without a home: the cell drops out), move one of perk settle munch rock look wander
// and only on idle. Looked up own[species], then company[nature.company], then habit[nature.habit].
const SPECIES_LINES = {
  habit: {
    hoarder: {
      idle: [{ text: "*tucks something away*", move: "munch" }, { text: "*pats its cheeks*" }],
      find: [{ text: "*stashes it, happily*" }],
    },
    builder: {
      idle: [{ text: (home) => home && `*fixes up the ${home}*`, move: "settle" }, { text: "*nudges a bit into place*" }],
      link_host: [{ text: (home) => home && `*shows off the ${home}*` }],
    },
    basker: { idle: [{ text: "*a long, slow stretch*", move: "settle" }, { text: "*soaks it in*" }] },
    groomer: { idle: [{ text: "*grooms*", move: "rock" }, { text: "*smooths itself down*" }] },
    explorer: {
      idle: [{ text: "*sniffs around*", move: "wander" }, { text: "*pokes at a corner*" }],
      find: [{ text: "*came back with something*" }],
      visit: [{ text: "*sniffs the air*" }],
    },
    watcher: {
      idle: [{ text: "*watches closely*", move: "look" }, { text: "*stays very quiet*" }],
      visit: [{ text: "*ears up*" }],
    },
    performer: { idle: [{ text: "*hums a little tune*", move: "perk" }, { text: "*does a tiny twirl*" }] },
  },
  company: { solo: { visit: [{ text: "*peeks first, then says hi*" }] } },
  own: {
    // Woodland
    bird: { idle: [{ text: "*sings a little trill*", move: "perk" }, { text: "*fluffs its feathers*" }] },
    squirrel: { idle: [{ text: "*buries a nut, just in case*", move: "munch" }, { text: "*flicks its bushy tail*" }] },
    deer: { idle: [{ text: "*flicks one ear*", move: "look" }, { text: "*steps about softly*" }] },
    fox: { idle: [{ text: "*pounces on a shadow*", move: "perk" }, { text: "*curls up in its own tail*" }] },
    bananaslug: { idle: [{ text: "*leaves a silvery trail*", move: "wander" }, { text: "*stretches out its eyestalks*" }] },
    // Terrarium
    gecko: { idle: [{ text: "*licks its own eye*", move: "rock" }, { text: "*wiggles the tip of its tail*" }] },
    tarantula: { idle: [{ text: (home) => home && `*fixes up the ${home}*`, move: "settle" }, { text: "*taps out a tiny rhythm*" },
      { text: "*waves two fuzzy legs*" }] },
    tortoise: { idle: [{ text: "*tucks in its head a while*", move: "settle" }, { text: "*chews very, very slowly*" }] },
    beardeddragon: { idle: [{ text: "*puffs up its beard*", move: "perk" }, { text: "*waves one arm slowly*" }] },
    ballpython: { idle: [{ text: "*coils up neatly*", move: "settle" }, { text: "*tastes the air*" }] },
    // Hearth
    kitten: { idle: [{ text: "*kneads the floor*", move: "rock" }, { text: "*chases its own tail*" }] },
    bunny: { idle: [{ text: "*washes its long ears*", move: "rock" }, { text: "*twitches its nose*" }] },
    corgi: { idle: [{ text: "*herds a speck of dust*", move: "wander" }, { text: "*wiggles its whole bottom*" }] },
    hamster: { idle: [{ text: "*stuffs its cheeks*", move: "munch" }, { text: "*tidies its whiskers*" }] },
    ferret: { idle: [{ text: "*hides something shiny*", move: "munch" }, { text: "*does a wiggly dance*" }] },
    // Tidepool
    otter: { idle: [{ text: "*rolls over for a rinse*", move: "rock" }, { text: "*juggles a pebble*" }] },
    octopus: { idle: [{ text: "*squeezes into a corner*", move: "wander" }, { text: "*changes colour, just a bit*" }] },
    seal: { idle: [{ text: "*curves up like a banana*", move: "settle" }, { text: "*claps its flippers*" }] },
    hermitcrab: { idle: [{ text: "*peeks out of its shell*", move: "look" }, { text: "*tries its shell on straighter*" }] },
    puffin: { idle: [{ text: (home) => home && `*fixes up the ${home}*`, move: "settle" }, { text: "*shows off its bright bill*" },
      { text: "*shuffles its orange feet*" }] },
    // Pond
    treefrog: { idle: [{ text: "*puffs up its throat*", move: "perk" }, { text: "*sticks to the wall*" }] },
    axolotl: { idle: [{ text: "*drifts, watching*", move: "look" }, { text: "*flutters its frilly gills*" }] },
    pondturtle: { idle: [{ text: "*stretches its neck out*", move: "settle" }, { text: "*pulls in, then pops out*" }] },
    duckling: { idle: [{ text: "*waddles in a circle*", move: "wander" }, { text: "*shakes its tail feathers*" }] },
    beaver: { idle: [{ text: (home) => home && `*fixes up the ${home}*`, move: "settle" }, { text: "*gnaws on a twig*" },
      { text: "*slaps its flat tail*" }] },
    // Night Sky
    bat: { idle: [{ text: "*stretches its wings*", move: "perk" }, { text: "*dangles upside down*" }] },
    lunamoth: { idle: [{ text: "*fans its long tails*", move: "perk" }, { text: "*flutters in a slow loop*" }] },
    owl: { idle: [{ text: "*turns its head right round*", move: "look" }, { text: "*blinks one eye at a time*" }] },
    firefly: { idle: [{ text: "*glows a little brighter*", move: "perk" }, { text: "*flickers in a tiny loop*" }] },
    opossum: { idle: [{ text: (home) => home && `*fixes up the ${home}*`, move: "settle" }, { text: "*plays dead, then peeks*" },
      { text: "*curls its tail round a twig*" }] },
  },
};
// SITTER_LINES (sitter plan 9, S3a; APPROVED 2026-11-04 by the first mate): Pip's lines about the
// sitter. arrive: "the sitter's here!" on an even minute, "hi, sitter!" otherwise (HATCH_SITTER.arriveLine);
// one for each care of a round; leave: said as the sitter waves goodbye.
const SITTER_LINES = {
  arrive: ["the sitter's here!", "hi, sitter!"],
  feed: ["yum! thank you, sitter"],
  play: ["that was fun!"],
  clean: ["all tidy!"],
  medicine: ["I feel better"],
  leave: ["bye, sitter!"],
};
// The "things you told me" page (memory plan M3a, section 9a; APPROVED by the first mate
// 2026-11-05). Every value goes in as textContent. {label}: a MEMORY_TAG_CHIPS label; {day}:
// the card's short date; {value}: a favourite (from mine) or a pick's own label; {weekday}:
// one of .weekdays (0 Monday, as the server's weekday). No BABY variant (FM 2026-11-05).
// "ask me again" is SETTINGS_AGAIN.askAgain; "stop remembering" opens memory_off's confirm.
const MEMORY_PAGE = {
  link: "things you told me ›",
  title: "things you told me",
  gate_q: "this shows what you told me. show it?",
  gate_yes: "show",
  loading: "looking…",
  empty: "nothing kept yet",
  since: (day) => `I've kept these since ${day}`,
  h_fav: "favourites",
  h_days: "days you told me about",
  h_picks: "things you picked",
  h_pattern: "days you often tell me about",
  fav_weather: (value, day) => `weather: ${value} · told ${day}`,
  fav_season: (value, day) => `season: ${value} · told ${day}`,
  day_row: (label, day) => `${label} · ${day}`,
  weekend: "weekend",
  pick_dream: (value, day) => `dream · ${value} · ${day}`,
  pick_game: (value, day) => `game · ${value} · ${day}`,
  pick_guess: (value, day) => `guess · ${value} · ${day}`,
  pick_great: (day) => `a great day · ${day}`,
  pattern: (weekday, label) => `${weekday}s: you often mention ${label}`,
  weekdays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
  forget: "forget this",
  forget_sure: "sure? tap once more to forget",
  forget_pattern_sure: "sure? this forgets those days",
  forgot: "done, it's gone",
  stop: "stop remembering",
  never: "typed words are kept only with a tag",
  kept_note: "what you forget may come up this week",
  aria_forget: (row) => `forget this: ${row}`,
};
// A baby's or child's quirk (character quirk, QUIRK_ADDS): a few idle lines of its own, in with
// the rest of its content, bored and excited chatter.
const QUIRK_LINES = {
  sleepyhead: ["*yawn* mm... cozy", "nap nap..."],
  chatterbox: ["blah blah ♪", "and then... and then! ♪"],
  fidget: ["*wiggle wiggle*", "*wriggles about* ♪"],
  showoff: ["look look! ta-da ♪", "watch me! ★"],
};

// Daily-variety 3: the afternoon's beat. find: a find from today waits in the basket (a teen's or
// an adult's; a baby says BABY.find); bit: a moment from today this device hasn't told, as the
// evening's today line words it (its bit fills the slot, cut when the line would pass 40).
const AFTERNOON_LINES = {
  find: ["look what I found today! ♪", "I found a little something ♥"],
  bit: (bit) => `earlier I ${bit} ♪`,
  // Daily-variety 7a: the little project, half built (its afternoon stage), by PROJECTS' id.
  project: {
    twig_den: "my twig den is coming along ♪",
    pebble_cairn: "my pebble stack is getting tall ♪",
    cushion_fort: "my cushion fort is getting big ♪",
    sandcastle: "my sandcastle is getting taller ♪",
    reed_raft: "my little raft is coming along ♪",
    stardust_jar: "my stardust jar is filling up ♪",
  },
};
// Daily-variety 3b: the thought of the day's shared lines, standing in for the type's on about 1
// day in 3 that has one (thoughtShared, thoughtPick). days: by weekday, Sunday first; year: a
// month's first day, its 15th, early January (2-14), December from the 8th. No hemisphere's season.
const DAY_THOUGHTS = {
  days: [
    ["Sundays feel extra cozy ♪", "a slow Sunday sort of day"],
    ["a fresh Monday, a fresh start ♪", "Mondays are for new things ♪"],
    ["Tuesdays are underrated ♪", "a tidy little Tuesday ♪"],
    ["midweek already! ♪", "Wednesday, the middle bit ♪"],
    ["Thursday feels nearly there ♪"],
    ["Fridays feel bouncy! ♪", "Friday! a happy sort of day"],
    ["Saturday! no plans, just fun ♪", "Saturdays are for lazing ♪"],
  ],
  year: {
    month_start: ["a brand new month! ♪", "new month, new pages ♪"],
    mid_month: ["halfway through the month ♪"],
    new_year: ["the new year feels roomy ♪"],
    year_end: ["the year's winding down ♪", "the year's nearly wrapped up ♪"],
  },
};
// Daily-variety 5: the hour's hello, four per part of the day (daySlot) for a teen or an adult, in
// the greeting's bag; anyone younger says the slot's first. named: with the viewer's first name;
// shared: a shared screen's, nameless.
const HOUR_HELLO = {
  named: {
    morning: [(n) => `morning, ${n}!`, (n) => `oh! morning, ${n} ♪`, (n) => `${n}! good morning ♥`, (n) => `*yawn* morning, ${n}`],
    afternoon: [(n) => `hi, ${n}!`, (n) => `oh, hi ${n}! ♥`, (n) => `${n}'s here! ♪`, (n) => `hey there, ${n}!`],
    evening: [(n) => `evening, ${n}!`, (n) => `${n}! good evening ♥`, (n) => `oh, ${n}! hi! ♪`, (n) => `*wave* evening, ${n}`],
  },
  shared: {
    morning: ["morning!", "oh! morning ♪", "good morning ♥", "*yawn* morning!"],
    afternoon: ["hi!", "oh, hi! ♥", "hiya! ♪", "hey there!"],
    evening: ["evening!", "good evening ♥", "oh! hi! ♪", "*wave* evening!"],
  },
};
// Daily-variety 5: the away note's frames, in turns (the card's bag); {bits} is up to two of
// _dayBits' bits joined by "and". The note is a wide bubble by design (fresh-moment 2), so the scan
// holds the frame itself to 40; the bench checks the filled note at 300 and 330 px.
const AWAY_FRAMES = ["while you were out, I {bits}!", "news! I {bits} ♪", "meanwhile, I {bits}!", "I {bits} while you were gone!"];
// --- end fresh-expand copy ---
