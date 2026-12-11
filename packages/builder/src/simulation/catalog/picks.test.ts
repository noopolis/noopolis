import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "vitest";
import { homePicks } from "./home-picks.ts";
import { pickedPresets } from "./picks.ts";
import { presetCoverId } from "./preset-summary.ts";
import { registryWorld } from "./presets.ts";

const covers = new URL("../../../public/covers/", import.meta.url);

test("Our picks are Amsterdam, Brewed Awakening, the Almagro couple and the newsroom, each with a cover and one line", () => {
  const picks = pickedPresets();
  assert.deepEqual(picks.map((p) => p.template.id), [
    "society-amsterdam", "society-scene-brewed-awakening", "society-scene-covid-couple", "society-scene-clank-and-slop",
  ]);
  for (const { template, line } of picks) {
    const cover = presetCoverId(template);
    assert.ok(cover && existsSync(new URL(cover + ".avif", covers)), template.id + " has a committed cover");
    assert.match(line, /^[^\n]{10,90}$/, template.id);
    assert.doesNotMatch(line, /—/, "plain words, no dashes");
  }
  // The home page reads the same picks without the registry: the same ids, names and lines, and each id is its cover.
  assert.deepEqual(homePicks().map((pick) => [pick.id, pick.line]), picks.map((p) => [p.template.id, p.line]));
  for (const pick of homePicks()) assert.equal(presetCoverId({ id: pick.id }), pick.id);
});

test("every picked scene opens on its own place, not on the whole city", () => {
  for (const pick of homePicks().filter((each) => each.ref.includes("/scene-"))) {
    const world = registryWorld(pick.ref);
    const place = world.worldFocus?.place;
    assert.ok(place && world.teams.some((team) => team.id === place), pick.ref + " names the place it opens on");
  }
});

test("every person in a picked story talks once a chat model is set up: a voice or an inner mind is on by default", () => {
  for (const pick of homePicks().filter((each) => each.ref.includes("/scene-"))) {
    const silent = registryWorld(pick.ref).people.filter((person) => !person.mind?.voice && !person.mind?.parts?.length).map((person) => person.id);
    assert.deepEqual(silent, [], pick.ref + " has people with no voice");
  }
});
