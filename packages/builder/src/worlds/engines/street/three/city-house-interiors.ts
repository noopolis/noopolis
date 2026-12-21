// Short-range layer independent of street clutter. A 28.8 m cell owns a house by its centre,
// but culling includes the whole footprint. Opening a place removes its interior by the same span.
import { finishSteps, type WorkSteps } from "../../../core/index.ts";
import type { TileData, TileLevel, TileSpan } from "../../../shared/three/index.ts";
import type { MapBox, MapBuilding } from "../layout/city-map-data.ts";
import { mapLandmark } from "../layout/city-map-landmarks.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { housePlotId } from "../layout/pompeii-house-plan.ts";
import { drawPompeiiHouse } from "./city-backdrop-ancient.ts";
import type { BackdropIndex } from "./city-backdrop-index.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";

export function houseInteriors(index: BackdropIndex,places?: ReadonlyMap<string,number>): TileLevel {
  const size = 12, placed = new Set(places?.values());
  let ceiling = GROUND_Y;
  const cells = new Map<number,{ box: MapBox; houses: MapBuilding[] }>();
  for (const b of index.map.buildings) {
    const landmark = mapLandmark(index.map, b);
    const plotId = housePlotId(b);
    const houseLandmark = plotId === "r6-i12-p2" || plotId === "r1-i8-p9" || plotId === "r7-i1-p36" || plotId === "r1-i6-p7";
    if (!plotId || (!placed.has(b.index) && !index.drawsHouse(b)) || (landmark && !houseLandmark)) continue;
    ceiling = Math.max(ceiling,GROUND_Y+b.base+3);
    const key = index.key(size,b.centre), [l,r,n,f] = b.box;
    const cell = cells.get(key) ?? { box:[l,r,n,f], houses:[] };
    cell.box = [Math.min(l,cell.box[0]),Math.max(r,cell.box[1]),Math.min(n,cell.box[2]),Math.max(f,cell.box[3])];
    cell.houses.push(b);
    cells.set(key,cell);
  }
  function* buildInSteps(col: number, row: number): WorkSteps<TileData> {
    const sink = new BackdropSink(8192), spans = new Map<number,TileSpan>();
    const houses = cells.get(index.keyAt(size,col,row))?.houses ?? [];
    for (let i = 0; i < houses.length; i++) {
      const b = houses[i]!, first = sink.floats / 6;
      drawPompeiiHouse(sink,b,true,index.map);
      spans.set(b.index,[first,sink.floats / 6,0,0]);
      if (i + 1 < houses.length) yield;
    }
    return { flats:sink.result(), spans };
  }
  return {
    // Reject the whole layer from above. A large cell can reach the frustum even if all of its rooms are far away.
    size, from:36, floor:GROUND_Y, ceiling, maxEyeY:ceiling+2, indoor:true,
    box:(col,row) => cells.get(index.keyAt(size,col,row))?.box ?? null,
    build: (col, row) => finishSteps(buildInSteps(col, row)),
    buildInSteps,
  };
}
