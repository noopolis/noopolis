// What the open map says a street or a square is paved with, for the places the street survey leaves out or saw before
// they were rebuilt (city-map-bake-survey.ts). Areas and lines in metres from the map's north-west corner.
import { lineIndex } from "../src/worlds/engines/street/layout/city-map-plane.ts";
import type { SurveyMaterial } from "../src/worlds/engines/street/layout/city-map-survey.ts";
import type { Point2 } from "../src/worlds/shared/layout/index.ts";
import type { Rings } from "./city-map-bake-survey-geometry.ts";

/** What the fetch asks the open map for. */
export const SURFACE_QUERY = `(way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street)(_link)?$"]["surface"];way["highway"="service"]["area"!="yes"]["surface"~"^(sett|cobblestone|unhewn_cobblestone)$"];way["area"="yes"]["surface"="sett"];way["place"="square"]["surface"="sett"];);out tags geom;`;
export interface OpenWay { id: number; tags?: Record<string, string>; geometry?: { lat: number; lon: number }[] }

// Pieces with setts in the open map that are asphalt on photos of 2017 to 2024, that cross a wide asphalt street to a
// paved mouth, or that were a building site: Hegelplatz, Marlene-Dietrich-Platz, Reichstagufer, Saarbrücker Straße,
// Claire-Waldoff-Promenade, Karl-Marx-Allee, Alex-Wedding-Straße, Joachim-Karnatz-Allee, Unterbaumstraße. The last yard entrance is surveyed asphalt.
const ASPHALT: ReadonlySet<number> = new Set([122820534, 1119838636, 305640730, 671587649, 194073677, 4606254, 896703364, 1167428150, 310849037, 1095407472, 261565091, 977762573, 23129533]);
// Setts up to this long (m) are small ones. Where the map gives no size, a carriageway has large ones, as nine in ten
// of the survey's have, and a square small ones.
const SMALL = .13;

/** The paving of a way of the open map; undefined for what the bake does not tell apart from asphalt. */
export function openMaterial({ id, tags = {} }: OpenWay, square: boolean): SurveyMaterial | undefined {
  if (/^(sett|cobblestone|unhewn_cobblestone)$/.test(tags["surface"] ?? "")) {
    if (ASPHALT.has(id)) return undefined;
    const length = Number.parseFloat(tags["sett:length"] ?? "");
    return (Number.isNaN(length) ? square : length < SMALL) ? "small-sett" : "large-sett";
  }
  return tags["surface"] === "paving_stones" ? "pavers" : undefined;
}

/** The ways as map features: streets as lines and squares as outlines, with their material or none. */
export function surfaceFeatures(ways: readonly OpenWay[]): { type: "Feature"; properties: { material: string; square: boolean; service?: boolean }; geometry: { type: string; coordinates: unknown } }[] {
  return ways.flatMap((way) => {
    const line = (way.geometry ?? []).map(({ lat, lon }) => [lon, lat]), square = way.tags?.["area"] === "yes" || way.tags?.["place"] === "square";
    const material = openMaterial(way, square) ?? "asphalt";
    if (line.length < (square ? 4 : 2) || square && !material.endsWith("sett")) return [];
    return [{ type: "Feature" as const, properties: { material, square, ...(way.tags?.["highway"] === "service" && !square && { service: true }) }, geometry: square ? { type: "Polygon", coordinates: [line] } : { type: "LineString", coordinates: line } }];
  });
}

export interface PavedLine { line: readonly Point2[]; material: SurveyMaterial }
/** How far (m) a street's line of the open map may lie from the map's own, and from one sample to the next. */
const BESIDE = 2.5, STEP = 2;

const samples = (line: readonly Point2[]): Point2[] => line.slice(1).flatMap((b, i) => {
  const a = line[i]!, steps = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / STEP));
  return Array.from({ length: steps }, (_, k): Point2 => [a[0] + (b[0] - a[0]) * (k + .5) / steps, a[1] + (b[1] - a[1]) * (k + .5) / steps]);
});

/** The stretches of the map's carriageways whose paving the open map tells. */
export function pavedLanes<Lane extends { line: readonly Point2[]; half: number }>(lanes: readonly Lane[], streets: readonly PavedLine[]): { line: Point2[]; half: number; material: SurveyMaterial }[] {
  const index = lineIndex(streets.map(({ line }) => line), 12), found: { line: Point2[]; half: number; material: SurveyMaterial }[] = [];
  for (const { line, half } of lanes) {
    let run: { line: Point2[]; half: number; material: SurveyMaterial } | undefined;
    const points = samples(line);
    points.forEach((p, i) => {
      const near = index.near(p, BESIDE), material = near && streets[near.line]!.material;
      if (run && run.material !== material) run = undefined;
      if (!material) return;
      if (!run) found.push(run = { line: i ? [] : [line[0]!], half, material });
      run.line.push(p);
      if (i === points.length - 1) run.line.push(line.at(-1)!);
    });
  }
  return found.filter((run) => run.line.length > 1);
}

/** What a surveyed asphalt carriageway is paved with today: setts, where most of the streets inside it have them. */
export function repaved(streets: readonly PavedLine[]): (inside: (p: Point2) => boolean, box: readonly [number, number, number, number]) => SurveyMaterial | undefined {
  const points = streets.flatMap(({ line, material }) => samples(line).map((at) => ({ at, material })));
  return (inside, [l, r, n, f]) => {
    const tally = new Map<SurveyMaterial, number>();
    let all = 0;
    for (const { at, material } of points) {
      if (at[0] < l || at[0] > r || at[1] < n || at[1] > f || !inside(at)) continue;
      all++;
      if (material.endsWith("sett")) tally.set(material, (tally.get(material) ?? 0) + 1);
    }
    return all < 4 ? undefined : [...tally].find(([, some]) => some > all * .6)?.[0];
  };
}

export interface Square { rings: Rings; material: SurveyMaterial }
