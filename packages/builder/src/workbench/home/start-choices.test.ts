import { test } from "vitest";
import assert from "node:assert/strict";
import { agentBody, blueprintRegistry, emptyWorkspace } from "@noopolis/model";
import { placeExample } from "../../simulation/catalog/index.ts";
import { cityLine, cityStarts, defaultName, groupStarts, startGroups, startLabel, worldLine, type PresetOption } from "./start-choices.ts";

const city = (id: string) => ({ id, name: id, description: id + " on its real map.", tags: [], layout: id });
const preset = (id: string, layout: string | undefined, people = 3): PresetOption => ({ id, name: id, description: "", layout, people });

test("each real city shows once, with the ready-made simulations on its map as ways to start it", () => {
  const { cities, rest } = groupStarts(
    [city("amsterdam"), city("berlin"), city("tokyo")],
    [preset("society-amsterdam", "amsterdam", 63), preset("society-amsterdam-pilot", "amsterdam", 1), preset("society-berlin", "berlin"), preset("mind", "mind")],
  );
  assert.deepEqual(cities.map((card) => card.id), ["amsterdam", "berlin", "tokyo"]);
  assert.deepEqual(cities[0]?.starts.map((start) => start.id), ["society-amsterdam", "society-amsterdam-pilot"]);
  assert.deepEqual(rest.map((each) => each.id), ["mind"]);
  const [amsterdam, , tokyo] = cities;
  assert.ok(amsterdam && tokyo && amsterdam.starts[1]);
  assert.equal(cityLine(amsterdam), "63 people · +1");
  assert.equal(cityLine(tokyo), "Real city map");
  assert.equal(amsterdam.defaultStart?.id, "society-amsterdam");
  assert.equal(startLabel(amsterdam.starts[1]), "society-amsterdam-pilot · 1 person");
});

test("a map that is part of a city has no card: what runs on it starts the whole city", () => {
  const { cities, rest } = groupStarts([city("buenos-aires"), city("buenos-aires-almagro")],
    [preset("couple", "buenos-aires-almagro", 2), preset("porteños", "buenos-aires")], (layout) => layout === "buenos-aires-almagro" ? "buenos-aires" : undefined);
  assert.deepEqual(cities.map((card) => card.id), ["buenos-aires"]);
  assert.deepEqual(cities[0]?.starts.map((start) => start.id), ["couple", "porteños"]);
  assert.deepEqual(rest, []);
  const registry = startGroups({ ...emptyWorkspace(), favourites: [], libraries: [], savedAgents: [] });
  assert.ok(registry.cities.some((card) => card.id === "buenos-aires"));
  assert.ok(!registry.cities.some((card) => card.id === "buenos-aires-almagro"));
});

test("the registry's other ready-made Amsterdams start the Amsterdam card instead of repeating it, and card lines stay short", () => {
  const { cities, blank, rest } = startGroups({ ...emptyWorkspace(), favourites: [], libraries: [], savedAgents: [] });
  const amsterdam = cities.find((card) => card.id === "amsterdam");
  assert.ok(amsterdam);
  assert.ok(amsterdam.starts.some((start) => start.id === "template:society-amsterdam-pilot"));
  assert.ok(!rest.some((each) => each.id === "template:society-amsterdam-pilot"));
  assert.ok(!rest.some((each) => cities.some((card) => card.layout === each.layout)), "a ready-made card repeats a city");
  assert.equal(new Set(cities.map((card) => card.name)).size, cities.length);
  for (const line of [...cities.map(cityLine), ...blank.map((each) => worldLine(each.id))]) assert.ok(line.length <= 24, line);
  assert.equal(worldLine("metropolis"), "Made-up streets");
  assert.equal(worldLine("mind"), "A robot in an office");
  assert.deepEqual(blank.map((each) => each.id), ["metropolis", "mind"], "Hierarchy, World Summit, and Office building are removed from Made-up worlds");
  assert.match(blank.find((each) => each.id === "mind")?.description ?? "", /robot/i);
});

test("every real city defaults to its preseeded standard population running as mechanical agents", () => {
  const { cities } = startGroups({ ...emptyWorkspace(), favourites: [], libraries: [], savedAgents: [] });
  assert.ok(cities.length > 0);
  for (const card of cities) {
    assert.ok(card.defaultStart, card.name + " has a default populated start");
    assert.ok(card.defaultStart.people > 0, card.name + " starts preseeded with residents");
    const design = card.defaultStart.design;
    assert.ok(design, card.name + " default start carries its society design");
    assert.ok(design.people.every((person) => agentBody(design, person) === "mechanical"), card.name + " defaults to mechanical agents");
    assert.equal(cityStarts(card)[0]?.id, card.defaultStart.id, card.name + " puts its standard population first");
  }
  const evian = cities.find((card) => card.id === "evian");
  const doral = cities.find((card) => card.id === "doral");
  assert.ok(evian && cityStarts(evian).some((each) => each.id === "template:society-g7-world"), "G7 summit preset stays intact");
  assert.ok(doral && cityStarts(doral).some((each) => each.id === "template:society-g20-world"), "G20 summit preset stays intact");
});

test("our picks come first and are the one way into their stories, and every city card has its own picture", () => {
  const { picks, cities, rest } = startGroups({ ...emptyWorkspace(), favourites: [], libraries: [], savedAgents: [] });
  assert.deepEqual(picks.map((pick) => pick.id), [
    "template:society-amsterdam", "template:society-scene-brewed-awakening", "template:society-scene-covid-couple", "template:society-scene-clank-and-slop",
  ]);
  assert.ok(picks.every((pick) => pick.coverId && pick.description.length <= 90), "each pick shows its cover and its one line");
  const elsewhere = [...rest, ...cities.flatMap((card) => card.starts)].map((each) => each.id);
  for (const pick of picks) assert.ok(!elsewhere.includes(pick.id), pick.id + " shows only among the picks");
  for (const card of cities) {
    const preset = blueprintRegistry.get(card.id);
    assert.ok(placeExample(preset?.skin ?? card.id, preset?.layout)?.coverId, card.name + " has a picture, not a black card");
  }
});

test("a new simulation is named after its preset, else its world", () => {
  assert.equal(defaultName("Amsterdam", undefined), "Amsterdam society");
  assert.equal(defaultName("Amsterdam", "Amsterdam pilot"), "Amsterdam pilot");
  assert.equal(defaultName(undefined, undefined), "Untitled simulation");
});
