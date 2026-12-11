import type { Society } from "@noopolis/model";
import { placeBounds } from "../../../shared/layout/index.ts";
import { bodyCrowns, cutawayBuilder, qualityProfile, robotBodyFrame } from "../../../shared/three/index.ts";
import type { DrawnStreetScene } from "../three/street-drawing.ts";
import { followFraming } from "./street-follow-framing.ts";
import { streetFocus } from "./street-focus-lock.ts";
import { streetMapVisits } from "./street-map-visits.ts";
import { floorCamera } from "./street-view-adapters.ts";
import type { StreetUi } from "./street-view-types.ts";
import { createStreetWalkers } from "./street-walkers.ts";

// Prepare the crowd, camera obstacles and authored opening floor before touching the pane.
// The first draw uses these same cutaway and body models, including its camera's choice of detail.
export function* prepareStreetOpening(city: DrawnStreetScene, project: Society, ui: StreetUi, space: HTMLElement) {
  const walkers = createStreetWalkers(city, project);
  yield;
  const framePeople = followFraming(city.buildings, city.mesh.backdrop, space);
  const visits = streetMapVisits(city, id => cut.forget(id)), cut = cutawayBuilder(visits.owners(city.mesh));
  const { opens, building, floor } = streetFocus(project, ui, city.buildings);
  let openingMesh;
  if (opens && building && building.kind !== "park") {
    const camera = floorCamera(building, floor, placeBounds(building), building.shell.base + building.shell.height + 1.8,
      ui, space.clientWidth, space.clientHeight, null);
    while (!cut.ready(building, [floor], ui.yaw, ui.cityPlan, camera.scale)) yield;
    yield;
    const overlay = cut(building, floor, 1, ui.yaw, ui.cityPlan);
    openingMesh = overlay?.mesh;
    const floors = overlay?.layers.filter(layer => layer.alpha > 0 && (layer.floor === undefined || layer.floor === floor)).map(layer => layer.mesh) ?? [];
    const crown = bodyCrowns([], floors, city.mesh.looks, undefined, camera);
    for (const mesh of floors) for (const body of mesh.robotBodies) {
      crown(body.id);
      yield;
    }
    const bodies = robotBodyFrame(camera, city.mesh, overlay, undefined, qualityProfile().detailedRobots, building.id);
    for (const section of bodies.layers.values()) {
      for (const { mesh } of section.parts) while (!mesh.deriveVertices(750)) yield;
      yield;
    }
  }
  return { cut, visits, walkers, framePeople, openingMesh };
}
