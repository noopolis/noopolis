import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { footprintGrid, streetLocator, streetNavigation } from "../../../shared/layout/index.ts";
import { cityMap } from "./city-map-data.ts";
import { homePlan } from "./city-map-homes.ts";
import { RESIDENT_SCALE } from "./city-map-levels.ts";
import { pointInRing, ringCentre } from "./city-map-plane.ts";
import { cityById } from "./city-registry.ts";
import { loadStreetData, streetContext } from "./street-paths-context.ts";
import type { StreetRoom } from "./street-scene.ts";

const ID = "buenos-aires-almagro", city = cityById(ID), map = cityMap(ID);
const anchor = city.definition.anchors["home-mara-julian"]!;
const at = city.projection.point("at" in anchor ? anchor.at : [0, 0]);
const block = map.buildings.find((b) => !b.hidden && b.partOf === undefined && pointInRing(at, b.rings[0] ?? []))!;
const person = { id: "p", name: "P" } as unknown as StreetRoom["people"][number];

test("the Almagro couple's home is in Palacio Raggio on its point, among neighbours", () => {
  assert.equal(anchor.storey, 3);
  assert.equal(block?.name, "Palacio Raggio", "the point stands on Palacio Raggio");
  assert.ok(block.top * 2.4 > 5.2 + 3 * 3, "the palace stands taller than its household's storey (metres)");
  const [x, z] = ringCentre(block.rings[0]!);
  const neighbours = map.buildings.filter((b) => b !== block && !b.hidden && b.partOf === undefined &&
    Math.hypot(b.centre[0] - x, b.centre[1] - z) < 20);
  assert.ok(neighbours.length >= 4, neighbours.length + " neighbours");
});

test("a household on a storey lives there, with the neighbours' flats below", () => {
  const grid = footprintGrid({ rings: block.rings, door: block.rings[0]![0]!, base: .34, eave: block.top, kind: "house", scale: RESIDENT_SCALE });
  const household: StreetRoom[] = [{ type: "bedroom", name: "Bedroom", people: [person] }];
  const ground = homePlan(city, block, grid, household)!, raised = homePlan(city, block, grid, household, 3)!;
  const holds = (rooms: readonly { people: readonly { id: string }[] }[]): boolean => rooms.some((r) => r.people.some((p) => p.id === "p"));
  assert.equal(ground.floors.findIndex(holds), 0);
  assert.equal(raised.storey, 3);
  assert.equal(raised.floors.length, ground.floors.length);
  assert.equal(raised.floors.findIndex(holds), 3);
  for (const floor of raised.floors.slice(0, 3)) assert.ok(floor.some((r) => r.type === "living"), "a neighbour's flat below");
  // A storey above the roof puts the household on the top floor.
  const top = homePlan(city, block, grid, household, 99)!;
  assert.equal(top.storey, top.floors.length - 1);
  assert.equal(top.floors.findIndex(holds), top.floors.length - 1);
});

test("the couple open, sit and cook on their own floor, not in a neighbour's flat", async () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  await loadStreetData(project);
  const scene = streetContext(project)()!.city;
  const home = scene.places.get("home-mara-julian")!;
  assert.ok(Math.hypot(home.building.x - block.centre[0], home.building.z - block.centre[1]) < 12, "the home is the block on its point");
  assert.equal(home.floor, 3);
  assert.equal(home.building.frame?.guestFloor, 3);
  // The flat stands behind Raggio's third row of French windows: a 5.2 m ground floor, then 3 m storeys.
  assert.ok(Math.abs((home.building.frame?.levels[3] ?? 0) * 2.4 - (5.2 + 2 * 3)) < .01, "the third floor at its true height");
  const locate = streetLocator(scene, project, streetNavigation(scene, project).resolve);
  for (const member of home.members)
    for (const minute of [420, 13 * 60]) assert.equal(locate.houseSpot(home.id, member.id, minute)?.inside.floor, 3, member.id + " at " + minute);
});
