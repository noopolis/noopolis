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

test("Brewed Awakening sits in the Fernsehturm's Sphere, staffed by Crema-12 and Max, and Gus rides the lift up by 07:30", () => {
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
  assert.ok(Math.abs(arrives - 447) <= 3, "Gus arrives at " + Math.floor(arrives / 60) + ":" + String(Math.round(arrives % 60)).padStart(2, "0"));
});

test("Brewed Awakening ships with Payroll: its till pays Crema-12 and Max a wage at 18:00", () => {
  const project = validateSociety(registryDocument("society/scene-brewed-awakening"));
  const cafe = project.teams.find((team) => team.id === "brewed-awakening");
  assert.ok(cafe);
  const setup = teamSetup(project, cafe);
  assert.deepEqual([setup.till, setup.wages], [500, { sum: 60, hour: 18 }]);
  assert.deepEqual(setup.staff, ["crema-12", "max-blackwood"]);
});

test("Covid couple is one open flat in Almagro with Mara and Julián, each one person whose mind is a Jungian council", () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  assert.deepEqual(project.people.map((person) => person.name), ["Mara", "Julián"]);
  const places = project.teams.filter((team) => team.groupType !== "Circle");
  assert.deepEqual(places.map((team) => team.id), ["home-mara-julian"]);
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
});

test("Clank & Slop works in the Mossehaus: a desk room per team, the conference upstairs and the paper's day on rules", () => {
  const project = validateSociety(registryDocument("society/scene-clank-and-slop"));
  project.population = undefined;
  const house = cityMapScene(project, false, false).buildings.get("clank-and-slop");
  const floors = house?.plan.floors.map((floor) => floor.map((room) => room.name + (room.people.length ? " " + room.people.length : "")));
  assert.deepEqual(floors, [
    ["Front desk", "Studio", "Research desk 2", "Editors' desk 2"],
    ["Conference room", "Reporters' desks 6", "Production desk 3"],
  ], "each desk of the Mossehaus seats its own team, the conference room beside the reporters");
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
  assert.deepEqual([...new Set(out.map((trip) => trip.to))].sort(), ["bmf", "bundesrat", "deutscher-dom", "drude-institut", "mauer-panorama"], "reporters go out to research");
});
