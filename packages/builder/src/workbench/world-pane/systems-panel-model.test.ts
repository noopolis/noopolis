import assert from "node:assert/strict";
import { test } from "vitest";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { validateSociety } from "@noopolis/model";
import { interventionCards, roleCards, serviceCards, weatherSummary } from "./systems-panel-model.ts";

const amsterdam = validateSociety(registryDocument("society/amsterdam"));

test("the overview keeps the board's three roles in order", () => {
  assert.deepEqual(roleCards().map((c) => c.id), ["instruments", "services", "interventions"]);
});

test("services list only the weather office as open; cameras and newsroom say why not", () => {
  const { cards } = serviceCards(amsterdam);
  assert.deepEqual(cards.filter((c) => !c.unavailable).map((c) => c.id), ["weather"]);
  assert.match(cards.find((c) => c.id === "station")?.unavailable ?? "", /no camera model/);
  assert.match(cards[1]?.detail ?? "", new RegExp(weatherSummary(amsterdam)));
});

test("interventions offer Edit world always and Edit street only with a street", () => {
  assert.equal(interventionCards(false).actions[0]?.unavailable !== undefined, true);
  assert.equal(interventionCards(true).actions[0]?.unavailable, undefined);
  assert.ok(interventionCards(true).cards.every((c) => c.unavailable));
});
