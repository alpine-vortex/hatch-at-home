const TOGETHER_STYLE = `
.together-links { display:flex; flex-wrap:wrap; justify-content:center; gap:4px; margin:6px 0; }
.status .together-links button:is(:disabled,[aria-disabled="true"]) {
  border-style:dashed; background:#ded6c7; color:#504538; box-shadow:none; cursor:default;
}
.together-links .together-wait { flex-basis:100%; margin:0; text-align:center; }
/* The same rim carries through from the prompt to the controls. */
.together-game { --rim:#614122; --soil:#ffdfa3; --light:#ffee7c; --ink:#233e32; }
.together-game[data-world=terrarium] { --rim:#744121; --soil:#ffe4ae; --ink:#503620; }
.together-game[data-world=hearth] { --rim:#813536; --soil:#ffd7be; --ink:#5a2d32; }
.together-game[data-world=tidepool] { --rim:#195372; --soil:#c7eae3; --ink:#143e56; }
.together-game[data-world=pond] { --rim:#26614a; --soil:#d6edbc; --ink:#194734; }
.together-game[data-world=nightsky] { --rim:#43336a; --soil:#e1dcf8; --ink:#352956; }
.screen:not(.show-status):has(.together-layer [data-pose="lights"]) > .drape {
  z-index:2; animation:none; transition:none!important; scale:1!important;
  translate:none!important; rotate:none!important; transform:none!important;
}
.screen .together-layer { position:absolute; inset:0; z-index:1; pointer-events:none; }
/* The Status page has no z-index of its own, so the layer (and the lights pose's raised drape) would
   draw over it: the sleeping pet stays up when the page opens. Hidden under the page, and the closing
   wipe draws above both. */
.screen.show-status > .together-layer { visibility:hidden; }
.screen > .status.wipe-up { z-index:3; }
.screen:has(.together-actor) > :is(.pet,.ghost,.perch,.prop,.hat,.attention,[data-wrap]),
.screen:has(.together-game) > :is(.pet,.ghost,.drape,.perch,.prop,.hat,.attention,.poop) { visibility:hidden!important; }
.screen .together-layer img, .screen .together-game img { transform:translate(-50%,-50%); object-fit:contain; }
.screen .together-game { background:linear-gradient(var(--ink),var(--rim) 58%); padding:4px 2%; }
.screen .together-game > header { width:94%; max-width:94%; box-sizing:border-box; line-height:1.15; padding:3px 4px; color:#fff9e5; background:#0002; border-radius:8px;
  box-shadow:inset 0 1px 2px #0003, 0 1px #fff2; }
.screen .together-game[data-beat=retry] > header { background:#753519; color:#fff3c6; }
.screen .together-game[data-beat=done] > header { background:#15462f; color:#fff1b0; }
.screen .together-game > header strong { display:none; }
.screen .together-game > header p { font:700 12px/1.15 system-ui; margin:0; }
.screen .together-offer, .status .together-entry { border:2px solid #57371b; background:#ffedbc; color:#392315; box-shadow:0 2px #57371b; border-radius:12px; min-height:44px; min-width:44px; font:700 13px/1 system-ui; cursor:pointer; }
.screen .together-offer { position:absolute; z-index:3; right:6%; top:9%; padding:2px 5px; display:grid; justify-items:center; }
.screen .together-offer img { position:static; width:26px; height:26px; }
.compact .screen .join-offer img { width:22px; height:22px; }
.bezel > .join-offer { top:-12px; right:4px; bottom:auto; min-width:44px; padding:0 8px; animation:none; }
.bezel > .join-offer img { width:22px; height:22px; }
.bezel:has(> .request.show:not(.join-offer)) > .join-offer { display:none; }
.screen .together-offer:focus-visible { outline:3px solid white; }
.screen:is(.show-status,.in-scene) .together-offer, .screen:has(.activity-panel) .together-offer { display:none }
.together-layer .spray { position:absolute; width:5%; aspect-ratio:1; background:#97e8ff; border:1px solid #356a82; border-radius:50% 50% 50% 0; }



.screen.in-scene:has(.together-actor) > .scene { visibility:hidden!important; }
/* Keep the first and last letters inside the round Tidepool bezel. */
.screen .together-game > header p { text-wrap:balance; }
.porthole .screen .together-game > header { width:76%; padding:2px 6%; }
@container (max-width:200px) {
  .porthole .screen .together-game > header p { font-size:11px; }
}
ha-card.bigtext .screen .together-game > header p { font-size:15px; }
.bigtext .porthole .screen .together-game > header { width:82%; padding-inline:4%; }
.screen .together-game[data-finish="side-toy"] > header {
  align-self:flex-start; margin-inline-start:5%; width:62%;
}
.porthole .screen .together-game[data-finish="side-toy"] > header {
  margin-inline-start:7%; width:62%; padding-inline:3px;
}
.screen .together-game[data-finish]:not([data-finish=""]) > header strong {
  display:block; font:700 13px/1.08 system-ui; text-wrap:balance;
}
.screen .together-game[data-finish]:not([data-finish=""]) > header p {
  margin-top:2px; font:600 11px/1.12 system-ui;
}
ha-card.bigtext .screen .together-game[data-finish]:not([data-finish=""]) > header strong { font-size:15px; }
ha-card.bigtext .screen .together-game[data-finish]:not([data-finish=""]) > header p { font-size:15px; }
/* Keep the arrangement and its gestures together below the result copy.
   The mat and Toss stay at full LCD scale. */
.together-game .finish-art {
  position:absolute; inset:0; scale:.90; translate:0 4px; transform-origin:50% 96%; pointer-events:none;
}
.bigtext .together-game .finish-art { scale:.84; }
.bigtext .porthole .together-game[data-beat=choose] .dock.approach { height:51%; margin-top:2%; }
.screen .together-game .mat {
  position:absolute; inset:42% -5% -12%; border-radius:50% 50% 0 0 / 22% 22% 0 0;
  border-top:2px solid #fff9de; background:linear-gradient(var(--soil),#fff5d9 65%,var(--soil));
  box-shadow:0 -2px #0003, inset 0 3px 5px #5329121a;
}
.together-game .piece, .together-game .together-actor { filter:drop-shadow(0 2px 0 #60371c4a); }
.together-game .piece { z-index:2; }
.together-game .together-actor { z-index:3; }
.together-game .dock {
  position:absolute; transform:translate(-50%,-50%); width:28%; height:56%; min-height:44px;
  border:0; padding:0; cursor:pointer; border-radius:12px; background:transparent;
  touch-action:manipulation;
}
.together-game .dock.pick, .together-game .dock.single {
  box-sizing:border-box; border:1px solid var(--rim); color:var(--ink);
  background:linear-gradient(#fffef2,#ffefcf);
  box-shadow:0 2px var(--rim), inset 0 2px #fff, inset 0 -2px #b9703029;
  font:700 11px/1.1 system-ui; border-radius:10px;
}
.together-game .dock.approach { width:30%; height:59%; container-type:inline-size; }
.porthole .together-game .dock.approach { margin:-1% 0 0 -4%; height:55%; }
.porthole .together-game[data-beat=choose] .together-actor { margin-left:-1.5%; }
.porthole .together-game .field-play .dock.pick { margin-top:-1.5%; border-radius:14px; }
.together-game .dock.approach span {
  position:absolute; left:0; right:0; top:63%; height:34%; display:grid; place-items:center;
  line-height:1.03; text-wrap:balance;
}
.together-game .dock.approach .long-label { font-size:clamp(10px,18cqi,12px); letter-spacing:-.35px; }
.together-game .dock img, .together-game .dock span { pointer-events:none; }
.together-game .dock .choice-art { filter:drop-shadow(0 2px #75452e24); }
.together-game .dock.favorite { background:linear-gradient(#fff7c4,#ffdb80); box-shadow:0 2px var(--rim),inset 0 0 0 2px #f5bb42; }
.together-game .dock.pick:active, .together-game .dock.single:active {
  translate:0 2px; background:#ffdd8b; box-shadow:inset 0 2px 3px #65320042;
}
.together-game .dock.lead-tap { width:30%; height:52%; }
.together-game .dock.lead-tap.slim { width:26%; }
.together-game .dock.lead-tap span {
  position:absolute; left:50%; bottom:-2px; translate:-50% 0; padding:2px 7px; border:1px solid var(--rim);
  border-radius:9px; background:#fffae6; color:var(--ink); font:700 11px/1.1 system-ui; box-shadow:0 1px var(--rim);
}
.together-game .dock.lead-tap:active span { background:#ffdd8b; }
.together-game .dock.socket { border:2px dashed #65421c99; border-radius:42%; }
.together-game .dock.single { width:25%; height:29%; min-width:44px; border-radius:50%; }
.together-game .dock:focus-visible { outline:3px solid #096358; outline-offset:-3px; }
.together-game .dock.socket:active { background-color:#b2ead479; }
.together-game :is(.tag,.peg,.notch,.nook,.strand,.kernel) { position:absolute; pointer-events:none; }
.together-game .tag {
  z-index:4; transform:translate(-50%,-50%); color:#312413; font:700 11px/1 system-ui;
  background:#fffae6eb; padding:2px; border-radius:5px;
}
.together-game .peg {
  z-index:2; width:6%; height:23%; translate:-50% -20%; border:2px solid #492917; border-radius:5px;
  background:linear-gradient(#ffdb90 22%,#8b5126 22% 30%,#c78e4f 31%);
}
.together-game .peg.raised { height:35%; }
.together-game .notch {
  z-index:4; width:9%; aspect-ratio:1.3; translate:-50% -50%; background:#fa7939;
  clip-path:polygon(0 0,100% 0,50% 100%);
}
.together-game .strand {
  z-index:3; height:3%; translate:-100% 0; transform-origin:right;
  background:#aebb41; border:1px solid #4c4210; border-radius:30%;
}
.together-game .strand.across { translate:0 0; width:29%; }
.together-game .nook {
  width:23%; height:20%; background:#56311c; border-radius:50%;
  translate:-50% -50%; box-shadow:inset 0 4px #372310, 0 3px #c58242, 0 5px #ffe6b5;
}
.together-game .kernel {
  width:4%; aspect-ratio:1.55; border-radius:60%; background:#fff1ba; border:1px solid #693912;
  z-index:5; opacity:0;
}
.device:has(.together-game) .buttons > .toy.tinted:nth-child(n+6):enabled:not([aria-disabled="true"]) .cap {
  background:#ead3b1; filter:saturate(.45);
}
.device:has(.together-game) .buttons > .toy.tinted:nth-child(-n+5):enabled:not([aria-disabled="true"]) .cap {
  background:#fff6c2;
}
.device:has(.together-game) .toy.tinted .picon { image-rendering:pixelated; max-width:80%; height:auto; }

.together-game .piece.front { z-index:4; }
.together-game .piece.cargo { z-index:4; filter:drop-shadow(0 1px 0 #fff7b6) drop-shadow(0 0 3px #fff7b6); }
@media (hover:hover) { .together-game .dock:hover { outline:2px solid #15655c; outline-offset:-2px; } }
.together-game .dock.single[aria-disabled="true"] {
  border:2px dashed var(--rim); background:#e2d9c5; box-shadow:none; cursor:default;
}
.together-layer .crumb {
  position:absolute; width:4%; aspect-ratio:1.35; border-radius:50%; box-sizing:border-box;
  border:1px solid #542912; background:#ffe3a1; box-shadow:inset 0 -2px #cf8643;
}
.screen .pat-hint {
  display:none; pointer-events:none; position:absolute; left:50%; top:3%; translate:-50% 0;
  color:#fff7d8; background:#173125; border-radius:6px; padding:4px; z-index:4;
  font:700 12px/1.2 system-ui; white-space:pre;
}
.bezel:not(:has(.join-offer)) .screen:has(.pat[aria-keyshortcuts]:focus-visible:not([hidden])) .pat-hint { display:block; }
.together-layer .keepsake { position:absolute; inset:0; isolation:isolate; }
.screen:has(> img.keepsake) .together-layer .resting-keepsake { visibility:hidden; }
.outcome-display { position:absolute; inset:49% 14% 7% 31%; isolation:isolate; pointer-events:none; }
.porthole .together-game .outcome-display { inset-inline:29% 17%; }
.keepsake .outcome-display { inset:45% 8% 10% 54%; }
.resting-keepsake .outcome-display { inset:63% 6% 9% 68%; }
.porthole .resting-keepsake .outcome-display { inset-inline:67% 9%; }
.keepsake .field-play { --rim:#5c4a36; --light:#ffdc66; }
.keepsake .field-play .play-mark { border-width:1px; }
.keepsake .field-play .piece { z-index:2; filter:drop-shadow(0 1px #40301f88); }
.outcome-display .lead-fish { filter:drop-shadow(0 0 2px #fff8bb) drop-shadow(0 1px #b97029); }
/* A ledge supports the display when the floor is occupied. */
.screen:has(> .basket:not([hidden]), > .reveal:not(.gift), > .project[data-side="right"], .season > .vis.walk.rtl,
  > .habitat-home:not([hidden]) > .habitat-spot:nth-child(2) > .habitat-object:not([hidden]))
  .resting-keepsake { translate:-4% -40%; --ledge-opacity:1; }
.resting-keepsake[data-world="woodland"] { transform-origin:79% 77%; }
.resting-keepsake[data-world="woodland"]::before, .resting-keepsake .outcome-display::before {
  content:""; position:absolute; z-index:-1; opacity:var(--ledge-opacity, 0);
  right:4%; bottom:5%; width:92%; height:14%; border-radius:40%;
  background:#846747; box-shadow:inset 0 1px #e4bd7d, 0 2px #342c2580;
}
.resting-keepsake[data-world="woodland"]::before { width:25%; height:4%; bottom:10%; }
.resting-keepsake:is([data-world="pond"], [data-world="tidepool"]) .outcome-display::before {
  background:#697a6c; box-shadow:inset 0 1px #c6d0a9, 0 2px #24392780;
}
.resting-keepsake[data-world="nightsky"] .outcome-display::before {
  background:#655c78; box-shadow:inset 0 1px #b7a1bc, 0 2px #28213780;
}
.screen.dim .together-layer .keepsake { filter:brightness(.7); }

:is(.together-game,.together-layer) :is(.trail-map,.glint) { position:absolute; pointer-events:none; }
.trail-map { inset:0; width:100%; height:100%; fill:none; stroke-linejoin:round; stroke-linecap:round; }
.trail-map polyline { stroke-width:4; }
.trail-map polyline + polyline { stroke-width:2; }
.glint { width:8%; aspect-ratio:1; translate:-50% -50%; background:#115e58; z-index:3;
  clip-path:polygon(50% 0,65% 35%,100% 50%,65% 65%,50% 100%,35% 65%,0 50%,35% 35%); }
.glint::after { content:""; position:absolute; inset:30%; background:#fff; border-radius:50%; }
.together-game .piece.gap { filter:drop-shadow(0 0 2px #bb2800); outline:2px dashed #a7331b; border-radius:50%; }
.together-game .dock.bend { width:34%; height:27%; }
.together-layer .bitten { clip-path:polygon(0 0,100% 0,100% 36%,63% 42%,75% 55%,47% 62%,54% 76%,0 100%); }
.together-game .piece.gap { background:#fff5ce; }
.together-game .field-play .mat, .together-game .activity-body:has(> .finish-art.field-play) > .mat,
.together-game[data-beat=choose] .mat { inset:28% -4% -14%; }
.field-play .dock.pick { height:28%; width:28%; min-width:44px; }
.field-play .dock.binary { width:40%; }
/* Keep 44px hit boxes while giving clues and rounded corners a clear edge. */
.together-game .field-play .dock.pick { background:none; box-shadow:none; border:0; }
.field-play .dock.pick::before {
  content:""; position:absolute; inset:4px 0 5px; border:1px solid var(--rim); border-radius:inherit;
  background:linear-gradient(#fffef2,#ffefcf);
  box-shadow:0 2px var(--rim), inset 0 2px #fff, inset 0 -2px #b9703029;
}
.field-play .dock.pick:active::before { background:#ffdd8b; box-shadow:inset 0 2px 3px #65320042; }
.field-play .dock span { position:relative; }
.field-play .play-mark { position:absolute; translate:-50% -50%; box-sizing:border-box; border:2px solid var(--rim);
  border-radius:50%; background:#fff4dc; pointer-events:none; box-shadow:0 1px #40231254; }
.field-play .ring { background:#ebfcff4a; border-color:#26657b; }
.field-play .rod, .field-play .signal { border-radius:6px; background:#ae7549; }
.field-play .dot,.field-play .hole { background:var(--rim); }
.field-play .signal { background:#574793; }
.field-play .sand { background:#e6a450; }
.field-play .hot { background:var(--light); border-color:#873625; }
.field-play .ring.hot { background:#ffb22745; }
.field-play .lens-arc { border-color:#357d89; border-bottom-color:transparent; background:#ccf6dc52; }
.field-play .flock-path { border-color:#ad6855; border-style:dashed; background:none; }
.field-play .left-flank { border-right-color:transparent; rotate:-18deg; }
.field-play .right-flank { border-left-color:transparent; rotate:18deg; }
.field-play .flag { display:grid; place-items:center; z-index:4; font:bold 13px/1 system-ui; color:#312215; border-width:1px; }
.field-play .cell { background:#68bfec51; border-radius:5px; }
.field-play .quilt { border-radius:5px; background:repeating-linear-gradient(45deg,#b74f55 0 5px,#fc9a82 5px 10px); }
.field-play .quilt.nest { width:63%; height:21%; border-radius:45%; }
.field-play .quilt.tucked { box-shadow:0 -5px #ffbc93,0 -7px var(--rim); }
.together-game .piece.caught { z-index:4; }
.field-play .piece.fish.next { filter:drop-shadow(0 0 3px #fff99b) drop-shadow(0 1px 0 #ed9c18); }
.field-play .dot { z-index:3; }
.together-game .landing-ledge { z-index:2; }
.field-play .water { background:#7bc8d9; border-color:#26657b; border-radius:3px; }
`;
