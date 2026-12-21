// OpenStreetMap elements as the bake reads them (Overpass JSON with geometry, and the open-data imports in the same
// form), read from a city's download folder, and the shapes they make in scene units.
import { readFile } from "node:fs/promises";
import { stitchRings, type P } from "./city-map-geometry.ts";
import type { Tags } from "./city-map-tags.ts";

export interface LatLon { lat: number; lon: number }
export interface Member { type: string; ref: number; role: string; geometry?: LatLon[] }
export interface Element { type: "node" | "way" | "relation"; id: number; tags?: Tags; lat?: number; lon?: number;
  nodes?: number[]; geometry?: LatLon[]; members?: Member[] }

/** The elements of some downloaded files, each once: a relation keeps the copy with the most member geometry. */
export async function readElements(files: readonly URL[], into = new Map<string, Element>()): Promise<Map<string, Element>> {
  for (const file of files)
    for (const element of (JSON.parse(await readFile(file, "utf8")) as { elements: Element[] }).elements) {
      const key = element.type + element.id;
      const prev = into.get(key);
      if (prev && element.type === "relation" && prev.members?.length && element.members?.length) {
        const prevGeom = prev.members.filter((m) => m.geometry?.length).length;
        const nextGeom = element.members.filter((m) => m.geometry?.length).length;
        if (prevGeom > nextGeom) continue;
      }
      into.set(key, element);
    }
  return into;
}

/** Lines, rings and areas of elements, projected to scene units. */
export function elementGeometry(project: (g: LatLon) => P) {
  const line = (geometry: LatLon[] | undefined): P[] => (geometry ?? []).map(project);
  const ring = (geometry: LatLon[] | undefined): P[] => {
    const points = line(geometry);
    return points.length > 1 && points[0]![0] === points.at(-1)![0] && points[0]![1] === points.at(-1)![1] ? points.slice(0, -1) : points;
  };
  const closed = (e: Element): boolean => !!e.nodes && e.nodes.length > 3 && e.nodes[0] === e.nodes.at(-1);
  // A closed way's ring, or a multipolygon's outer and inner rings.
  function areaRings(e: Element): { outer: P[][]; inner: P[][] } {
    if (e.type === "way") return closed(e) ? { outer: [ring(e.geometry)], inner: [] } : { outer: [], inner: [] };
    const parts = (role: string) => stitchRings((e.members ?? []).filter((m) => m.type === "way" && m.role === role && m.geometry)
      .map((m) => ({ nodes: m.geometry!.map((g) => g.lat + "," + g.lon), points: line(m.geometry) })));
    return { outer: parts("outer"), inner: parts("inner") };
  }

  // The clip: the extent area, or the hull of the named waterways and extra points grown by `grow` (Amsterdam: the
  return { line, ring, closed, areaRings };
}

// Thin densely imported park/street tree clusters when a city exceeds 8,000 trees so backdrop tiles stay on budget.
export function thinPoints(points: readonly P[], gap: number): P[] {
  const kept: P[] = [], cells = new Map<string, P[]>(), g2 = gap * gap;
  for (const p of points) {
    const cx = Math.floor(p[0] / gap), cz = Math.floor(p[1] / gap);
    let close = false;
    for (let dx = -1; dx <= 1 && !close; dx++)
      for (let dz = -1; dz <= 1 && !close; dz++)
        for (const q of cells.get((cx + dx) + "," + (cz + dz)) ?? [])
          if ((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 < g2) { close = true; break; }
    if (close) continue;
    kept.push(p);
    const key = cx + "," + cz, list = cells.get(key);
    if (list) list.push(p); else cells.set(key, [p]);
  }
  return kept;
}
