// Real-city presets open with people and a few robots, as their registry entries declare (a scene set on a real past
// day, such as Almagro on 25 March 2020, only people). Scenes keep the bodies
// they dress, a person's own look wins, and a project that already has a mix keeps it.
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { test } from "vitest";
import { bodyLookResolver, parseEntryRef, validateSociety, type BodyLookId, type OrganizationEntry, type RegistryEntry, type SocietyEntry } from "@noopolis/model";
import { registryEntries } from "#registry";
import { projectFromTemplate, registryDocument } from "./projects.ts";
import { registryTemplate } from "./presets.ts";

const cities = new Set(readdirSync(new URL("../../../../registry/cities/", import.meta.url)));
const cityWorlds = registryEntries.filter((entry: RegistryEntry): entry is SocietyEntry | OrganizationEntry =>
  (entry.kind === "society" || entry.kind === "organization") && !!entry.world && !!entry.layout && cities.has(parseEntryRef(entry.layout).slug));

function robotShare(look: (id: string) => BodyLookId, ids: readonly string[]): number {
  return ids.filter((id) => look(id) !== "person").length / ids.length;
}

test("every real-city world in the registry declares people with a few robots, and one set on a real past day only people", () => {
  for (const slug of ["amsterdam", "berlin", "paris", "tokyo", "new-york", "florence", "scene-covid-couple"])
    assert.ok(cityWorlds.some((entry) => entry.slug === slug), slug + " is a real-city world");
  for (const entry of cityWorlds) {
    const dated = entry.kind === "society" && !!(registryDocument(`society/${entry.slug}`) as { liveSession?: { date?: string } }).liveSession?.date;
    const humansOnly = dated || entry.slug === "pompeii" || entry.slug === "rome";
    assert.deepEqual(entry.bodyLooks?.mix.map((part) => part.look), humansOnly ? ["people"] : ["people", "robot"], entry.slug);
  }
});

test("Rome of AD 320 opens without a robot, also a project saved when it still had some", () => {
  const project = projectFromTemplate(registryTemplate("society/rome"));
  const saved = structuredClone(project);
  saved.bodyLooks = { mix: [{ look: "people", share: .97 }, { look: "robot", share: .03 }] };
  saved.people[0]!.bodyLook = "robot";
  for (const rome of [project, validateSociety(saved)]) {
    const look = bodyLookResolver(rome);
    assert.ok(look, "Rome wears more than robots");
    const everybody = [...rome.people.map((person) => person.id), ...Array.from({ length: 4000 }, (_, i) => "crowd-" + i)];
    assert.equal(robotShare(look, everybody), 0);
  }
});

test("Amsterdam and Berlin open as people, about 3 percent robots, the same for one seed", () => {
  for (const ref of ["society/amsterdam", "society/berlin"]) {
    const project = projectFromTemplate(registryTemplate(ref));
    const look = bodyLookResolver(project);
    assert.ok(look, ref + " wears more than robots");
    const crowd = Array.from({ length: 4000 }, (_, i) => "crowd-" + i);
    const share = robotShare(look, crowd);
    assert.ok(share > .015 && share < .05, ref + " crowd robots " + share);
    assert.ok(robotShare(look, project.people.map((person) => person.id)) < .1, ref + " residents are mostly people");
    const reopened = projectFromTemplate(registryTemplate(ref));
    reopened.id = project.id;
    const again = bodyLookResolver(reopened)!;
    assert.deepEqual(crowd.map(look), crowd.map(again), ref + " is deterministic for its seed");
  }
});

test("a scene keeps its own bodies and a person's own look wins over the city mix", () => {
  const cafe = registryDocument("society/scene-brewed-awakening");
  const look = bodyLookResolver(cafe)!;
  const robots = cafe.people.filter((person) => person.bodyLook === "counter-bot");
  assert.ok(robots.length, "Brewed Awakening keeps its counter barista robot");
  for (const person of robots) assert.equal(look(person.id), "counter-bot");
  const amsterdam = projectFromTemplate(registryTemplate("society/amsterdam"));
  const chosen = amsterdam.people[0]!;
  chosen.bodyLook = "robot";
  assert.equal(bodyLookResolver(amsterdam)!(chosen.id), "robot");
  amsterdam.bodyLooks = { mix: [{ look: "dogs", share: 1 }] };
  assert.equal(bodyLookResolver(amsterdam)!("crowd-1"), "dog", "a saved mix stays the project's own");
});
