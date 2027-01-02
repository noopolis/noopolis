// The scene presets (SCENES_DESIGN.md at the ecosystem root): each is a real place in a real city with its cast living
// and working there, opened with the Clothing and Banking packages and every character dressed and carrying items.
import assert from "node:assert/strict";
import { test } from "vitest";
import { bankingInstalled, clothingInstalled, compileProject, innerParts, parseWorldSource, teamSetup, tickMinutes, validateSociety, type Society } from "@noopolis/model";
import { cityMapScene } from "../../worlds/contract/index.ts";
import { liveSessionFiles, sessionInput } from "../live/index.ts";
import { registryEntries } from "#registry";
import { registryDocument } from "./projects.ts";

const scenes = registryEntries.filter((entry) => entry.tags.includes("scene"));
const minute = (clock: string): number => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));

test("every scene preset starts with clothing and banking, and dresses and equips each character", () => {
  assert.ok(scenes.length >= 2, scenes.map((entry) => entry.slug).join(", "));
  for (const entry of scenes) {
    const project = validateSociety(registryDocument("society/" + entry.slug));
    assert.ok(clothingInstalled(project) && bankingInstalled(project), entry.slug);
    for (const person of project.people) {
      assert.ok(person.clothes?.preset || Object.keys(person.clothes?.worn ?? {}).length, entry.slug + " dresses " + person.id);
      assert.ok(person.items?.length, entry.slug + " gives " + person.id + " items");
    }
    project.population = undefined;
    const session = Object.entries(compileProject(project, liveSessionFiles)).find(([name]) => name.endsWith("live-session.json"))?.[1];
    assert.deepEqual((JSON.parse(String(session)) as { warnings: string[] }).warnings, [], entry.slug + " compiles every trip");
  }
});

test("Office day puts eight coworkers at their desks in the NDSM-loods hall, with a kitchen and its coffee machine", () => {
  const project = validateSociety(registryDocument("society/scene-office-day"));
  project.population = undefined;
  const office = cityMapScene(project, false, false).buildings.get("slipway-office");
  assert.equal(office?.plan.floors[0]?.[0]?.name, "Shipyard Nave", "the office takes the NDSM-loods hall");
  assert.equal(project.people.filter((person) => person.teamIds.includes("slipway-office")).length, 8);
  const bundles = project.teams.find((team) => team.id === "slipway-office")?.bundles ?? [];
  assert.deepEqual(bundles.map((b) => b.bundle), ["room-with-rules", "machine", "network-access"]);
  assert.deepEqual(bundles[0]?.params?.["spots"], ["desks", "kitchen"]);
});

test("Brewed Awakening sits in the Fernsehturm's Sphere, staffed by Crema-12 and Max, and Gus rides the lift up as it opens, by 07:15", () => {
  const project: Society = validateSociety(registryDocument("society/scene-brewed-awakening"));
  project.population = undefined;
  const cafe = cityMapScene(project, false, false).buildings.get("brewed-awakening");
  assert.ok(cafe?.frame, "the café is laid out on a real building");
  assert.equal(cafe.frame.guestFloor, 2, "guests are served up in the Sphere");
  assert.ok(cafe.frame.lifts?.length, "the tower's lift serves it");
  assert.deepEqual(project.worldFocus, { place: "brewed-awakening", floor: 2, lock: true }, "the scene opens locked on the Sphere");
  // Gus and Dev live in real blocks of flats a short walk away (under 300 m, about four minutes).
  const metres = 368 / (cafe.shell.base + cafe.shell.height), scene = cityMapScene(project, false, false);
  for (const home of ["home-hayes", "home-ledger"]) {
    const flat = scene.buildings.get(home)!, walk = Math.hypot(flat.x - cafe.x, flat.z - cafe.z) * metres;
    assert.ok(walk < 300, home + " is " + Math.round(walk) + " m from the tower");
    assert.ok(flat.plan.floors.length >= 4, home + " is a block of flats (" + flat.plan.floors.length + " floors)");
  }
  const sphere = cafe.plan.floors[2]?.flatMap((room) => room.people.map((person) => person.id)) ?? [];
  assert.deepEqual(sphere.sort(), ["crema-12", "max-blackwood"]);

  // The 40 s lift is timed at the 5 s street tick, as the Fernsehturm's own test does.
  project.liveSession = { ...project.liveSession, simSecondsPerTick: 5 };
  const input = sessionInput(compileProject(project, liveSessionFiles));
  const world = parseWorldSource(input.world, input.worldFiles);
  const route = Object.values(world.routes ?? {}).find((r) => r.from === "home-ledger" && r.to === "brewed-awakening");
  const ride = route?.["ride"];
  assert.equal(ride && typeof ride === "object" && "line" in ride ? ride.line : undefined, "lift/brewed-awakening/main-lift", "Gus rides the tower's lift");
  const paper = project.people.find((person) => person.id === "gus-ledger")?.trips?.find((trip) => trip.to === "brewed-awakening");
  const arrives = minute(paper?.departure ?? "") + (route?.travel_ticks ?? 0) * tickMinutes(world.clock);
  // The first guest is seated and served within the scene's first 20 minutes at 1x (the service takes about three).
  assert.ok(arrives >= 420 && arrives <= 435, "Gus arrives at " + Math.floor(arrives / 60) + ":" + String(Math.round(arrives % 60)).padStart(2, "0"));
});

test("Brewed Awakening's talk knows the jobs: Crema-12 makes the drinks at the counter, Max takes orders, serves and takes payment", () => {
  const people = validateSociety(registryDocument("society/scene-brewed-awakening")).people;
  const duties = (id: string): string => { const p = people.find((person) => person.id === id); return [p?.role, p?.story, p?.instructions].join(" "); };
  assert.match(duties("crema-12"), /at the counter/);
  assert.match(duties("crema-12"), /never leaves it/);
  assert.match(duties("crema-12"), /grind, pull shots, steam milk/);
  assert.match(duties("max-blackwood"), /Take the orders and call them to Crema-12, carry the drinks out on your tray, clear the cups and take payment/);
});

test("Brewed Awakening ships with Payroll: its till pays Crema-12 and Max a wage at 18:00", () => {
  const project = validateSociety(registryDocument("society/scene-brewed-awakening"));
  const cafe = project.teams.find((team) => team.id === "brewed-awakening");
  assert.ok(cafe);
  const setup = teamSetup(project, cafe);
  assert.deepEqual([setup.till, setup.wages], [500, { sum: 60, hour: 18 }]);
  assert.deepEqual(setup.staff, ["crema-12", "max-blackwood"]);
});

test("Covid couple opens on Mara and Julián in Almagro, each one person whose mind is a Jungian council", () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  assert.deepEqual(project.people.slice(0, 2).map((person) => person.name), ["Mara", "Julián"]);
  const places = project.teams.filter((team) => team.groupType !== "Circle");
  assert.equal(project.worldFocus?.place, "home-mara-julian");
  assert.deepEqual(places[0]?.bundles?.[0]?.params?.["spots"], ["open room"], "one open room, so each hears the other in full");
  const [mara, julian] = project.people;
  assert.deepEqual(innerParts(mara!).map((part) => part.name), ["Persona", "Ego", "Shadow", "Self", "Animus"]);
  assert.deepEqual(innerParts(julian!).map((part) => part.name), ["Persona", "Ego", "Shadow", "Self", "Anima"]);
  // The secret is the Shadow's alone: no other part, and nothing Julián says of himself, holds it.
  const holders = innerParts(julian!).filter((part) => /rent/i.test(part.voice)).map((part) => part.name);
  assert.deepEqual(holders, ["Shadow"]);
  assert.doesNotMatch([julian!.story, julian!.goal, julian!.seed ?? "", julian!.instructions].join(" "), /rent|brother|loan/i);
  // Ready on the first chat model in Providers: no part and no person needs a model picked by hand.
  assert.ok(project.people.every((person) => person.mind?.body !== "llm" && !person.mind?.model));
  assert.equal(project.people.length, 13);
  for (const person of project.people)
    assert.ok((person.seed ?? "").split("\n").filter((line) => line.trim().startsWith("- ")).length >= 5, person.id + " has deep memories");
  // Nobody lives at work: each person has one household, and a bed in it.
  for (const person of project.people)
    assert.equal(project.teams.filter((team) => team.groupType === "Household" && person.teamIds.includes(team.id)).length, 1, person.id);
  assert.ok(project.teams.some((team) => team.id === "same-post"), "SAME Health Post stands in Almagro");
  assert.ok(project.contagion && project.contagion.initialInfected.includes("nico") && project.contagion.responders.includes("elena"));
});

test("Clank & Slop works on one floor of the Leipziger Straße tower, in the middle of its area: a walled room per desk, an office per editor and the conference room", () => {
  const project = validateSociety(registryDocument("society/scene-clank-and-slop"));
  project.population = undefined;
  const scene = cityMapScene(project, false, false), house = scene.buildings.get("clank-and-slop");
  const floors = house?.plan.floors.map((floor) => floor.map((room) => room.name + (room.people.length ? " " + room.people.length : "")));
  assert.deepEqual(floors, [
    ["Lobby", "Coffee corner", "Post room", "Back issues", "Paper store", "Security desk"],
    ["Brass's office 1", "Spike's office 1", "Conference room", "Research desk 2", "Newsroom 6", "Production · board wall 3"],
  ], "the whole newsroom works on one floor, each desk in a room of its own sized for its people");
  assert.equal(house?.plan.floors[1]?.reduce((sum, room) => sum + room.people.length, 0), 13);
  assert.equal(house?.plan.floors[1]?.find((room) => room.name === "Conference room")?.type, "meeting", "the conferences meet there");
  // The floors keep their own heights, so the camera opens on the newsroom, not part way up the 79 m tower.
  assert.ok(house?.frame?.customLevels);
  assert.ok((house?.frame?.levels[1] ?? Infinity) < 3, "the newsroom floor is the first over the lobby");
  // The tower stands in the middle of the simulated area, with city on every side.
  const [l, r, n, f] = scene.bounds, frame = house?.frame;
  assert.ok(frame);
  assert.ok(Math.abs(frame.x - (l + r) / 2) < (r - l) * .1 && Math.abs(frame.z - (n + f) / 2) < (f - n) * .1,
    `the tower (${frame.x.toFixed(0)}, ${frame.z.toFixed(0)}) stands in the middle of [${[l, r, n, f].map((v) => v.toFixed(0)).join(", ")}]`);
  assert.equal(project.people.length, 13);
  assert.ok(project.people.every((person) => person.mind?.voice), "everyone speaks when a model is set up");
  // Everyone meets in the conference room at 09:30 and 14:30; the release huddle closes the day before 18:00.
  const at = (clock: string): string[] => project.people
    .filter((person) => person.trips?.some((trip) => trip.to === "clank-and-slop/common" && trip.departure === clock))
    .map((person) => person.id);
  assert.equal(at("09:28").length, 13);
  assert.equal(at("14:28").length, 13);
  assert.deepEqual(at("17:30").sort(), ["brass", "caslon", "ledger", "pressman", "spike"]);
  const out = project.people.flatMap((person) => person.trips ?? []).filter((trip) => trip.from.startsWith("cs-") && !trip.to.startsWith("clank") && !trip.to.startsWith("home"));
  assert.deepEqual([...new Set(out.map((trip) => trip.to))].sort(), ["arbeitsagentur", "deutscher-dom", "drude-institut", "mauer-panorama", "wissenschaftsforum"], "reporters go out to research");
  for (const id of ["arbeitsagentur", "deutscher-dom", "drude-institut", "mauer-panorama", "wissenschaftsforum"])
    assert.ok(scene.buildings.has(id), id + " stands inside the area");
});

test("Almagro neighbours coordinate Dia trips together with zero stray cohorts and resident-only chat", () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  const input = sessionInput(compileProject(project, liveSessionFiles));
  const world = parseWorldSource(input.world, input.worldFiles);
  assert.deepEqual(Object.keys(world.cohorts ?? {}), [], "lockdown scene spawns zero stranger cohorts");
  const residentIds = project.people.map(p => p.id).sort();
  assert.deepEqual(Object.keys(world.presence ?? {}).sort(), residentIds, "only real flat residents exist in presence");
  const flat = project.teams.find(t => t.id === "home-vega");
  assert.ok(flat);
  const doorway = teamSetup(project, flat);
  assert.deepEqual(doorway.entryItems, ["spray bottle of diluted alcohol", "cloth shopping tote"]);
  assert.deepEqual(doorway.placedItems, [{ at: "fridge", label: "Alma's colored pencils" }]);
  assert.ok(!doorway.signs.some(s => /tote|pencils/.test(s.text)), "a sign cannot keep promising portable items already taken");
  const supplies = (id: string) => {
    const team = project.teams.find(t => t.id === id);
    assert.ok(team);
    return teamSetup(project, team).placedItems;
  };
  assert.deepEqual(supplies("home-sosa"), ["Bruno's colored pencils", "large cardboard box", "roll of tape"]
    .map(label => ({ at: "table", label })));
  assert.deepEqual(supplies("home-rosa"), Array(2).fill({ at: "sewing table", label: "cotton mask" }));
  const party = world.groups?.["dia-morning-run"];
  assert.ok(party && party.members.includes("lucia") && party.members.includes("tomas"), "Lucia and Tomas walk to Dia together");
  const routes = Object.values(world.routes ?? {});
  const visitors = project.people.filter(p => (p.trips?.length ?? 0) > 0);
  assert.deepEqual(visitors.map(p => p.id).sort(), ["elena", "lucia", "nico", "tomas", "vale"]);
  const lucia = visitors.find(person => person.id === "lucia");
  const tomas = visitors.find(person => person.id === "tomas");
  assert.ok(lucia?.trips && tomas?.trips);
  const [out, back, drop, home] = lucia.trips;
  assert.ok(out && back && drop && home && drop.to === "home-rosa" && home.to === out.from);
  assert.equal(out.departure, tomas.trips[0]?.departure);
  assert.equal(back.departure, tomas.trips[1]?.departure);
  assert.ok(lucia.seed?.includes(drop.departure) && project.prompt?.includes(drop.departure),
    "the delivery time must agree with Lucía’s memory and the scene brief");
  for (const [index, trip] of lucia.trips.entries()) {
    const next = lucia.trips[index + 1];
    if (!next) continue;
    const route = routes.find(r => r.from === trip.from && r.to === trip.to);
    assert.ok(route?.travel_ticks && trip.to === next.from);
    assert.ok(minute(trip.departure) + route.travel_ticks * tickMinutes(world.clock) < minute(next.departure));
  }
  for (const person of visitors.filter((person) => person.id !== "elena")) {
    const [out, back] = person.trips!;
    assert.ok(out && back && out.to === "dia-market" && out.from === back.to && out.to === back.from);
    for (const trip of [out, back]) {
      const route = routes.find(r => r.from === trip.from && r.to === trip.to);
      assert.ok(route?.travel_ticks);
      const arrival = minute(trip.departure) + route.travel_ticks * tickMinutes(world.clock);
      if (trip === out) assert.ok(arrival <= 600);
      else assert.ok(minute(trip.departure) > 600 && arrival < 20 * 60 + 53);
    }
  }
});
