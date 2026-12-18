import { expect, test } from "vitest";
import { pompeiiSociety } from "../../../../simulation/cities/index.ts";
import { cityMapScene } from "../layout/city-map-scene.ts";
import { drawnScene } from "./street-drawing.ts";

test.each([true, false])("Pompeii drag reaches both map edges (focused %s)", (focused) => {
  const project = pompeiiSociety();
  if (focused) {
    project.teams = project.teams.filter(team => team.mapAt).slice(0, 2);
    project.people = [];
    project.outdoorPlaces = [];
  }
  const city = drawnScene(cityMapScene(project, false));
  if (focused) expect(city.frame).toBeDefined();
  const bounds = city.panBounds ?? city.frame ?? city.bounds;
  for (const i of [0, 2] as const) {
    expect(bounds[i]).toBeLessThanOrEqual(city.bounds[i]);
    expect(bounds[i + 1]).toBeGreaterThanOrEqual(city.bounds[i + 1]!);
  }
});
