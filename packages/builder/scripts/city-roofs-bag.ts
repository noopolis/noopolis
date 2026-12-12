// Reads the 3D BAG's CityJSON tiles (city-roofs-fetch.ts): each building's id, footprint (LoD0), ground level and the
// roof faces of its LoD2.2 model, in the Dutch national grid (RD New, EPSG:28992) with NAP heights. `rdToWgs84` turns
// grid points into latitude and longitude by the published approximation (Schreutelaar), good to about a decimetre
// over Amsterdam; the bake then shifts the whole model onto the mapped footprints by their median offset.

export type Xyz = [number, number, number];
export interface BagBuilding {
  id: string;
  // The footprint's outer ring, x east and y north in metres of the national grid.
  footprint: [number, number][];
  // Ground level, metres above NAP.
  ground: number;
  // The outer ring of each roof face, in grid metres with NAP heights.
  roofs: { outer: Xyz[]; holes: Xyz[][] }[];
}

interface CityObject {
  type: string;
  attributes?: Record<string, unknown>;
  children?: string[];
  geometry?: { type: string; lod: string; boundaries: unknown; semantics?: { surfaces: { type: string }[]; values: unknown } }[];
}
interface CityJson { transform: { scale: Xyz; translate: Xyz }; vertices: Xyz[]; CityObjects: Record<string, CityObject> }

// Coefficients of the approximation: [p, q, K] for latitude and [p, q, L] for longitude, in arc seconds.
const K: readonly (readonly [number, number, number])[] = [[0, 1, 3235.65389], [2, 0, -32.58297], [0, 2, -0.2475], [2, 1, -0.84978],
  [0, 3, -0.0655], [2, 2, -0.01709], [1, 0, -0.00738], [4, 0, 0.0053], [2, 3, -0.00039], [4, 1, 0.00033], [1, 1, -0.00012]];
const L: readonly (readonly [number, number, number])[] = [[1, 0, 5260.52916], [1, 1, 105.94684], [1, 2, 2.45656], [3, 0, -0.81885],
  [1, 3, 0.05594], [3, 1, -0.05607], [0, 1, 0.01199], [3, 2, -0.00256], [1, 4, 0.00128], [0, 2, 0.00022], [2, 0, -0.00022], [5, 0, 0.00026]];

/** Latitude and longitude (WGS84) of a point of the national grid. */
export function rdToWgs84(x: number, y: number): [lat: number, lon: number] {
  const dx = (x - 155000) * 1e-5, dy = (y - 463000) * 1e-5;
  const sum = (terms: typeof K): number => terms.reduce((s, [p, q, c]) => s + c * dx ** p * dy ** q, 0);
  return [52.1551744 + sum(K) / 3600, 5.38720621 + sum(L) / 3600];
}

/** The buildings of one tile. */
export function readBagTile(file: CityJson): BagBuilding[] {
  const { scale, translate } = file.transform;
  const vertex = (i: number): Xyz => {
    const v = file.vertices[i]!;
    return [v[0] * scale[0] + translate[0], v[1] * scale[1] + translate[1], v[2] * scale[2] + translate[2]];
  };
  const out: BagBuilding[] = [];
  for (const [id, object] of Object.entries(file.CityObjects)) {
    if (object.type !== "Building") continue;
    const lod0 = object.geometry?.find((g) => g.lod === "0");
    const surfaces = lod0?.boundaries as number[][][] | undefined;
    const footprint = (surfaces?.[0]?.[0] ?? []).map((i) => vertex(i)).map(([x, y]): [number, number] => [x, y]);
    const ground = Number(object.attributes?.["b3_h_maaiveld"] ?? NaN);
    const roofs: BagBuilding["roofs"] = [];
    for (const child of object.children ?? []) {
      const lod22 = file.CityObjects[child]?.geometry?.find((g) => g.lod === "2.2" && g.type === "Solid");
      if (!lod22?.semantics) continue;
      const shells = lod22.boundaries as number[][][][], values = lod22.semantics.values as (number | null)[][];
      shells.forEach((shell, s) => shell.forEach((surface, f) => {
        const kind = lod22.semantics!.surfaces[values[s]?.[f] ?? -1]?.type;
        const ring = surface[0];
        if (kind === "RoofSurface" && ring && ring.length >= 3) roofs.push({ outer: ring.map(vertex), holes: surface.slice(1).map((hole) => hole.map(vertex)) });
      }));
    }
    if (footprint.length >= 3 && Number.isFinite(ground)) out.push({ id, footprint, ground, roofs });
  }
  return out;
}

/** The id the mapped buildings tag (`ref:bag`, leading zeros often dropped) as the 3D BAG writes it. */
export const bagId = (ref: string): string => "NL.IMBAG.Pand." + ref.trim().padStart(16, "0");
