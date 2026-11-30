import { cityMesh, illuminated } from "../../../shared/three/city-mesh.ts";
import { streetFaceDepth, streetOccludes } from "./street-vehicle-picking.ts";
import type { CityMesh, Material, Paint } from "../../../shared/three/city-mesh.ts";
import type { SceneCamera } from "../../../shared/layout/scene-camera.ts";
import type { Overlay } from "../../../shared/three/scene-input.ts";
import type { Point3, RoadSection } from "../layout/street-path-types.ts";

// One straight piece of a road: the point at a fraction along it, across it and above it.
export interface RoadSpan { at(t: number, across?: number, rise?: number): Point3; size: number; start: number; points: Point3[] }
// A road with its cross sections, length and the box that holds it, for picking and closures.
export interface RoadShape {
  id: string; label: string; kind: string; halfWidth: number; lanes: number;
  spans: RoadSpan[]; length: number; center: Point3; extent: Point3;
}
// A preview of one road section: its mesh, how opaque it draws and the box that holds it.
export interface SectionPreview { mesh: CityMesh; alpha: number; center: Point3; extent: Point3 }
type Marker = (mesh: CityMesh, road: RoadShape, distance: number, direction: number) => void;

// The same cross section defines the selectable pavement and the painted rails.
// All coordinates come from the placed road, including its grade on a bridge.
// A road section as the layout lists it; a section without a kind is a plain road.
export type RoadInput = Omit<RoadSection, "kind"> & { kind?: string };

export function roadShape(road: RoadInput): RoadShape {
  const spans: RoadSpan[] = [];
  const lo: Point3 = [Infinity, Infinity, Infinity], hi: Point3 = [-Infinity, -Infinity, -Infinity];
  let length = 0;
  for (let i = 1; i < road.points.length; i++) {
    const a = road.points[i - 1], b = road.points[i];
    if (!a || !b) continue;
    const dx = b[0] - a[0], dz = b[2] - a[2], size = Math.hypot(dx, dz);
    if (!size) continue;
    const at = (t: number, across = 0, rise = 0): Point3 => [
      a[0] + dx * t - dz * across / size,
      a[1] + (b[1] - a[1]) * t + rise,
      a[2] + dz * t + dx * across / size,
    ];
    const width = road.halfWidth;
    const points: Point3[] = [
      at(0, -width, .04), at(1, -width, .04), at(1, width, .04), at(0, width, .04),
    ];
    spans.push({ at, size, start: length, points });
    for (const p of points) for (const k of [0, 1, 2] as const) {
      lo[k] = Math.min(lo[k], p[k]);
      hi[k] = Math.max(hi[k], p[k]);
    }
    length += size;
  }
  lo[1] -= .1; hi[1] += 1.15;
  const center: Point3 = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
  const extent: Point3 = [(hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2, (hi[2] - lo[2]) / 2];
  return { id: road.id, label: road.label, kind: road.kind || "road", halfWidth: road.halfWidth,
    lanes: road.lanes ?? 2, spans, length, center, extent };
}

// Two feet, a striped rail and two amber reflectors. The top edge keeps the
// closure visible from Street plan and either end of the street.
function barricade(mesh: CityMesh, road: RoadShape, distance: number, direction: number): void {
  const span = road.spans.find(s => s.start + s.size >= distance);
  if (!span) return;
  const t = (distance - span.start) / span.size;
  const width = road.halfWidth, shared = road.lanes === 1;
  const half = shared ? Math.min(.9, width * .52) : width * .37;
  const unit = Math.min(1.15, half / .8);
  // A driver already inside the closure can leave in the opposite lane.
  // Shared single tracks carry a sign along the shoulder and stay clear down the middle.
  const offset = direction * (shared ? width - .16 * unit : width * .54);
  const point = shared
    ? (side: number, y: number, along: number) => span.at(t + side / span.size, offset + along * .43, y)
    : (side: number, y: number, along: number) => span.at(t + along / span.size, offset + side, y);
  function beam(l: number, r: number, y: number, h: number, d: number, color: Material): void {
    const z = d / 2, top = y + h;
    mesh.face([point(l, top, -z), point(r, top, -z), point(r, top, z), point(l, top, z)], color);
    for (const side of [-z, z])
      mesh.face([point(l, y, side), point(r, y, side), point(r, top, side), point(l, top, side)], color, .91);
    for (const end of [l, r])
      mesh.face([point(end, y, -z), point(end, y, z), point(end, top, z), point(end, top, -z)], color, .77);
  }
  for (const side of [-half * .75, half * .75]) {
    beam(side - unit * .12, side + unit * .12, 0, .11 * unit, .57 * unit, "#343e40");
    beam(side - unit * .05, side + unit * .05, .09 * unit, .63 * unit, .12 * unit, "#a9b2a9");
    beam(side - unit * .085, side + unit * .085, .78 * unit, .13 * unit, .14 * unit, illuminated("#ffc15e"));
  }
  const bottom = .46 * unit, top = .8 * unit, depth = .19 * unit;
  beam(-half, half, bottom, top - bottom, depth, "#efad62");
  const stripes = Math.max(2, Math.round(half / (unit * .42)));
  const pitch = 2 * half / stripes, slant = Math.min(pitch * .25, .17 * unit);
  for (let i = 0; i < stripes; i++) {
    const a = -half + i * pitch + pitch * .08, b = a + pitch * .38;
    for (const z of [-depth / 2 - .003, depth / 2 + .003])
      mesh.face([point(a, bottom, z), point(b, bottom, z), point(b + slant, top, z), point(a + slant, top, z)], "#fff3d4");
    mesh.face([point(a + slant, top + .003, -depth / 2), point(b + slant, top + .003, -depth / 2),
      point(b + slant, top + .003, depth / 2), point(a + slant, top + .003, depth / 2)], "#fff3d4");
  }
}

function walkwayMarker(mesh: CityMesh, section: RoadShape, distance: number): void {
  const s = section.spans.find(span => span.start + span.size >= distance);
  if (!s) return;
  const t = (distance - s.start) / s.size, width = section.halfWidth;
  const depth = Math.min(.17, width * .45, section.length * .1) / s.size;
  for (let i = 0; i < 5; i++) {
    const lo = width * (-.9 + .36 * i), hi = lo + width * .36;
    mesh.face([s.at(t - depth, lo, .026), s.at(t + depth, lo, .026),
      s.at(t + depth, hi, .026), s.at(t - depth, hi, .026)], i % 2 ? "#fff3d4" : "#e58d45");
  }
  const at = s.at(t, width * .77), w = Math.min(.14, width * .34);
  mesh.box(at[0], at[1], at[2], w, .34, w, "#d9823f");
  mesh.box(at[0], at[1] + .23, at[2], w * 1.04, .075, w * 1.04, illuminated("#ffe4a6"));
}

export function roadFurniture(roads: readonly RoadShape[], closed: ReadonlySet<string>): CityMesh | null {
  if (!closed.size) return null;
  const mesh = cityMesh();
  for (const road of roads) {
    if (!closed.has(road.id) || !road.length) continue;
    mesh.tag(road.id);
    const inset = Math.min(road.length * .22, road.halfWidth + .7);
    const mark: Marker = road.kind === "walkway" ? walkwayMarker : barricade;
    mark(mesh, road, inset, 1);
    mark(mesh, road, road.length - inset, -1);
  }
  return mesh.faces.length ? mesh : null;
}

const previews = new WeakMap<RoadShape, Map<boolean, SectionPreview>>();
// Each bank, bridge or paving curve keeps its own width and elevation. Occluding
// trees, walls, moving bodies and opposite decks retain their ordinary depth.
export function sectionPreview(section: RoadShape | null | undefined, closed: boolean): SectionPreview | null {
  if (!section) return null;
  let cache = previews.get(section);
  if (!cache) previews.set(section, cache = new Map());
  const known = cache.get(closed);
  if (known) return known;
  const mesh = cityMesh(), width = section.halfWidth, edge = width * .86;
  const ink = illuminated(closed ? "#ffb577" : "#acffde"), wash = closed ? "#d77f49" : "#4ab39b";
  for (const span of section.spans) {
    for (const [lo, hi, color] of [[-width, -edge, ink], [-edge, edge, wash], [edge, width, ink]] as const)
      mesh.face([span.at(0, lo, .05), span.at(1, lo, .05), span.at(1, hi, .05), span.at(0, hi, .05)], color);
    if (!closed) continue;
    const spacing = Math.max(1.2, width * 2);
    const start = Math.ceil(span.start / spacing) * spacing - span.start;
    for (let d = start; d < span.size - .1; d += spacing) {
      const a = d / span.size, b = Math.min(1, (d + spacing * .18) / span.size);
      const c = Math.min(1, b + .13 / span.size), f = Math.min(1, a + .13 / span.size);
      mesh.face([span.at(a, -edge, .051), span.at(f, -edge, .051), span.at(c, edge, .051), span.at(b, edge, .051)], ink);
    }
  }
  const layer: SectionPreview = { mesh, alpha: .73, center: section.center, extent: section.extent };
  cache.set(closed, layer);
  return layer;
}

// Picking reads only a face's corners, so a road span stands in for a mesh face with no paint.
const unpainted: Paint = { css: "", rgb: [0, 0, 0], emissive: false };

export function roadAt(roads: readonly RoadShape[], furniture: CityMesh | null | undefined, scene: CityMesh, camera: SceneCamera,
  x: number, y: number, overlay?: Overlay): RoadShape | null {
  let hit: RoadShape | undefined, depth = -Infinity;
  const reach = (axis: readonly number[], e: Point3) => Math.abs(axis[0] ?? 0) * e[0] + Math.abs(axis[1] ?? 0) * e[1] + Math.abs(axis[2] ?? 0) * e[2];
  for (const road of roads) {
    const p = camera.project(road.center);
    if (Math.abs(x - p.x) > camera.scale * reach(camera.right, road.extent) ||
        Math.abs(y - p.y) > camera.scale * reach(camera.down, road.extent)) continue;
    for (const face of road.spans) {
      const z = streetFaceDepth({ points: face.points, paint: unpainted, owner: null }, camera, x, y);
      if (z > depth) { depth = z; hit = road; }
    }
    for (const face of furniture?.owners.get(road.id)?.faces || []) {
      const z = streetFaceDepth(face, camera, x, y);
      if (z > depth) { depth = z; hit = road; }
    }
  }
  // Paint and paving seams are on the road. A roof, wall or raised deck hides it.
  if (!hit || streetOccludes(scene, camera, x, y, depth + .045, overlay)) return null;
  return hit;
}
