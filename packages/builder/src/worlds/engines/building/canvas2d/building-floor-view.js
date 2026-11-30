import { buildingMesh } from "../../../shared/canvas2d/building-mesh.js";
import { summitScene } from "./summit-scene.js";
import { floorCoverOpacity, floorFacing, floorSection } from "../../../shared/canvas2d/floor-architecture.js";
import { cityWallContours } from "../../../shared/canvas2d/city-wall-contours.js";
import { cityPainter } from "../../../shared/canvas2d/city-painter.js";

// Hold the camera and drawing surface while the section moves through the building.
export function buildingFloorView(canvas, building) {
  const outlines = cityWallContours(canvas.parentElement);
  const cache = new Map(),
    top = building.floors.length - 1;
  let key, painter, reference;
  function prepare(state, narrow, position) {
    const { yaw, cityPlan: plan } = state;
    const { frontX, frontZ } = floorFacing(yaw, plan);
    const next = [!!plan, frontX, frontZ, building.summit && narrow].join("/");
    function read(i) {
      if (!cache.has(i)) {
        const section = buildingMesh(building, i, yaw, plan);
        const layer = { mesh: section.mesh, alpha: 1 };
        cache.set(i, {
          ...section,
          ...section.walls,
          outlineOpacity: 1,
          layers: [layer],
          coverLayers: [{ ...layer, first: section.coverFirst, faceStart: section.coverFace }],
        });
      }
      return cache.get(i);
    }
    if (key !== next) {
      key = next;
      cache.clear();
      reference = building.summit ? summitScene(building, yaw, plan, narrow) : read(top);
      if (painter) painter.replace(reference.mesh);
      else painter = cityPainter(canvas, reference.mesh);
    }
    if (building.summit) {
      const walls = [],
        layers = [];
      for (const [i, deck] of reference.levels.entries()) {
        const alpha = 0.24 + 0.76 * floorCoverOpacity(position, i);
        walls.push({ ...deck.walls, outlineOpacity: alpha });
        layers.push({ ...deck.layer, alpha });
      }
      return { scene: reference, walls, layers, landings: reference.levels.map((deck) => deck.stairs) };
    }
    const scene = read(Math.round(position));
    const section = floorSection(position, read);
    return { scene, ...section, landings: [section.stairs] };
  }
  return {
    prepare,
    draw(camera, ratio, section, hidden, traffic, lighting, atmosphere, selected, motion) {
      const idle = painter.draw(camera, ratio, { replaceAll: true, layers: section.layers, hidden }, traffic, lighting, atmosphere, undefined, selected, motion);
      outlines(camera, section.walls);
      return idle;
    },
    dispose() {
      painter?.dispose();
    },
  };
}
