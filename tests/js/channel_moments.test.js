const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { SRC } = require("../../scripts/build-card");

const start = Date.parse("2026-12-04T12:00:00Z");
const eventAt = (time, type = "house_moment") => ({ type, at: new Date(time).toISOString() });
const copy = fs.readFileSync(`${SRC}/ui-copy.js`, "utf8");
const constants = copy.match(/^const (?:MOMENTS_KEPT|CHANNEL_MOMENT_\w+|MEDIA_MOMENTS|momentKey) = [^\n]+/gm);
const cardSource = ["card-base.js", "card-build.js"].map((part) => fs.readFileSync(`${SRC}/${part}`, "utf8"));

function fixture() {
  let now = start;
  const heard = [];
  const Card = vm.runInNewContext([...constants, ...cardSource, "HatchPetCardBuild"].join("\n"), {
    HTMLElement: class {},
    sharedScreen: () => false,
    serverNow: () => now,
  });
  const card = new Card();
  for (const name of ["_powerNews", "_dirSync", "_dirView", "_stop", "_openOnSync", "_redraw"]) card[name] = () => {};
  card._channelMoment = (_, event) => heard.push(event);
  const slide = {};
  return {
    slide, heard,
    setTime: (time) => { now = time; },
    push: (moment) => card._channel(slide, { moment }),
    snapshot: (moments, media) => card._channel(slide, { moments, house: { media } }),
    reset: () => card._resetChannel(slide),
  };
}

test("snapshot and live duplicates are quiet, and out-of-order new events still speak", () => {
  const f = fixture();
  const snapshotOnly = eventAt(start - 500);
  const media = eventAt(start + 200, "watching");
  f.snapshot([snapshotOnly, media], media);
  f.push(snapshotOnly);
  f.push(media);
  f.push(eventAt(start + 200, "listening")); // media's wire identity is its timestamp
  const newer = eventAt(start - 100);
  const older = eventAt(start - 700);
  f.push(newer);
  f.push(older);
  f.snapshot([older, newer]);
  f.push(newer);
  assert.deepEqual(f.heard, [newer, older]);
  f.reset();
  f.push(newer);
  assert.deepEqual(f.heard, [newer, older, newer]);
});

test("keys expire by event time and invalid or clearly future events never speak", () => {
  const f = fixture();
  f.push(eventAt(start - 1));
  f.push(eventAt(start - 9000, "watching"));
  f.setTime(start + 7000);
  const invalid = { type: "watching", at: "not a timestamp" };
  f.push(invalid);
  f.push(eventAt(start + 12001, "watching"));
  f.push(eventAt(start + 12001));
  assert.equal(f.slide.channelMomentKeys.size, 1);
  assert.equal(f.slide.privateMoments.length, 1);
  assert.equal(f.heard.length, 2);
});

test("long sessions and bursts keep a bounded history and recover after expiry", () => {
  const f = fixture();
  for (let i = 0; i < 10_000; i++) {
    f.setTime(start + i * 1000);
    f.push(eventAt(start + i * 1000));
    f.push(eventAt(start + i * 1000, "watching"));
  }
  assert.equal(f.slide.privateMoments.length, 10);
  assert.equal(f.slide.channelMomentKeys.size, 30);
  const burst = start + 10_010_000;
  f.setTime(burst);
  for (let i = 0; i < 100; i++) f.push(eventAt(burst + i, "watching"));
  assert.equal(f.slide.channelMomentKeys.size, 64);
  const before = f.heard.length;
  f.setTime(burst + 15_065);
  f.push(eventAt(burst + 99, "watching")); // burst replay after some keys have expired
  assert.equal(f.heard.length, before);
  f.push(eventAt(burst + 15_065, "watching"));
  assert.equal(f.heard.length, before + 1);
});
