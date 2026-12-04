import { bendOffset, bendX, canalBend, canalWidth, crossStreetHalf, quayWidth } from "../../../shared/layout/amsterdam-layout.ts";
import type { CanalBelt } from "../../../shared/layout/city-layout-types.ts";
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import { crossCanalHalf, waterLevel, waterPolygons } from "./amsterdam-water.ts";

const turf = "#82976b";
const land = .275;
type Bounds = [number, number, number, number];

export function canalTerrain(mesh: CitySolids, belt: CanalBelt, bounds: Bounds, water: string): void {
  const [left, right, near, far] = bounds;
  const first = belt.canals[0]!, last = belt.canals.at(-1)!;
  const half = canalWidth / 2, mouth = crossCanalHalf;
  mesh.box((left + right) / 2, -1.42, (near + far) / 2, right - left, 1.28, far - near, "#626857");
  for (const polygon of waterPolygons(belt)) mesh.face(polygon.map(([x, z]) => [x, waterLevel, z]), water);

  // Split dry land at each mouth and at the kink. No ground face covers a waterway.
  const cuts = [left, first.left - mouth, first.left + mouth, bendX, first.right - mouth, first.right + mouth, right];
  for (let i = 1; i < cuts.length; i++) {
    const a = cuts[i - 1]!, b = cuts[i]!;
    const turfStrip = (nearA: number, nearB: number, farA: number, farB: number) =>
      mesh.face([[a, land, nearA], [b, land, nearB], [b, land, farB], [a, land, farA]], turf);
    if (b <= first.left - mouth || a >= first.right + mouth) {
      turfStrip(near, near, far, far);
      continue;
    }
    const za = bendOffset(a), zb = bendOffset(b);
    turfStrip(near, near, first.z - half + za, first.z - half + zb);
    turfStrip(last.z + half + za, last.z + half + zb, far, far);
    if (a < first.left + mouth || b > first.right - mouth) continue;
    for (let j = 1; j < belt.canals.length; j++) {
      const start = belt.canals[j - 1]!.z + half, end = belt.canals[j]!.z - half;
      turfStrip(start + za, start + zb, end + za, end + zb);
    }
  }
}

function elm(mesh: CitySolids, x: number, z: number, variant: number): void {
  mesh.box(x, land, z, .17, 1.5, .17, "#655343");
  mesh.crown(x, 1.52, z, .89, 1.64, ["#5b804f", "#698958", "#648255"][variant % 3]!);
}

export function canalFrame(mesh: CitySolids, [left, right, near, far]: Bounds, dutch: boolean): void {
  for (const z of [near + .38, far - .38]) {
    const width = 2.7;
    for (let x = left + width / 2, i = 0; x + width / 2 < right; x += width, i++) {
      const height = 2.7 + (i % 3) * .35, front = z + (z < 0 ? .15 : -.15);
      const wall = dutch ? ["#805345", "#745149", "#67554e"][i % 3]! : "#a8a99d";
      mesh.box(x, land, z, width - .03, height, .27, wall);
      if (dutch) mesh.face([[x - width / 2, height + land, front], [x + width / 2, height + land, front],
        [x, height + 1.15, front]], wall);
      for (const y of [1, 2]) for (const dx of [-.64, 0, .64]) mesh.box(x + dx, y, front, .32, .49, .035, "#637c80");
    }
  }
  for (const x of [left + .75, right - .75]) {
    for (let z = near + 2, i = 0; z < far - 1; z += 3.8, i++) elm(mesh, x, z, i);
  }
}

// These shallow, unoccupied facades carry the street wall around the bend.
// Only the occupied lots own interiors and picking spans.
export function continuationFronts(mesh: CitySolids, belt: CanalBelt, dutch: boolean): void {
  for (const canal of belt.canals) {
    const east = canal.crossings.at(-1)!;
    const sections = [[canal.left + crossCanalHalf, bendX, canalBend],
      [east + crossStreetHalf, canal.right - crossCanalHalf, 0]] as const;
    for (const [left, right, yaw] of sections) {
      const count = Math.max(1, Math.round((right - left) / 2.7));
      const pitch = (right - left) / count, width = pitch / Math.cos(yaw);
      for (let i = 0; i < count; i++) for (const side of [-1, 1]) {
        const x = left + (i + .5) * pitch;
        const z = canal.z + bendOffset(x) + side * (canalWidth / 2 + quayWidth + .4);
        const box = (dx: number, out: number, y: number, w: number, h: number, depth: number, color: string) =>
          mesh.box(x + Math.cos(yaw) * dx + Math.sin(yaw) * side * out, y,
            z + Math.sin(yaw) * dx - Math.cos(yaw) * side * out, w, h, depth, color, yaw);
        const height = 3.2 + ((i + (side + 1) / 2) % 3) * .32;
        const wall = dutch ? ["#985541", "#6f4137", "#625448"][i % 3]! : "#b3aca1";
        box(0, 0, land, width, height, .65, wall);
        box(0, .03, land + height, width, .09, .73, "#d4cbbb");
        if (dutch) for (let tier = 0; tier < 3; tier++)
          box(0, .18, land + height + .09 + tier * .18, width * (.72 - tier * .23), .18, .27, wall);
        for (const y of [.65, 1.7, 2.7]) for (const dx of [-.26, 0, .26]) {
          box(dx * width, .33, y, .43, .69, .04, "#dcd5c7");
          box(dx * width, .36, y + .06, .33, .54, .02, "#61777a");
        }
        const garden = z + side * 4.1;
        elm(mesh, x, garden, i);
        box(0, -6.2, land, width - .14, .42, .37, "#527347");
      }
    }
  }
}

export function plantagePark(mesh: CitySolids, park: NonNullable<CanalBelt["park"]>): void {
  const { left, right, z } = park, x = (left + right) / 2;
  mesh.tag("plantage-park");
  for (const side of [-1, 1]) {
    const mid = z + side * 14;
    mesh.ground(x, mid, right - left - 3.5, 12, .28, "#79975e");
    for (let tx = left + 4, i = 0; tx < right - 2; tx += 2.9, i++) elm(mesh, tx, mid + side * 4.4, i);
  }
  mesh.oval(x + 2, .301, z + 16, 2.1, 1.3, "#739f9a", 24);
  mesh.box(x, .29, z - 15, 2.25, .18, 1.85, "#998a74");
  for (const dx of [-.94, .94]) for (const dz of [-.72, .72])
    mesh.box(x + dx, .46, z - 15 + dz, .12, 1.55, .12, "#eee3c5");
  mesh.box(x, 2, z - 15, 2.6, .24, 2.1, "#485e51");
  mesh.tag(null);
}
