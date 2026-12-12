import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety, worldUnitsPerMeter } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { amsterdamSociety } from "../../../../simulation/cities/index.ts";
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

test("the baker and the pastry cook at the Reestraat counter stand at one true height on one floor", async () => {
  // The Amsterdam tour opens on Emre Kaya at the bakery counter with Ana Santos behind it: neither is raised or scaled up.
  const project = validateSociety(amsterdamSociety());
  await loadStreetData(project);
  const scene = streetContext(project)()!.city;
  const locate = streetLocator(scene, project, streetNavigation(scene, project).resolve);
  const staff = ["emre-kaya", "ana-santos"].map((id) => ({ id, spot: locate("reestraat-bakery", id) }));
  for (const { id, spot } of staff) {
    assert.ok(!("offstage" in spot && spot.offstage) && "inside" in spot && spot.inside, id + " is inside the bakery");
    // A standing body draws at the smaller of the street's body scale and the floor's (street-movement.ts).
    const drawn = Math.min(drawScale(scene), spot.interiorScale ?? Infinity);
    assert.ok(Math.abs(standsMetres(drawn) / PERSON_HEIGHT_M - 1) < .02, id + " stands " + standsMetres(drawn) + " m");
    assert.ok(Math.abs((spot.interiorScale ?? 0) / drawScale(scene) - 1) < .02, id + "'s floor is furnished at " + spot.interiorScale);
  }
  const [emre, ana] = staff.map(({ spot }) => spot.at?.[1] ?? NaN);
  assert.ok(Math.abs(emre! - ana!) < .01, "both stand on the bakery floor: " + emre + " and " + ana);
});
