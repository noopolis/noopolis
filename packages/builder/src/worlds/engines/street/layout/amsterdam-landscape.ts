import { bendOffset, bendX, canalWidth } from "../../../shared/layout/amsterdam-layout.ts";
import type { CanalBelt } from "../../../shared/layout/city-layout-types.ts";
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import { crossCanalHalf, waterLevel, waterPolygons } from "./amsterdam-water.ts";

const land = .275;
type Bounds = [number, number, number, number];

export function canalTerrain(mesh: CitySolids, belt: CanalBelt, bounds: Bounds, water: string, dutch: boolean): void {
  const [left, right, near, far] = bounds;
  const first = belt.canals[0]!, last = belt.canals.at(-1)!;
  const half = canalWidth / 2, mouth = crossCanalHalf;
  mesh.box((left + right) / 2, -1.42, (near + far) / 2, right - left, 1.28, far - near, dutch ? "#775d50" : "#626857");
  for (const polygon of waterPolygons(belt)) mesh.face(polygon.map(([x, z]) => [x, waterLevel, z]), water);

  // Split dry land at each mouth and at the kink. No ground face covers a waterway.
  const cuts = [left, first.left - mouth, first.left + mouth, bendX, first.right - mouth, first.right + mouth, right];
  for (let i = 1; i < cuts.length; i++) {
    const a = cuts[i - 1]!, b = cuts[i]!;
    const landStrip = (nearA: number, nearB: number, farA: number, farB: number) => {
      mesh.face([[a, land, nearA], [b, land, nearB], [b, land, farB], [a, land, farA]], dutch ? "#a18674" : "#82976b");
      if (!dutch) return;
      // Scattered pairs of worn headers reveal the brick bond at street zoom.
      // Clip each pair to the dry trapezoid, including the angled west bank.
      for (let u = a + .6, col = 0; u < b - .6; u += 1.67, col++) {
        const t = (u-a)/(b-a);
        const start = nearA + t*(nearB-nearA) + .35;
        const end = farA + t*(farB-farA) - .35;
        for (let v = start + col%3*.45, course = 0; v < end; v += 1.43, course++) {
          const stagger = course%2*.34;
          mesh.ground(u+stagger,v,.32,.13,land+.001,"#a98c77");
          mesh.ground(u+stagger-.09,v+.145,.15,.13,land+.001,"#977b69");
        }
      }
    };
    if (b <= first.left - mouth || a >= first.right + mouth) {
      landStrip(near, near, far, far);
      continue;
    }
    const za = bendOffset(a), zb = bendOffset(b);
    landStrip(near, near, first.z - half + za, first.z - half + zb);
    landStrip(last.z + half + za, last.z + half + zb, far, far);
    if (a < first.left + mouth || b > first.right - mouth) continue;
    for (let j = 1; j < belt.canals.length; j++) {
      const start = belt.canals[j - 1]!.z + half, end = belt.canals[j]!.z - half;
      landStrip(start + za, start + zb, end + za, end + zb);
    }
  }
}

function elm(mesh: CitySolids, x: number, z: number, variant: number): void {
  mesh.box(x, land, z, .17, 1.5, .17, "#655343");
  mesh.crown(x, 1.52, z, .89, 1.64, ["#5b804f", "#698958", "#648255"][variant % 3]!);
}

export function plantagePark(mesh: CitySolids, park: NonNullable<CanalBelt["park"]>, dutch: boolean): void {
  const { left, right, z } = park, x = (left + right) / 2;
  mesh.tag("plantage-park");
  for (const side of [-1, 1]) {
    const mid = z + side * 14;
    if (dutch) mesh.ground(x, mid, right - left - 3.1, 12.5, .279, "#a17b65");
    mesh.ground(x, mid, right - left - 3.5, 12, .28, "#79975e");
    for (let tx = left + 4, i = 0; tx < right - 2; tx += 2.9, i++) elm(mesh, tx, mid + side * 4.4, i);
  }
  if (dutch) mesh.oval(x + 2, .296, z + 16, 2.32, 1.49, "#afa898", 24);
  if (dutch) for (const side of [-1,1]) for (const dx of [-3,3]) {
    const bz = z + side * 14.15;
    for (const leg of [-.45,.45]) mesh.box(x+dx+leg,.28,bz,.08,.28,.35,"#343937");
    mesh.box(x+dx,.56,bz,1.2,.08,.35,"#765841");
    mesh.box(x+dx,.64,bz+side*.16,1.2,.26,.055,"#765841");
  }
  mesh.oval(x + 2, .301, z + 16, 2.1, 1.3, "#739f9a", 24);
  mesh.box(x, .29, z - 15, 2.25, .18, 1.85, "#998a74");
  for (const dx of [-.94, .94]) for (const dz of [-.72, .72])
    mesh.box(x + dx, .46, z - 15 + dz, .12, 1.55, .12, "#eee3c5");
  mesh.box(x, 2, z - 15, 2.6, .24, 2.1, "#485e51");
  mesh.tag(null);
}
