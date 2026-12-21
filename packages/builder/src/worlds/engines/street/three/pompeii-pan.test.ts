import { expect, test } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { amsterdamSociety, pompeiiSociety } from "../../../../simulation/cities/index.ts";
import { sceneCamera } from "../../../shared/layout/index.ts";
import { keepPanOver } from "../../../shared/view/index.ts";
import { cityMapScene } from "../layout/city-map-scene.ts";
import { POMPEII_SARNO_PORT } from "../layout/pompeii-hinterland.ts";
import { drawnScene } from "./street-drawing.ts";

test.each([true, false])("Pompeii drag reaches both map edges and conjectural Sarno port (focused %s)", (focused) => {
  const project = pompeiiSociety();
  if (focused) {
    project.teams = project.teams.filter(team => team.mapAt).slice(0, 2);
    project.people = [];
    project.outdoorPlaces = [];
  }
  const city = drawnScene(cityMapScene(project, false));
  expect(city.frame).toBeDefined();
  const bounds = city.panBounds ?? city.frame ?? city.bounds;
  for (const i of [0, 2] as const) {
    expect(bounds[i]).toBeLessThanOrEqual(city.bounds[i]);
    expect(bounds[i + 1]).toBeGreaterThanOrEqual(city.bounds[i + 1]!);
  }
  const [px, pz] = POMPEII_SARNO_PORT.centre;
  expect(px).toBeGreaterThanOrEqual(bounds[0]);
  expect(px).toBeLessThanOrEqual(bounds[1]);
  expect(pz).toBeGreaterThanOrEqual(bounds[2]);
  expect(pz + 45).toBeLessThanOrEqual(bounds[3]);
  const extent = city.mesh.backdrop?.extent;
  expect(extent).toBeDefined();
  expect((extent![1] - extent![0]) * CITY_UNIT).toBeGreaterThanOrEqual(3600);
  expect((extent![3] - extent![2]) * CITY_UNIT).toBeGreaterThanOrEqual(3000);

  const pan = { x: 0, y: 0 };
  const cam = keepPanOver(bounds, pan, () => sceneCamera(city.frame ?? city.bounds, city.height, {
    yaw: POMPEII_SARNO_PORT.yaw, tilt: 0.55, zoom: 4, orbitPan: pan,
  }, 1440, 900, false, [px, 0, pz]));
  expect(pan).toEqual({ x: 0, y: 0 });
  const projected = cam.project([px, 0, pz]);
  expect(Math.abs(projected.x - 720)).toBeLessThan(1);
  expect(Math.abs(projected.y - 450)).toBeLessThan(1);
});

test("other cities preserve their existing backdrop extent and pan bounds", () => {
  const amsterdam = drawnScene(cityMapScene(amsterdamSociety(), false));
  expect(amsterdam.mesh.backdrop?.extent).toBeUndefined();
});
