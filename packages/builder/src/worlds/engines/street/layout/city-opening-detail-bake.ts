import { cityHome, type Society } from "@noopolis/model";
import { openingPortraitZoom } from "@noopolis/model/orbit-camera";
import { cityMapFiles } from "#city-maps";
import { sceneCamera } from "../../../shared/layout/index.ts";
import { cityMapLayout } from "./city-map-layout.ts";
import { cityOpeningGeometry } from "./city-map-scene.ts";
import { GROUND_TILE, HOUSE_TILE, OPENING_DETAIL_RATIO } from "./city-detail-grid.ts";
import { boxOf, type MapBox } from "./city-map-data.ts";
import { splitOpeningDetails, type OpeningCityDetail, type OpeningDetailPart } from "./city-opening-details.ts";

/** Details for the opening mobile aperture, then a ring around it, then the rest of Amsterdam. */
export function bakeOpeningCityDetails(project: Society): Map<OpeningDetailPart, OpeningCityDetail> | undefined {
  const { map, skip } = cityMapLayout(project);
  if (map.city !== "amsterdam" || project.mapArea?.crop) return;
  const files = cityMapFiles(map.city);
  if (!files?.roofs || !files.yards) return;
  const { frame, height: sceneHeight } = cityOpeningGeometry(project);
  const width = 420, height = width / OPENING_DETAIL_RATIO;
  const camera = sceneCamera(frame, sceneHeight, {
    ...cityHome, zoom: openingPortraitZoom(width, height), orbitPan: { x: 0, y: 0 },
  }, width, height);
  const [left, , near] = map.bounds;
  const visibility = (box: MapBox, top: number, edge: number): OpeningDetailPart => {
    const [l, r, n, f] = box;
    const x = left + edge * Math.floor(((l + r) / 2 - left) / edge);
    const z = near + edge * Math.floor(((n + f) / 2 - near) / edge);
    const points = [Math.min(l, x), Math.max(r, x + edge)].flatMap((a) =>
      [Math.min(n, z), Math.max(f, z + edge)].flatMap((b) => [0, top].map((y) => camera.project([a, y, b]))));
    const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
    const bounds = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)] as const;
    const intersects = (xPad: number, yPad: number): boolean =>
      bounds[0] <= width + xPad && bounds[1] >= -xPad && bounds[2] <= height + yPad && bounds[3] >= -yPad;
    if (intersects(8, 8)) return "opening";
    if (!intersects(width * .55, height * .55)) return "outer";
    const dx = (bounds[0] + bounds[1]) / (2 * width) - .5;
    const dy = (bounds[2] + bounds[3]) / (2 * height) - .5;
    if (Math.abs(dx) >= Math.abs(dy)) return dx < 0 ? "left" : "right";
    return dy < 0 ? "far" : "near";
  };
  return splitOpeningDetails(files.roofs, files.yards, (id) => {
    const building = map.buildings[id];
    return skip.has(id) ? "opening" : building ? visibility(building.box, building.top + 6, HOUSE_TILE) : "outer";
  }, (layer, points) => visibility(boxOf(points), layer === "trees" ? 17 : 4, layer === "patches" ? GROUND_TILE : HOUSE_TILE));
}
