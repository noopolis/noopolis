import assert from "node:assert/strict";
import { test } from "vitest";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { addCamera, installCameraService, validateSociety } from "@noopolis/model";
import { interventionCards, roleCards, serviceCards, weatherSummary } from "./systems-panel-model.ts";

const amsterdam = validateSociety(registryDocument("society/amsterdam"));

test("the overview keeps the board's three roles in order", () => {
  assert.deepEqual(roleCards().map((c) => c.id), ["instruments", "services", "interventions"]);
});

test("services open the police station and the weather office; the newsroom says why not", () => {
  const { cards } = serviceCards(amsterdam);
  assert.deepEqual(cards.filter((c) => !c.unavailable).map((c) => c.id), ["station", "weather"]);
  assert.match(cards.find((c) => c.id === "weather")?.detail ?? "", new RegExp(weatherSummary(amsterdam)));
});

test("interventions offer the TV bulletin, the phone message, Edit world always and Edit street only with a street", () => {
  assert.equal(interventionCards(false).actions[0]?.unavailable !== undefined, true);
  assert.equal(interventionCards(true).actions[0]?.unavailable, undefined);
  assert.deepEqual(interventionCards(false).cards.map((c) => [c.id, c.unavailable]), [["broadcast", undefined], ["message", undefined]]);
});

test("an installed station lists the camera wall and feed access beside it", () => {
  const project = structuredClone(amsterdam);
  installCameraService(project, project.teams[0]?.id ?? "");
  addCamera(project, project.teams[1]?.id ?? "");
  assert.deepEqual(serviceCards(project).cards.slice(0, 3).map((c) => c.id), ["station", "feeds", "access"]);
  assert.match(serviceCards(project).cards[1]?.detail ?? "", /1 live/);
});
