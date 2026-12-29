// The models of the Colosseum after its drawings: made one a frame when the building first comes into view, and the cloth
// of the awning anew for every state of it. Only the city that has the building fetches this code (view/colosseum.ts).
import { citySolids, type CitySolids } from "../../../shared/layout/index.ts";
import { asMesh, type CityMesh } from "../../../shared/three/index.ts";
import type { CityMap, MapBuilding } from "../layout/city-map-data.ts";
import { drawAwningCloth, drawAwningFrame, type AwningState } from "../layout/colosseum-awning.ts";
import { drawColosseumBelow } from "../layout/colosseum-below.ts";
import { drawColosseumCavea } from "../layout/colosseum-cavea.ts";
import { drawColosseumGround } from "../layout/colosseum-ground.ts";
import { drawColosseumBlocks, drawColosseumCarved, drawColosseumMarble } from "../layout/colosseum-marble.ts";
import { drawColosseumFoot, drawColosseumOutside } from "../layout/colosseum-outside.ts";
import { colosseumSite, type ColosseumSite } from "../layout/colosseum-plan.ts";
import { drawColosseumStatues } from "../layout/colosseum-statues.ts";

export type ColosseumPart = "outside" | "cavea" | "marble" | "blocks" | "carved" | "masts" | "figures" | "farFigures";
const PARTS: Readonly<Record<ColosseumPart, (m: CitySolids, site: ColosseumSite) => void>> = {
  outside: drawColosseumOutside, cavea: drawColosseumCavea, marble: drawColosseumMarble, blocks: drawColosseumBlocks, carved: drawColosseumCarved, masts: drawAwningFrame,
  farFigures: (m, site) => { drawColosseumStatues(m, site, false); }, figures: (m, site) => { drawColosseumStatues(m, site, true); },
};

export interface ColosseumBody {
  readonly site: ColosseumSite;
  /** Makes one part that is still missing; true once all stand. */
  step(): boolean;
  part(name: ColosseumPart): CityMesh | undefined;
  cloth(state: AwningState): CityMesh;
  /** The ground floor, cut open over what lies below it; made when a visitor first opens the building. */
  opened(): CityMesh;
}

const made = (draw: (m: CitySolids) => void): CityMesh => { const m = citySolids(); draw(m); return asMesh(m); };

export function colosseumBody(map: CityMap, b: MapBuilding): ColosseumBody {
  const site = colosseumSite(map, b), parts = new Map<ColosseumPart, CityMesh>(), names = Object.keys(PARTS) as ColosseumPart[];
  let ground: CityMesh | undefined, shown: { readonly state: AwningState; readonly mesh: CityMesh } | undefined;
  return {
    site,
    step() {
      const next = names.find((name) => !parts.has(name));
      if (next) parts.set(next, made((m) => { PARTS[next](m, site); }));
      return parts.size === names.length;
    },
    part: (name) => parts.get(name),
    opened: () => ground ??= made((m) => { for (const draw of [drawColosseumFoot, drawColosseumGround, drawColosseumBelow]) draw(m, site); }),
    cloth(state) {
      if (shown?.state !== state) shown = { state, mesh: made((m) => { drawAwningCloth(m, site, state); }) };
      return shown.mesh;
    },
  };
}
