// Exercise the same physical shell buttons the player gets. Inject failures at
// the transport boundary, leaving both rules and both card adapters untouched.
module.exports = async function storageChecks(p, load, press, invoke, shot) {
  const assert = require("node:assert/strict");
  const both = async (status, revision) => assert.ok(await p.evaluate(([status, revision]) =>
    Object.values(pair.pets).every(pet => pet.status === status && pet.view?.revision === revision),
    [status, revision]), status + " at revision " + revision);
  async function finish() {
    await invoke("join");
    await press(0);
    await p.evaluate(() => {
      const {bird, squirrel} = pair.pets;
      const click = (pet, index) => pet.card._modeButtons(pet.s)[index].click();
      for (const slot of [2,3,4]) click(bird, slot);
      const slot = 2 + squirrel.round.layout;
      for (const i of [slot,slot,3]) click(squirrel, i);
    });
  }
  await load(284);
  await p.evaluate(() => {
    for (const pet of Object.values(pair.pets)) {
      const save = pet.send;
      pet.requests = [];
      pet.send = async data => {
        pet.requests.push(data);
        if (pet.requests.length === 1) {
          if (pet === pair.pets.bird) save(data); // lost acknowledgement
          throw Error("offline"); // the other write never reached storage
        }
        return save(data);
      };
    }
  });
  await finish();
  await both("retry", 0);
  await shot("retry");
  assert.ok(await p.evaluate(() => Object.values(pair.pets).every(({s,card}) => {
    const retry = card._modeButtons(s)[5];
    return retry.getAttribute("aria-label") === "Retry saving" &&
      s.activity.panel.querySelector("p").textContent === "Not saved yet. Tap Save." && !retry.disabled;
  })));
  await p.locator("article").first().getByRole("button",{name:"Retry saving"}).click();
  await p.locator("article").last().getByRole("button",{name:"Retry saving"}).press("y");
  await both("saved", 1);
  assert.ok(await p.evaluate(() => Object.values(pair.pets).every(pet =>
    pet.requests.length === 2 && pet.requests[0] === pet.requests[1] && !pet.calls.length)));
  await press(7);
  await p.evaluate(() => pair.mount("teen"));
  await both(undefined, 1);
  assert.equal(await p.locator(".together-offer").count(), 0);
  // Simulate a second screen winning the revision race.
  await p.evaluate(() => {
    for (const pet of Object.values(pair.pets)) {
      const save = pet.send;
      pet.send = data => {
        save({...data,request_id:"9".repeat(32),approach:"B"});
        return save(data);
      };
    }
  });
  await finish();
  await both("conflict", 2);
  await shot("conflict");
  await press(7);
  assert.ok(await p.evaluate(() => Object.values(pair.pets).every(pet =>
    pet.s.screen.querySelector(".keepsake")?.dataset.route === "1")));
  await p.evaluate(() => {
    for (const pet of Object.values(pair.pets)) {
      pet.send = data => new Promise(resolve => {
        pet.deliver = () => resolve({result:"ok",version:1,revision:3,outcome:data.approach,tier:2,preference:null});
      });
    }
  });
  await finish();
  await both("saving", 2);
  await p.evaluate(() => {
    const {bird, squirrel} = pair.pets;
    bird.s.calling = true;
    squirrel.s.house.gameplay.pet_ref = "f".repeat(32);
    for (const pet of [bird,squirrel]) {
      pet.card._patSync(pet.s);
      pet.deliver();
    }
  });
  await both(undefined, 2);
  assert.ok(await p.evaluate(() => Object.values(pair.pets).every(({s,card}) =>
    !s.activity && !card._has(s,{group:"woodland"}) && !s.screen.querySelector(".together-actor"))));
  await p.evaluate(() => pair.mount("adult"));
  await p.evaluate(() => {
    const {bird, squirrel} = pair.pets;
    delete bird.s.house.gameplay.together;
    squirrel.s.house.gameplay.together.version = 2;
    for (const pet of [bird,squirrel]) pet.send = () => { pet.unexpected = true; };
  });
  await finish();
  assert.ok(await p.evaluate(() => Object.values(pair.pets).every(pet =>
    pet.status === "local" && !pet.unexpected && !pet.view)));
  await press(7);
  await p.evaluate(() => pair.mount("child"));
  for (const field of ["resting","asleep","sick","lightsOut","calling","egg","visitor","linking"]) {
    assert.ok(await p.evaluate(key => Object.values(pair.pets).every(pet => {
      const {s,card} = pet;
      const old = s[key];
      s[key] = true;
      pet.join();
      if (pet.round) return false;
      s[key] = old;
      pet.join();
      if (!pet.round) return false;
      s[key] = true;
      card._patSync(s);
      s[key] = old;
      return !pet.round && !s.activity && pet.view.revision === 2;
    }),field),field);
  }
  await invoke("join");
  await press(0);
  assert.ok(await p.evaluate(() => Object.values(pair.pets).every(pet => {
    pet.card.remove();
    return !pet.round && !pet.s.activity && !pet.card._has(pet.s,{group:"woodland"});
  })));
  await load(330);
  for (let n = 1; n <= 3; n++) {
    await finish();
    await both("saved",n);
    await press(7);
  }
  for (const favorite of [true,true,false]) {
    await p.getByRole("button",{name:"Next visit"}).click();
    assert.ok(await p.evaluate(favorite => Object.entries(pair.pets).every(([id,pet]) => {
      const label = WoodlandRules.routes[id][favorite ? 0 : 1];
      return pet.s.screen.querySelector(".together-offer")?.getAttribute("aria-description").startsWith(label);
    }),favorite));
  }
  console.log("Retry, lost reply, remount, conflict, care priority, stale replies, detach, mixed versions and rotation passed");
};
