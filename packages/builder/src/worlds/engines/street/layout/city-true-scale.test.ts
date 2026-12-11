import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety, worldUnitsPerMeter } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { bodyScale, PERSON_HEIGHT_M, PERSON_MODEL_HEIGHT, streetLocator, streetNavigation } from "../../../shared/layout/index.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { loadStreetData, streetContext } from "./street-paths-context.ts";
import { drawScale } from "./street-scene.ts";

// Metres a body drawn at `scale` stands, measured against the map (CITY_UNIT metres a unit).
const standsMetres = (scale: number): number => PERSON_MODEL_HEIGHT * scale * CITY_UNIT;

test("a person in a real city stands at true height against the map, outdoors and at home", async () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  await loadStreetData(project);
  const scene = streetContext(project)()!.city;
  // Outdoors: the body scale the view draws walkers, pets and vehicles at.
  assert.ok(Math.abs(standsMetres(drawScale(scene)) / PERSON_HEIGHT_M - 1) < .02, standsMetres(drawScale(scene)) + " m outdoors");
  // At home: the flat is furnished at the same scale, so the couple sit on their sofa as walkers stand in the street.
  const home = scene.places.get("home-mara-julian")!;
  const rooms = bodyScale(home.building.frame!.layout);
  assert.ok(Math.abs(rooms / drawScale(scene) - 1) < .02, "the flat is furnished at " + rooms);
  const locate = streetLocator(scene, project, streetNavigation(scene, project).resolve);
  for (const member of home.members) {
    const spot = locate.houseSpot(home.id, member.id, 21 * 60)!;
    assert.ok(Math.abs(standsMetres(spot.scale ?? 0) / PERSON_HEIGHT_M - 1) < .02, member.id + " at home");
  }
  // The street keeps its own scale for speeds, so the same trips take the same time.
  assert.ok(Math.abs(1.34 * worldUnitsPerMeter(scene.residentScale) - .536) < .001);
});
