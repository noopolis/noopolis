import type { Point } from "../layout/scene-camera.ts";
import { illuminated } from "./city-mesh.ts";
import type { CitySolids } from "./city-mesh.ts";
import { citySurfaceIndex } from "../layout/city-surfaces.ts";
import { VENUE_SIGN_FINISHES } from "../layout/city-venues.ts";
import { drawSignLine, measureSign } from "./city-sign-type.ts";
import type { SignDraw, SignMeasure } from "./city-sign-type.ts";
import { drawNativeSign, measureNativeSign } from "./city-sign-native.ts";

// Face colour and metal return colour.
type Finish = readonly [face: string, metal: string];
const office: Finish = ["#a8d7fd", "#445f83"];
const roman: Finish = ["#f4d28f", "#806146"];
// Enamel faces and painted metal returns read against the roof from street level.
const finishes: Readonly<Record<string, Finish>> = {
  press: ["#ff9279", "#823f42"], school: ["#aaeddc", "#376e69"],
  hospital: ["#9cdef3", "#40698a"], depot: ["#ffc562", "#90543d"],
  market: ["#ffe08b", "#88683f"], house: ["#f4e7cb", "#73625d"],
  ...VENUE_SIGN_FINISHES,
  office, roman,
};

// Where a placed name sits: its centre, size and the mesh faces it added.
export interface PlacedSign {
  name: string;
  at: [number, number, number];
  width: number;
  height: number;
  firstFace: number;
  faceCount: number;
}
// A building or park shell, as far as a sign needs to know.
export interface SignShell { width: number; depth: number; base: number; height: number }
// A place whose name is mounted on its roof.
export interface RoofPlace {
  id: string;
  name?: string | null | undefined;
  kind: string;
  use: string;
  x: number;
  z: number;
  tower?: number | undefined;
  cityArchitecture?: string | undefined;
  shell: SignShell;
  roofSign?: PlacedSign | undefined;
}
// A floating park whose name hangs over its canopy.
export interface ParkPlace {
  name?: string | null | undefined;
  x: number;
  z: number;
  shell: { width: number; depth: number };
  parkSign?: PlacedSign | undefined;
}
// A standalone organization shown with its roof open.
export interface EntranceBuilding {
  root?: { name?: string | null | undefined } | null | undefined;
  width: number;
  depth: number;
  summit?: boolean | undefined;
}

// A name fitted to a width: its lines and the drawing routine that suits its script.
interface Lettering {
  lines: string[];
  height: number;
  width: number;
  measure: SignMeasure;
  draw: SignDraw;
}

function lettering(name: string | null | undefined, width: number, desired: number, minimum = desired * .28): Lettering | undefined {
  const text = name?.trim().replace(/\s+/gu, " ");
  if (!text) return;
  const native = !measureSign(text);
  const measure = native ? measureNativeSign : measureSign;
  const length = measure(text);
  if (!length || length * minimum > width * 2) return;
  let lines: string[] = [text], longest = length;
  // Prefer a single wordmark. A balanced break keeps longer names readable.
  if (length * desired > 1.27 * width) {
    for (let i = text.indexOf(" "); i !== -1; i = text.indexOf(" ", i + 1)) {
      const pair = [text.slice(0, i), text.slice(i + 1)];
      const span = Math.max(...pair.map(measure));
      if (span < longest) { lines = pair; longest = span; }
    }
  }
  const height = Math.min(desired * (lines.length === 1 ? 1 : .83), width / longest);
  if (height < minimum) return;
  return { lines, height, width: longest * height, measure, draw: native ? drawNativeSign : drawSignLine };
}

function mountedName(mesh: CitySolids, name: string, x: number, z: number, type: Lettering,
  topAt: (x: number) => number, finish: Finish, lit = false): PlacedSign {
  const h = type.height, span = type.width, depth = h * .16;
  const feet = [-.36, .36].map(offset => x + span * offset);
  const clearance = Math.max(...[-.49,-.36,-.2,0,.2,.36,.49].map(n => topAt(x + span * n)));
  // The two feet can meet different elevations on a pitched roof.
  const baseline = clearance + h * .29;
  const metal = finish[1];
  for (const foot of feet) {
    const y = topAt(foot);
    mesh.box(foot, y, z, h * .12, baseline - y, depth, metal);
  }
  const pitch = h * 1.38;
  const first = mesh.faces.length;
  type.lines.forEach((line, i) => {
    const y = baseline + (type.lines.length - i - 1) * pitch;
    const lineWidth = type.measure(line) * h;
    mesh.box(x, y - h * .085, z, lineWidth + h * .07, h * .08, depth * .72, metal);
    type.draw(mesh, line, { x, y, z, height: h, width: lineWidth, depth, face: illuminated(finish[0], lit), side: metal });
  });
  if (type.lines.length > 1) for (const foot of feet)
    mesh.box(foot, baseline, z - depth * .22, h * .055, pitch, depth * .5, metal);
  const height = h + (type.lines.length - 1) * pitch;
  return { name, at: [x, baseline + height * .52, z], width: span, height, firstFace: first,
    faceCount: mesh.faces.length - first };
}

export function floatParkName(mesh: CitySolids, place: ParkPlace, canopy: number): void {
  const { width, depth } = place.shell;
  const name = place.name, type = lettering(name, width * .9, width * .135, 0);
  if (!type || !name) return;
  const { height: h, lines } = type, baseline = canopy + .22 + h * .32;
  const z = place.z + depth * .08, pitch = h * 1.38, firstFace = mesh.faces.length;
  for (const [i, line] of lines.entries()) {
    type.draw(mesh, line, { x: place.x, y: baseline + (lines.length - 1 - i) * pitch, z,
      width: type.measure(line) * h, height: h, depth: h * .19, face: illuminated("#e3f4b6"), side: "#34664e" });
  }
  const height = h + (lines.length - 1) * pitch;
  place.parkSign = { name, at: [place.x, baseline + height / 2, z], width: type.width, height,
    firstFace, faceCount: mesh.faces.length - firstFace };
}

// `architecture` letters the sign in a dressing skin's art set instead of the place's own.
export function mountRoofName(mesh: CitySolids, place: RoofPlace, architecture = place.cityArchitecture): void {
  const owner = mesh.owners.get(place.id);
  if (!owner || !place.name || place.kind === "park") return;
  const { width, depth, base, height } = place.shell;
  const { x, z } = place;
  const roof = base + height;
  const home = place.kind === "house", isRoman = architecture === "roman";
  const cap = Math.min(2.6, width * (home ? .105 : place.tower ? .23 : .16));
  const type = lettering(place.name, width * (home ? .86 : .92), cap);
  if (!type) return;
  const signZ = z + depth * (home ? .41 : .34);
  const bounds = [x - width, x + width, signZ - .06, signZ + .06];
  const roofFaces = owner.faces.filter(f => f.points.some((p: Point) => (p[1] ?? 0) >= roof - .25));
  const surface = citySurfaceIndex(bounds, roofFaces);
  const topAt = (px: number): number => {
    const y = surface.sample(px, signZ, false);
    return Number.isFinite(y) ? y : roof;
  };
  mesh.tag(place.id);
  place.roofSign = mountedName(mesh, place.name, x, signZ, type, topAt,
    finishes[isRoman ? "roman" : home ? "house" : place.use] || office, !isRoman && !home);
}

// Standalone organizations are displayed with the roof open. Their street-facing
// cornice carries the name above the entrance, keeping the rooms visible.
export function mountEntranceName(mesh: CitySolids, building: EntranceBuilding): void {
  const name = building.root?.name;
  if (!name) return;
  const { width, depth } = building;
  const span = Math.min(width * .59, 14), z = depth / 2 + .22;
  const type = lettering(name, span, Math.min(1.3, width * .065));
  if (!type) return;
  const columns = Math.min(4.4, Math.max(2.4, type.width * .75));
  for (const side of [-1, 1]) mesh.box(side * columns / 2, .42, z, .16, 2.43, .26, "#718479");
  mesh.box(0, 2.83, z, Math.max(columns + .5, type.width + .15), .14, .35, "#8d9b89");
  mountedName(mesh, name, 0, z, type, () => 2.97, building.summit ? roman : office, !building.summit);
}
