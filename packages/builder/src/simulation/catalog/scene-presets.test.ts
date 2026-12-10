// The scene presets (SCENES_DESIGN.md at the ecosystem root): each is a real place in a real city with its cast living
// and working there, opened with the Clothing and Banking packages and every character dressed and carrying items.
import assert from "node:assert/strict";
import { test } from "vitest";
import { bankingInstalled, clothingInstalled, compileProject, parseWorldSource, tickMinutes, validateSociety, type Society } from "@noopolis/model";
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
  }
});

test("Brewed Awakening sits in the Fernsehturm's Sphere, staffed by Crema-12 and Max, and Gus rides the lift up by 07:30", () => {
  const project: Society = validateSociety(registryDocument("society/scene-brewed-awakening"));
  project.population = undefined;
  const cafe = cityMapScene(project, false, false).buildings.get("brewed-awakening");
  assert.ok(cafe?.frame, "the café is laid out on a real building");
  assert.equal(cafe.frame.guestFloor, 2, "guests are served up in the Sphere");
  assert.ok(cafe.frame.lifts?.length, "the tower's lift serves it");
  const sphere = cafe.plan.floors[2]?.flatMap((room) => room.people.map((person) => person.id)) ?? [];
  assert.deepEqual(sphere.sort(), ["crema-12", "max-blackwood"]);

  // The 40 s lift is timed at the 5 s street tick, as the Fernsehturm's own test does.
  project.liveSession = { ...project.liveSession, simSecondsPerTick: 5 };
  const input = sessionInput(compileProject(project, liveSessionFiles));
  const world = parseWorldSource(input.world, input.worldFiles) as unknown as {
    clock: { sim_per_tick?: string };
    routes: Record<string, { from: string; to: string; travel_ticks: number; ride?: { line: string } }>;
  };
  const route = Object.values(world.routes).find((r) => r.from === "home-ledger" && r.to === "brewed-awakening");
  assert.equal(route?.ride?.line, "lift/brewed-awakening/main-lift", "Gus rides the tower's lift");
  const paper = project.people.find((person) => person.id === "gus-ledger")?.trips?.find((trip) => trip.to === "brewed-awakening");
  const arrives = minute(paper?.departure ?? "") + route.travel_ticks * tickMinutes(world.clock);
  assert.ok(Math.abs(arrives - 450) <= 8, "Gus arrives at " + Math.floor(arrives / 60) + ":" + String(Math.round(arrives % 60)).padStart(2, "0"));
});
