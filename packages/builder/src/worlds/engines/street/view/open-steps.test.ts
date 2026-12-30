// The red steps of Times Square are open at every hour: the show hours of the Colosseum (rome-show-hours.ts) do not
// empty the seats of other cities.
import { expect, it } from "vitest";
import { validateSociety } from "@noopolis/model";
import { registryTemplate } from "../../../../simulation/catalog/index.ts";
import { DOT_INSTANCE_FLOATS, sceneCamera } from "../../../shared/layout/index.ts";
import { cityMapScene } from "../layout/city-map-scene.ts";
import { outdoorAreas } from "./park-activity.ts";
import { createStreetWalkers } from "./street-walkers.ts";

it("keeps visitors on the red steps of Times Square in the evening as at noon", () => {
  // The preset itself: a copy gets an id by chance, and how many sit follows from the ids.
  const project = validateSociety(structuredClone(registryTemplate("society/new-york-times-square")!.societyPreset!));
  const city = cityMapScene(project, false, false), walkers = createStreetWalkers(city, project), steps = city.bleachers ?? [];
  const area = outdoorAreas(city).find(({ seats }) => seats?.length);
  if (!area) throw new Error("no place has the red steps");
  const camera = sceneCamera(city.bounds, city.height, { yaw: 0, tilt: 1.2, zoom: 6, orbitPan: { x: 0, y: 0 } }, 1280, 800, false, [area.x, 0, area.z]);
  const seated = (minute: number): number => {
    const { dots } = walkers.prepare({ camera, minute, walkers: [], crowd: { at: { [area.id]: 80 }, travelling: 0 },
      recordedCohortMoving: 0, renderTick: 1, overlay: undefined, selectedId: null } as unknown as Parameters<typeof walkers.prepare>[0]);
    let n = 0;
    for (let i = 0; i < (dots?.count ?? 0); i++) {
      const [x, y, z] = dots!.data.subarray(i * DOT_INSTANCE_FLOATS) as unknown as [number, number, number];
      if (y > area.y + 1 && steps.some((step) => Math.hypot(step.x - x, step.z - z) < .5)) n++;
    }
    return n;
  };
  const noon = seated(12 * 60);
  expect(noon).toBeGreaterThan(5);
  for (const minute of [21 * 60, 7 * 60]) expect(seated(minute)).toBe(noon);
});
