import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { fixturesInUse, floorInWorld, householdSleep, toWorld, streetLocator, streetNavigation, type HouseRoutineSpot, type WalkPoint } from "../../../shared/layout/index.ts";
import { loadStreetData, streetContext } from "./street-paths-context.ts";

const clock = (m: number): string => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

// A full lockdown day in the Almagro flat on the mechanical rules alone, minute by minute from the session's 07:00.
async function almagroDay() {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  await loadStreetData(project);
  const city = streetContext(project)()!.city;
  const home = city.places.get("home-mara-julian")!;
  const locate = streetLocator(city, project, streetNavigation(city, project).resolve);
  const fixtures = floorInWorld(home.building, home.floor).fixtures ?? [];
  const day = new Map(home.members.map((person) => [person.id, Array.from({ length: 1440 }, (_, i) => {
    const minute = (420 + i) % 1440;
    return { minute, activity: locate.housePhase(home.id, minute, person.id), spot: locate.houseSpot(home.id, person.id, minute) };
  })]));
  return { project, home, locate, fixtures, day };
}

test("Mara and Julián live a whole lockdown day in their flat, with the sofa only in the evening", async () => {
  const { project, home, locate, fixtures, day } = await almagroDay();
  assert.deepEqual(home.members.map((person) => person.trips?.length ?? 0), [0, 0], "nobody walks to their own flat's common area");
  const asleep = householdSleep(project);
  const floor = floorInWorld(home.building, home.floor), rooms = home.building.plan.floors[home.floor]!;
  const suite = floor.passages.find(p => rooms[p.room!]?.type === "bath");
  assert.ok(suite?.via && floor.frame);
  assert.equal(rooms[suite.via.room!]?.type, "bedroom");
  const bathDoor = toWorld(floor.frame, suite.door);
  for (const [id, minutes] of day) {
    for (const { spot, minute } of minutes)
      assert.equal(asleep(id, home.id, minute), spot?.posture === "sleeping", id + " at " + clock(minute));
    assert.ok(minutes.every(({ spot }) => spot), id + " always has a place in the flat");
    const awake = minutes.filter(({ spot }) => spot?.posture !== "sleeping");
    const sofa = awake.filter(({ spot }) => spot?.rest?.kind === "sofa");
    assert.ok(sofa.length <= awake.length / 4, `${id} sits on the sofa ${sofa.length} of ${awake.length} waking minutes`);
    assert.ok(sofa.every(({ minute }) => minute >= 19 * 60), id + " sits on the sofa only in the evening: " + sofa.map((s) => clock(s.minute))[0]);
    const used = new Set(minutes.flatMap(({ spot }) => [...fixturesInUse(fixtures, [{ at: spot!.at, walking: false, seated: spot!.posture === "seated" }])]
      .map((fixture) => fixture.replace(/^[\d.]+:/u, ""))));
    assert.ok(used.size >= 4, `${id} uses ${[...used].join(", ")}`);
    // Every change of place is a walk through the flat, never a jump.
    const anchor = locate(home.id, id), walk = !anchor.offstage && anchor.indoor;
    assert.ok(walk, id + " walks indoors");
    const point = (s: HouseRoutineSpot): WalkPoint => ({ at: [s.at[0], s.floorY, s.at[2]], inside: s.inside, aisleX: s.aisleX });
    for (const [i, { spot, minute }] of minutes.entries()) {
      const before = minutes[i - 1]?.spot;
      if (!before || !spot || (before.at.every((n, k) => Math.abs(n - (spot.at[k] ?? 0)) < 1e-6))) continue;
      assert.equal(spot.inside.id, before.inside.id, `${id} stays in the building at ${clock(minute)}`);
      const route = walk(point(before), point(spot)), legs = route.legs ?? [];
      if (spot.room === "bath" || before.room === "bath") {
        const length = legs.reduce((sum, leg) => sum + leg.span, 0);
        let distance = 0;
        assert.ok(legs.some(leg => {
          distance += leg.span;
          const { at } = route(distance / length);
          return Math.hypot(at[0] - bathDoor[0], at[2] - bathDoor[2]) < .001;
        }), id + " uses the en suite doorway at " + clock(minute));
      }
      assert.ok(legs.reduce((sum, leg) => sum + leg.span, 0) > .05, `${id} walks to ${minutes[i]?.activity} at ${clock(minute)}`);
    }
  }
  const at = (id: string, time: number) => day.get(id)!.find(({ minute }) => minute === time)!;
  const covers = ["mara", "julian"].map(id => at(id, 60).spot?.cover);
  assert.ok(covers[0] && covers[1] && covers[0].id === covers[1].id && covers[0].offset * covers[1].offset < 0);
  assert.equal(asleep("mara", project.id, 60), true);
  assert.equal(asleep("visitor", home.id, 60), false);
  assert.equal(asleep("julian", "outside", 60), false);
  assert.deepEqual(["mara", "julian"].map(id => asleep(id, home.id, 7 * 60 + 20)), [false, true]);
  // The day the story asks for: Mara teaching at the table on her laptop, Julián at his repair, lunch and dinner together.
  assert.equal(at("mara", 9 * 60 + 30).spot?.rest?.kind, "desk");
  assert.equal(at("julian", 10 * 60).spot?.rest?.act, "tinker");
  for (const time of [8 * 60 + 15, 13 * 60 + 15, 21 * 60 + 30])
    for (const id of ["mara", "julian"]) assert.equal(at(id, time).activity, "eat", `${id} eats at ${clock(time)}`);
  assert.ok([12 * 60 + 30, 20 * 60 + 45].every((time) => at("julian", time).spot?.rest?.kind === "stove"), "Julián cooks lunch and dinner");
  assert.equal(at("mara", 20 * 60 + 45).spot?.rest?.act, "wash", "Mara helps with dinner at the sink");
  assert.ok(day.get("julian")!.some(({ activity }) => activity === "nap") && day.get("mara")!.some(({ activity }) => activity === "call"));
  // From 20:53 for the 21:00 applause for health workers, side by side at the living room's windows.
  const clapping = ["mara", "julian"].map((id) => at(id, 21 * 60 + 1).spot!);
  assert.ok(clapping.every((s) => s.rest?.act === "applaud" && s.posture === "standing"));
  assert.ok(Math.hypot(clapping[0]!.at[0] - clapping[1]!.at[0], clapping[0]!.at[2] - clapping[1]!.at[2]) > .3, "two places at the window");
  assert.deepEqual(project.teams.find((team) => team.id === home.id)?.homeDay?.moments?.map((m) => m.at), ["20:53"]);
  // After dinner Mara shows Julián a meme on the sofa beside him and he laughs; his game lights the TV.
  const meme = at("mara", 22 * 60 + 28).spot!, laugh = at("julian", 22 * 60 + 28).spot!;
  assert.deepEqual([meme.rest?.act, laugh.rest?.act], ["meme", "laugh"]);
  assert.ok(Math.hypot(meme.at[0] - laugh.at[0], meme.at[2] - laugh.at[2]) < 1.2, "side by side on the sofa");
  const game = at("julian", 19 * 60 + 30).spot!;
  assert.equal(game.rest?.act, "game");
  assert.ok([...fixturesInUse(fixtures, [{ at: game.at, walking: false, seated: true }])].some((id) => id.endsWith("kit/tv")), "the TV is on");
}, 120_000);

test("Palacio Raggio has four separate homes and two households live in neighbouring buildings", async () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  await loadStreetData(project);
  const city = streetContext(project)()!.city;
  const locate = streetLocator(city, project, streetNavigation(city, project).resolve);
  const block = city.places.get("home-mara-julian")!.building;
  assert.equal(block.unitSites.length, 4);
  for (const [id, floor] of Object.entries({ "home-vega": 2, "home-mara-julian": 3, "home-rosa": 4, "home-ines-tomas": 5 })) {
    const flat = city.places.get(id)!;
    assert.equal(flat.building, block);
    assert.equal(flat.floor, floor);
    const residents = block.plan.floors[floor]!.flatMap(r => r.people.map(p => p.id));
    assert.deepEqual(residents.sort(), flat.members.map(p => p.id).sort());
    for (const person of flat.members) {
      assert.equal(locate.houseSpot(id, person.id, 240)?.inside.floor, floor);
    }
  }
  const nearby = ["home-sosa", "home-nico"].map(id => city.places.get(id)!);
  assert.equal(new Set([block, ...nearby.map(s => s.building)]).size, 3);
  assert.ok(nearby.every(s => Math.hypot(s.building.x - block.x, s.building.z - block.z) < 40));
  // Every household (in Palacio Raggio and in neighbouring buildings) stays strictly on its own floor with porteno finish.
  for (const id of ["home-vega", "home-mara-julian", "home-rosa", "home-ines-tomas", "home-sosa", "home-nico"]) {
    const flat = city.places.get(id)!;
    assert.ok(flat.building.finish?.calefon, id + " carries porteno interior finish");
    for (const person of flat.members) {
      for (let m = 0; m < 1440; m += 30) {
        const spot = locate.houseSpot(id, person.id, m);
        if (!spot) continue;
        assert.equal(spot.inside.id, flat.building.id, `${person.id} stays in own building at ${clock(m)}`);
        assert.equal(spot.inside.floor, flat.floor, `${person.id} stays on own floor ${flat.floor} at ${clock(m)}`);
      }
    }
  }
  for (const id of ["lucia", "vale", "tomas", "nico"]) {
    const visitor = locate("dia-market", id);
    assert.ok("inside" in visitor && visitor.inside?.id === "dia-market", id);
  }
});

test("a family bedroom on one floor preserves the other flat's lounge, balcony and doorway", async () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  await loadStreetData(project);
  const city = streetContext(project)()!.city;
  const family = city.places.get("home-vega")!, couple = city.places.get("home-mara-julian")!;
  assert.equal(family.building, couple.building);
  const beds = family.building.plan.floors[family.floor]!.filter(r => r.type === "bedroom");
  assert.deepEqual(beds.map(room => room.people.map(p => p.id).sort()).sort(), [["alma"], ["diego", "lucia"]]);
  const kitchen = floorInWorld(family.building, family.floor).passages
    .find(p => family.building.plan.floors[family.floor]![p.room!]?.type === "kitchen");
  assert.ok((kitchen?.homePlaces?.filter(p => p.rest?.kind === "table").length ?? 0) >= family.members.length);
  const upstairs = floorInWorld(couple.building, couple.floor);
  const living = upstairs.passages.find(p => couple.building.plan.floors[couple.floor]![p.room!]?.type === "living");
  assert.equal(living?.balconies?.length, 2);
  assert.equal(living?.homePlaces?.filter(p => p.rest?.kind === "sofa").length, 2);
  assert.ok(living && living.door[0] > living.bounds[0] && living.door[0] < living.bounds[1]);
});
