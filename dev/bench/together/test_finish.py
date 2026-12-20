"""Standalone bench checks with the actual PetState and a synthetic HA boundary."""

import asyncio
import copy
from importlib import import_module
import json
from pathlib import Path
import subprocess
import sys
from types import ModuleType, SimpleNamespace
import unittest

# Import the HA-free modules without executing the integration's HA entry point.
HERE = Path(__file__).resolve().parent
package = ModuleType("_woodland_bench")
package.__path__ = [str(HERE.parents[2] / "custom_components" / "virtual_pet")]


def resolve(pet, connection, entity, *, control):
    if (
        connection.allowed
        and entity == "sensor.bench_0_life_stage"
        and control == "button.play"
    ):
        return pet
    return None


WRITER = SimpleNamespace(allowed=True, user=SimpleNamespace(system_generated=True))
READER = SimpleNamespace(allowed=False)

package.activity_support = SimpleNamespace(
    pet_for=resolve,
    incarnation=lambda pet: f"{pet.state.generation:032x}",
    gameplay_lock=lambda pet: pet.gameplay_lock,
)
sys.modules[package.__name__] = package
model = import_module(package.__name__ + ".model")
together = import_module(package.__name__ + ".together")


class Companion:
    def __init__(self):
        self.state = model.PetState("Practice", 1, 2, age_hours=360, species="bird")
        self.gameplay_lock = asyncio.Lock()
        self.privacy = True
        self.world = "woodland"
        self.valid = True
        self.disk = None
        self.writes = self.published = 0
        self.started = asyncio.Event()
        self.release = asyncio.Event()
        self.release.set()
        self.failure = False
        self.queued = 0

    def _current(self):
        return self.valid

    def _open_wish(self):
        return None

    async def async_save_now(self, *, snapshot):
        candidate = copy.deepcopy(snapshot())
        self.started.set()
        await self.release.wait()
        if self.failure:
            raise OSError("unavailable")
        self.disk = candidate
        self.writes += 1

    def _save(self):
        self.queued += 1

    def _publish(self):
        assert self.state.to_dict()["together"] == self.disk["together"]
        self.published += 1


class Finish(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.pet = Companion()
        self.request = dict(
            version=1,
            revision=0,
            pet_ref=package.activity_support.incarnation(self.pet),
            entity_id="sensor.bench_0_life_stage",
            activity_id="nest",
            stage="adult",
            approach="A",
            request_id="a" * 32,
        )

    async def send(self, **changes):
        return await together.finish(self.pet, WRITER, self.request | changes)

    async def test_only_known_fields_activities_and_control(self):
        self.assertEqual(
            await together.finish(self.pet, READER, self.request),
            {"result": "forbidden"},
        )
        for changes in [
            {"answer": "private"},
            {"reward": 1},
            {"tier": 2},
            {"stage": "egg"},
            {"entity_id": "button.test"},
            {"request_id": "x" * 32},
            {"pet_ref": 7},
            {"revision": True},
            {"revision": 1.0},
            {"version": True},
            {"version": 2},
            {"revision": -1},
            {"revision": 2**53},
            {"approach": ["A"]},
            {"approach": "C"},
            {"activity_id": "pantry"},
            {"activity_id": "unknown"},
        ]:
            with self.subTest(field=next(iter(changes))):
                self.assertEqual(await self.send(**changes), {"result": "illegal"})
        self.pet.world = "pond"
        self.assertEqual(await self.send(), {"result": "illegal"})
        self.assertEqual(self.pet.writes, 0)

    async def test_care_and_stale_identity(self):
        for field, value in [
            ("sick", True),
            ("asleep", True),
            ("call", {}),
            ("age_hours", 0),
            ("age_hours", 130),
            ("lights_out", True),
            ("resting", True),
            ("away", True),
        ]:
            state = self.pet.state
            old = getattr(state, field)
            setattr(state, field, value)
            self.assertEqual(await self.send(), {"result": "not_now"})
            setattr(state, field, old)
        self.assertEqual(await self.send(pet_ref="f" * 32), {"result": "pet_changed"})
        self.assertEqual(self.pet.writes, 0)
        self.pet.state.away = True
        self.pet.privacy = False
        self.assertEqual((await self.send())["result"], "ok")

    async def test_lost_reply_restart_and_later_screen(self):
        before = self.pet.state.to_dict()
        first = await self.send()
        self.assertEqual(
            first,
            dict(
                result="ok", version=1, revision=1, tier=1, preference=None, outcome="A"
            ),
        )
        self.assertEqual(
            self.pet.disk, before | {"together": self.pet.disk["together"]}
        )
        self.pet.state = model.PetState.from_dict(self.pet.disk)
        self.assertEqual(await self.send(), first)
        for change in [dict(approach="B"), dict(revision=1), dict(stage="teen")]:
            self.assertEqual(await self.send(**change), {"result": "illegal"})
        second = await self.send(revision=1, request_id="b" * 32, approach="B")
        self.assertEqual(await self.send(), second | {"result": "changed"})
        self.assertEqual((self.pet.writes, self.pet.published), (2, 2))

    async def test_two_screens_during_delayed_write(self):
        pet = self.pet
        pet.release.clear()
        first = asyncio.create_task(self.send())
        await asyncio.wait_for(pet.started.wait(), 1)
        second = asyncio.create_task(self.send(request_id="b" * 32, approach="B"))
        duplicate = asyncio.create_task(self.send())
        await asyncio.sleep(0)
        self.assertFalse(second.done())
        self.assertEqual(together.view(pet)["tier"], 0)
        pet.release.set()
        answer = await first
        self.assertEqual(await second, answer | {"result": "changed"})
        self.assertEqual(await duplicate, answer)
        self.assertEqual((pet.writes, pet.published), (1, 1))

    async def test_failure_keeps_last_view_and_same_payload_retries(self):
        await self.send()
        self.pet.failure = True
        before = together.view(self.pet)
        saved = copy.deepcopy(self.pet.disk)
        data = dict(revision=1, request_id="b" * 32, approach="B")
        with self.assertRaises(OSError):
            await self.send(**data)
        self.assertEqual(together.view(self.pet), before)
        self.assertEqual(self.pet.disk, saved)
        # RequiredStore keeps pending care intact. A failed finish must
        # leave the ordinary save queue alone.
        self.assertEqual(self.pet.queued, 0)
        self.assertEqual(self.pet.published, 1)
        self.pet.failure = False
        self.assertEqual((await self.send(**data))["outcome"], "B")
        self.assertEqual((self.pet.writes, self.pet.published), (2, 2))

    async def test_replacement_during_save_cannot_publish(self):
        pet = self.pet
        pet.release.clear()
        pending = asyncio.create_task(self.send())
        await asyncio.wait_for(pet.started.wait(), 1)
        pet.state = copy.deepcopy(pet.state)
        pet.state.generation += 1
        pet.release.set()
        self.assertEqual(await pending, {"result": "pet_changed"})
        self.assertEqual(pet.published, 0)
        pet.state.unknown = {"together": pet.disk["together"]}
        self.assertEqual(together.view(pet)["revision"], 0)
        self.assertEqual(await self.send(), {"result": "pet_changed"})

    async def test_unknown_versions_and_damaged_records_are_read_only(self):
        await self.send()
        saved = self.pet.disk["together"]
        for value in [
            None,
            saved | {"version": 2},
            saved | {"version": True},
            saved | {"history": ["X"]},
            saved | {"revision": True},
            saved | {"digest": ""},
        ]:
            self.pet.state.unknown["together"] = copy.deepcopy(value)
            self.assertIsNone(together.view(self.pet))
            self.assertEqual(await self.send(), {"result": "unsupported"})
            self.assertEqual(self.pet.state.unknown["together"], value)

    async def test_stage_change_and_independent_pets(self):
        self.pet.state.age_hours = 130
        await self.send(stage="teen")
        self.pet.state.age_hours = 360
        self.assertEqual(together.view(self.pet)["outcome"], "A")
        other = Companion()
        await together.finish(other, WRITER, self.request | {"approach": "B"})
        self.assertEqual(together.view(other)["outcome"], "B")
        self.assertEqual(together.view(self.pet)["outcome"], "A")

    async def test_browser_protocol_matches_python_for_all_pets(self):
        # Run the exported client and offline coordinator against the same
        # sequence, replay its exact requests into Python, compare all views.
        script = """
        const E = require('./engine'), P = require('./practice');
        (async () => {
          const runs = {};
          for (const species of Object.keys(E.activities)) {
            const ref = process.argv[1], server = P.create(species, ref);
            runs[species] = [];
            for (const choice of 'AABABBBB') {
              const game = E.open({species, entity_id:'sensor.bench_0_life_stage',
                pet_ref:ref, stage:'adult', layout:0, view:server.view(), active:()=>true,
                send:data=>{const result=server.finish(data); runs[species].push([data,result]); return result},
                update:()=>{}});
              const routes = {
                bird:['aab','baba'], squirrel:['aaaa','bba'], deer:['aaab','bbba'],
                fox:['aab','aba'], bananaslug:['aabba','babab'],
              };
              const route = routes[species]?.[Number(choice==='B')] ?? require('./solve')(species,Number(choice==='B'));
              for (const key of route) game.play(key);
              if (species==='bird') game.play('tuck');
              await Promise.resolve();
              if (game.status!=='saved') throw Error('round incomplete');
            }
          }
          console.log(JSON.stringify(runs));
        })();
        """
        runs = json.loads(
            subprocess.check_output(
                ["node", "-e", script, self.request["pet_ref"]], cwd=HERE
            )
        )
        for species, turns in runs.items():
            pet = Companion()
            pet.state.species = species
            pet.world = together.WORLDS[species]
            for data, expected in turns:
                self.assertEqual(await together.finish(pet, WRITER, data), expected)
                self.assertLessEqual(len(pet.disk["together"]["history"]), 5)
            self.assertEqual(
                together.view(pet),
                dict(version=1, tier=3, outcome="B", preference="B", revision=8),
            )


if __name__ == "__main__":
    unittest.main()
