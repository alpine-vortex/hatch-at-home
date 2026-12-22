// Exact activity names are also checked against the Python receipt boundary.
const PlayCatalog = (() => {
  const worlds = {
    woodland: ["Woodland", "mapleseed", "bird squirrel deer fox bananaslug"],
    terrarium: ["Terrarium", "seedpod", "gecko tarantula tortoise beardeddragon ballpython"],
    hearth: ["Hearth", "spool", "kitten bunny corgi hamster ferret"],
    tidepool: ["Tidepool", "blueseaglass", "otter octopus seal hermitcrab puffin"],
    pond: ["Pond", "willowleaf", "treefrog axolotl pondturtle duckling beaver"],
    nightsky: ["Night Sky", "paperstar", "bat lunamoth owl firefly opossum"],
  };
  const games = {
    gecko: ["lenses","Dew lenses","Wide|Close","Clear arc|Round window","A twitch follows the bounce!"],
    tarantula: ["silk","Silk doorstep","Fan|Cross","Silk fan|Crossed mat","Caught on a silken thread."],
    tortoise: ["den","Dig a den","Low|Deep","Low arch|Deep ramp","Buried for later."],
    beardeddragon: ["shadows","Shadow puppets","Tall|Broad","Waving shadow|Bobbing shadow","A wave at the shadow."],
    ballpython: ["warmth","Warm trail","Scent|Warmth","Scent curl|Heat halo","A scent curls through the air."],
    kitten: ["quilt","Under the quilt","Peek|Vanish","Mouse nose|Paw dip","There goes the thread!"],
    bunny: ["binky","Binky course","Through|Over","Upright hoop|Low hurdle","A hop over the spool!"],
    corgi: ["herd","Round them up","Clockwise|Counter","Right circle|Left circle","Back onto the rug."],
    hamster: ["express","Cheek express","One trip|Shuttle","Seed pair|Seed stack","Straight through the pipe!"],
    ferret: ["socks","Sock tunnel","Hide|Seek","Hidden sock|Peekaboo button","A spool up my sleeve."],
    otter: ["pocket","Pocket stone","Anvil|Hammer","Stone bed|Paired pebbles","One smooth balancing act."],
    octopus: ["jar","Jar partners","Hold|Turn","Propped lid|Balanced stopper","Hidden under the jar!"],
    seal: ["wake","Whisker wake","Follow|Intercept","Curved wake|Far splash","Whiskers follow the wake."],
    hermitcrab: ["exchange","Shell exchange","Spiral|Ridge","Spiral spare|Ridged spare","A tap against the shell."],
    puffin: ["bill","Bill balance","Long first|Short first","Long catch|Short catch","Lined up on the ledge."],
    treefrog: ["chorus","Ripple chorus","Near|Far","Twin petals|Wide bloom","A landing on the leaf."],
    axolotl: ["scoop","Bubble scoop","Single|Cluster","Big bubble|Bubble trio","One bubble to pull it close."],
    pondturtle: ["ferry","Log ferry","Bow|Stern","Bow first|Stern first","Tipped off the log!"],
    duckling: ["dabble","Bottoms up","Shallows|Deep","Shallow stems|Deep roots","What's underneath?"],
    beaver: ["dam","Patch the dam","Brace|Seal","Branch brace|Mud seal","Wedged into the dam."],
    bat: ["echo","Echo map","Wide|Narrow","Wide echo|Narrow echo","A ping finds the star!"],
    lunamoth: ["decoy","Ribbon decoy","Left curl|Right curl","Left ribbon|Right ribbon","A star spins on a tail."],
    owl: ["lookout","Night lookout","High|Low","High fork|Low leaf","A turn toward the rustle."],
    firefly: ["letters","Lantern letters","Short|Long","Lantern dots|Lantern bars","Lit from point to point."],
    opossum: ["parcel","Tail parcel","Wrap|Stack","Leaf pillow|Leaf blanket","A little star parcel!"],
  };
  const worldOf = {};
  for (const [world, [name, toy, list]] of Object.entries(worlds)) {
    const pets = Object.freeze(list.split(" "));
    worlds[world] = Object.freeze({name, toy: world + "_" + toy, pets});
    for (const id of pets) worldOf[id] = world;
  }
  for (const [id, [activity,title,routes,outcomes,toss]] of Object.entries(games)) {
    games[id] = Object.freeze({activity,title,routes:Object.freeze(routes.split("|")),
      outcomes:Object.freeze(outcomes.split("|")),toss});
  }
  return Object.freeze({worlds:Object.freeze(worlds), worldOf:Object.freeze(worldOf), games:Object.freeze(games)});
})();
