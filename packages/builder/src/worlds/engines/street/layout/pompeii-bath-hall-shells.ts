// Exterior of a bath built from excavated room outlines: plastered walls, tiled ridge roofs, domed frigidaria.
// Pairs with pompeii-bath-halls.ts (interior) so the exterior and the cutaway show the same rooms.
import type { CitySolids, Material } from "../../../shared/layout/index.ts";
import { lathe, prism, ridgeRoof, walls } from "./city-landmark-kit.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import type { HallSpec } from "./pompeii-bath-halls.ts";
import { orientedRect, rectPoint, ringAreaM2, ringCentroid, ringOf } from "./pompeii-bath-hall-kit.ts";
import type { Point2 } from "./street-path-types.ts";
import type { SpaceRings } from "./pompeii-bath-plod-spaces.ts";
import { POMPEII_LM as C } from "./skin-pompeii-landmarks.ts";

/** Draws every hall as a walled, roofed room standing on `y`. Returns the highest point. */
export function drawHallShells(
  m: CitySolids, spaces: SpaceRings, halls: readonly HallSpec[], y: number, wallFor: (h: HallSpec) => Material,
): number {
  let top = y;
  for (const h of halls) {
    const ring = ringOf(spaces, h.id), eave = y + (h.heightM + (h.vault ? 2.2 : 1.2)) / M, wall = wallFor(h);
    prism(m, ring, y, y + 0.55, C.tuff);
    prism(m, ring, y + 0.55, y + 0.85, C.brick);
    prism(m, ring, y + 0.85, eave, wall, C.travertine);
    if (h.vault === "dome") {
      const [cx, cz] = ringCentroid(ring), r = Math.sqrt(ringAreaM2(ring) / Math.PI) / M;
      lathe(m, cx, cz, [[r * 1.04, eave], [r * 0.92, eave + 0.42], [r * 0.62, eave + 0.86], [r * 0.22, eave + 1.1], [r * 0.22, eave + 1.2]], 16, C.terracottaDark);
      top = Math.max(top, eave + 1.2);
    } else {
      // Tiled ridge roof on the room's bounding rectangle; an L-shaped or ragged room keeps a flat terrace instead.
      const rect = orientedRect(ring);
      if (ringAreaM2(ring) / (rect.longM * rect.shortM) < 0.8) continue;
      const hl = rect.longM / 2, hs = rect.shortM / 2;
      ridgeRoof(m, [rectPoint(rect, -hl, -hs), rectPoint(rect, hl, -hs), rectPoint(rect, hl, hs), rectPoint(rect, -hl, hs)], eave, 0.55, C.terracotta, wall, C.terracottaDark);
      top = Math.max(top, eave + 0.55);
    }
  }
  return top;
}

/** The street and neighbour walls on the parcel outline (the outline carries the street frontage, e.g. Via delle Terme). */
export function drawParcelWalls(m: CitySolids, outer: readonly Point2[], y: number, wall: Material): void {
  walls(m, outer, y, y + 0.55, C.tuff);
  walls(m, outer, y + 0.55, y + 0.85, C.brick);
  walls(m, outer, y + 0.85, y + 2.8 / M, wall);
}
