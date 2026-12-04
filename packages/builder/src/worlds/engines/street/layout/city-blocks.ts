import {
  amsterdamCanalBridge, amsterdamCanalQuay, amsterdamCivicPlot, amsterdamCompactCivicPlot,
  amsterdamResidentialPlot, amsterdamRowBase, amsterdamSteegje, amsterdamTreePit,
} from "./amsterdam-streetscape.ts";
import { drawCityPark } from "./city-parks.ts";
import type { StreetDressing } from "./street-dressing.ts";
import { citySolids } from "../../../shared/layout/city-solids.ts";
import type { CitySolids, Material } from "../../../shared/layout/city-solids.ts";
import { framedDoor, framedWindow } from "./facade-openings.ts";
import { neighborhoodPaths } from "./street-path-city.ts";
import { installTransitHub } from "./street-transit-hub.ts";
import { transitHubMesh } from "./street-transit-hub-mesh.ts";
import { transitSize } from "./street-transit-fleet.ts";
import { drawn } from "./street-scene.ts";
import type { NeighborhoodLayout, StreetBuilding } from "./street-scene.ts";
import { paintStreetPaths } from "./street-paths-paint.ts";
import { pavingBox, pavingGround } from "./street-paving.ts";
import { civicStyles } from "@noopolis/model";
import { VENUE_EXTERIOR_STYLES } from "../../../shared/layout/city-venues.ts";
import { workplaceDetails } from "./workplace-details.ts";
import { civicBuilding, placeModel } from "./civic-models.ts";
import { romanCanalBridge, romanHouse, romanParkPavilion, romanWorkplace } from "./roman-street-masonry.ts";
import {
  AMSTERDAM_CURB, AMSTERDAM_ROAD, AMSTERDAM_WATER, AMSTERDAM_WATER_DEEP, AMSTERDAM_WATER_LIGHT,
  amsterdamArchedBridge, amsterdamBikeLanes, amsterdamCanalBoats, amsterdamElmColor, amsterdamHouse,
  amsterdamQuayBikeStrips, amsterdamWorkplace, isAmsterdamArt,
} from "./skin-amsterdam.ts";
import {
  BERLIN_LINDEN_FOLIAGE, BERLIN_ROAD, BERLIN_SIDE_LANE, BERLIN_SPREE_WATER,
  berlinBlockSurface, berlinCanalBridge, berlinCanalQuay, berlinCivicPlot, berlinHouse,
  berlinParkPavilion, berlinResidentialPlot, berlinTreePit, berlinWorkplace,
} from "./skin-berlin.ts";
import {
  TOKYO_FOLIAGE, TOKYO_MARK, TOKYO_ROAD, tokyoBlockBase, tokyoCanalBridge, tokyoCanalQuay,
  tokyoCivicPlot, tokyoHouse, tokyoResidentialPlot, tokyoTreePit, tokyoWorkplace,
} from "./skin-tokyo.ts";
import { neighborhoodBlockTrees } from "./street-trees.ts";
import type { StreetTree } from "./street-trees.ts";

const roofs = ["#b76b50", "#557e82", "#db9265", "#a25d55", "#71868a", "#c58a5c", "#7b8f79"];
const romanRoofs = ["#b85c3e", "#c86d49", "#a84f36", "#c06342", "#b3573b"];
const plaster = ["#f1d9aa", "#edd1ac", "#d2d9bb", "#f3d7bf", "#e7ca9f"];
const romanPlaster = ["#ecd8b6", "#e7cfa8", "#e2c69c", "#f0dfc0", "#e5caa0"];
const foliage = ["#83a96d", "#9db571", "#63947d", "#aec67e", "#75a889"];
const isRomanArt = (dressing?: StreetDressing, fallback = false): boolean =>
  dressing?.architecture ? dressing.architecture === "roman" : fallback;
const isBerlinArt = (dressing?: StreetDressing): boolean => dressing?.architecture === "berlin";
const isTokyoArt = (dressing?: StreetDressing): boolean => dressing?.architecture === "tokyo";
function seed(id: string): number {
  let n = 2166136261;
  for (const ch of id) n = Math.imul(n ^ ch.charCodeAt(0), 16777619);
  return n >>> 0;
}

function tree(m: CitySolids, { x, z, base, size, variant: k }: StreetTree, roman = false, tokyo = false, berlin = false, amsterdam = false): void {
  const col = amsterdam
    ? amsterdamElmColor(k)
    : tokyo
      ? (TOKYO_FOLIAGE[k % TOKYO_FOLIAGE.length] ?? "")
      : berlin
        ? (BERLIN_LINDEN_FOLIAGE[k % BERLIN_LINDEN_FOLIAGE.length] ?? "")
        : (foliage[k % foliage.length] ?? "");
  if (tokyo && base >= 0.25) tokyoTreePit(m, x, base, z, size);
  else if (berlin && base >= 0.25) berlinTreePit(m, x, base, z, size);
  else if (!roman && base >= 0.25) amsterdamTreePit(m, x, base, z, size);
  else m.oval(x + 0.32 * size, base + 0.015, z + 0.2 * size, 0.92 * size, 0.59 * size, "#97a581");
  m.box(x, base, z, 0.22 * size, 1.05 * size, 0.21 * size, amsterdam ? "#62503e" : berlin ? "#6b5844" : "#8f7759");
  m.crown(x, base + 0.66 * size, z, (berlin ? 1.12 : 0.97) * size, (berlin ? 1.88 : 1.78) * size, col);
}
function bench(m: CitySolids, x: number, z: number): void {
  for (const side of [-0.52, 0.52]) {
    m.box(x + side, 0.29, z, 0.055, 0.26, 0.26, "#556460");
    m.box(x + side, 0.55, z - 0.12, 0.04, 0.26, 0.04, "#556460");
  }
  m.box(x, 0.55, z, 1.44, 0.045, 0.28, "#bf9264");
  m.box(x, 0.69, z - 0.12, 1.44, 0.11, 0.04, "#cca371");
}
function boat(m: CitySolids, x: number, z: number, col: Material): void {
  m.box(x, -0.25, z, 1.05, 0.33, 3.7, "#554f49");
  m.box(x, 0.04, z, 1.04, 0.14, 3.45, "#d1ac78");
  m.box(x, 0.18, z - 0.16, 0.92, 0.55, 2.46, col);
  m.box(x, 0.72, z - 0.16, 1.01, 0.1, 2.56, "#e1d5ae");
  for (const side of [-1, 1])
    for (const offset of [-0.83, -0.18, 0.46])
      m.box(x + 0.47 * side, 0.38, z + offset, 0.024, 0.18, 0.38, "#a7d2cb");
}
export function house(m: CitySolids, p: StreetBuilding, dressing?: StreetDressing): void {
  if (isAmsterdamArt(dressing)) {
    amsterdamHouse(m, p, dressing);
    return;
  }
  if (isTokyoArt(dressing)) {
    tokyoHouse(m, p, dressing);
    return;
  }
  if (isRomanArt(dressing)) {
    romanHouse(m, p, dressing);
    return;
  }
  if (isBerlinArt(dressing)) {
    berlinHouse(m, p, dressing);
    return;
  }
  const k = seed(p.id),
    x = p.x,
    z = p.z,
    front = -p.side;
  const n = p.plan.bedrooms ?? 0,
    townhouse = k % 6 < 2,
    gabled = k % 4 === 2,
    rowHouse = p.lotWidth !== undefined,
    attL = !!p.attachedLeft,
    attR = !!p.attachedRight,
    eps = 0.002;
  const w = p.lotWidth ?? (townhouse ? 2.65 : 2.75 + Math.min(n, 5) * 0.18),
    d = rowHouse ? 3.46 : (townhouse ? 3.89 : 2.94 + (k % 3) * 0.22);
  const h = 1.59 + Math.min(2, Math.floor(n / 3)) * 0.64 + (townhouse ? 1.06 : 0);
  const roman = isRomanArt(dressing);
  const col = (roman ? romanPlaster : plaster)[k % plaster.length] ?? "",
    roof = (roman ? romanRoofs : roofs)[(k >>> 5) % (roman ? romanRoofs : roofs).length] ?? "",
    y = 0.33;
  const leftX = x - w / 2 + (attL ? eps : 0),
    rightX = x + w / 2 - (attR ? eps : 0),
    bodyW = rightX - leftX,
    bodyX = (leftX + rightX) / 2;
  const trimL = attL ? leftX : x - w / 2 - 0.065,
    trimR = attR ? rightX : x + w / 2 + 0.065;
  const corniceL = attL ? leftX : x - w / 2 - 0.09,
    corniceR = attR ? rightX : x + w / 2 + 0.09;
  p.shell = { width: w, depth: d, base: y + 0.18, height: h, first: m.vertexCount, end: 0 };
  const faceZ = z + front * (d / 2 + 0.018);
  m.tag(p.id);
  if (!rowHouse) {
    m.face(
      [
        [x - w / 2, y + 0.005, z - d / 2],
        [x + w / 2, y + 0.005, z - d / 2],
        [x + w / 2 + 1.04, y + 0.005, z - d / 2 + 0.74],
        [x + w / 2 + 1.04, y + 0.005, z + d / 2 + 0.74],
        [x - w / 2 + 0.65, y + 0.005, z + d / 2 + 0.74],
      ],
      "#8e8b81",
    );
  }
  m.ground(x, z + front * (rowHouse ? 1.94 : 2.07), 0.86, rowHouse ? 0.92 : 1.42, y + 0.022, "#c6b9a2");
  m.ground(x, z + front * (rowHouse ? 1.94 : 2.07), 0.68, rowHouse ? 0.84 : 1.32, y + 0.026, "#b88e76");
  m.box((trimL + trimR) / 2, y, z, trimR - trimL, 0.18, d + 0.13, "#bdac90");
  const halfWallT = 0.06;
  if (attL) m.box(leftX + halfWallT / 2, y + 0.18, z, halfWallT, h, d, col);
  if (attR) m.box(rightX - halfWallT / 2, y + 0.18, z, halfWallT, h, d, col);
  const coreL = leftX + (attL ? halfWallT : 0),
    coreR = rightX - (attR ? halfWallT : 0);
  m.box((coreL + coreR) / 2, y + 0.18, z, coreR - coreL, h, d, col);
  m.box((corniceL + corniceR) / 2, y + h + 0.15, z, corniceR - corniceL, 0.12, d + 0.18, "#916f56");
  const eave = y + h + 0.27,
    rise = 1.03 + (k % 4) * 0.1;
  if (gabled || rowHouse) {
    const left = attL ? leftX : x - w / 2 - 0.17,
      right = attR ? rightX : x + w / 2 + 0.17,
      far = z - d / 2 - 0.2,
      near = z + d / 2 + 0.2;
    m.face(
      [
        [left, eave, far],
        [bodyX, eave + rise, far],
        [bodyX, eave + rise, near],
        [left, eave, near],
      ],
      roof,
      0.86,
    );
    m.face(
      [
        [right, eave, far],
        [bodyX, eave + rise, far],
        [bodyX, eave + rise, near],
        [right, eave, near],
      ],
      roof,
    );
    for (const zz of [near, far])
      m.face(
        [
          [left, eave, zz],
          [bodyX, eave + rise, zz],
          [right, eave, zz],
        ],
        col,
        0.86,
      );
    m.box(bodyX, eave + rise - 0.025, z, 0.12, 0.08, d + 0.44, roof);
    framedWindow(m, {
      axis: "z", wallPos: z + front * (d / 2 + 0.2), out: front > 0 ? 1 : -1, along: bodyX,
      y: eave + 0.22, width: 0.44, height: 0.34, frame: "#f1dfb4", sill: "#dbc89d", glass: "#68898a",
    });
  } else {
    m.roof(x, eave, z, bodyW + 0.37, rise, d + 0.43, roof, col, k % 3 === 0 ? 0.43 : 0);
    m.box(x, eave + rise - 0.025, z, w * 0.79, 0.07, 0.12, roof);
    if (townhouse) m.box(x - w * 0.24, y + h + 0.52, z + front * d * 0.33, 0.77, 0.35, 0.55, col);
  }
  const out: 1 | -1 = front > 0 ? 1 : -1;
  const wallZ = z + front * (d / 2);
  const doorX = x + w * 0.2;
  p.entrance = [doorX, y + 0.18, faceZ];
  framedDoor(m, {
    axis: "z", wallPos: wallZ, out, along: doorX, y: y + 0.18, width: 0.6, height: 1.02, style: "residential",
    leaf: roman ? "#7a5338" : "#567068", frame: "#f1dfb4", threshold: "#cbbba0", glass: "#6b8d90", lit: k % 2 === 0,
  });
  m.box(doorX, y + 1.23, faceZ + front * 0.12, 0.83, 0.1, 0.39, roof);
  for (const wx of [-w * 0.28, -w * 0.02])
    framedWindow(m, {
      axis: "z", wallPos: wallZ, out, along: x + wx, y: y + 0.64, width: 0.48, height: 0.64,
      frame: "#f3dfb2", sill: "#d9c69b", glass: "#66868a", lit: k % 4 !== 0 || wx < -w * 0.1, mullion: "#e2d0a6",
    });
  if (h > 2.5)
    for (const dx of [-0.55, 0.54])
      framedWindow(m, {
        axis: "z", wallPos: wallZ, out, along: x + dx, y: y + h - 0.62, width: 0.48, height: 0.6,
        frame: "#f3dfba", sill: "#d9c69b", glass: "#647f83", lit: dx > 0, mullion: "#e2d0a6",
      });
  for (const side of [-1, 1] as const) {
    if ((side === -1 && attL) || (side === 1 && attR)) continue;
    for (const wz of [-0.68, 0.63])
      framedWindow(m, {
        axis: "x", wallPos: x + side * (w / 2), out: side, along: z + wz, y: y + 0.64, width: 0.54, height: 0.62,
        frame: "#f1dfb4", sill: "#d9c69b", glass: "#749396", lit: wz * side > 0, mullion: "#e2d0a6",
      });
  }
  if (k % 3 !== 1) {
    m.box(x - w * 0.23, y + h + 0.8, z - 0.26, 0.43, 0.89, 0.46, "#b77f65");
    m.box(x - w * 0.23, y + h + 1.66, z - 0.26, 0.53, 0.12, 0.55, "#dbc3a0");
  } else {
    m.roof(x + w * 0.22, y + h + 0.63, z + front * 0.64, 0.92, 0.38, 0.9, roof, col);
    m.box(x + w * 0.22, y + h + 0.27, z + front * 0.7, 0.78, 0.43, 0.63, col);
  }
  if (!rowHouse && k % 3 === 0) {
    m.box(x - 0.12, y + 0.03, z - front * 2.15, w + 0.43, 0.36, 0.23, "#496d4d");
    m.box(x + w * 0.56, y + 0.03, z - front * 1.04, 0.18, 0.32, 1.98, "#587c59");
  }
  dressing?.roofName(m, p);
  p.shell.end = m.vertexCount;
  p.anchor = [x, y + h + 1.05, z];
}
function workplace(m: CitySolids, p: StreetBuilding, dressing?: StreetDressing): void {
  const k = seed(p.id),
    school = p.kind === "school",
    x = p.x,
    z = p.z,
    front = -p.side;
  const civic = civicStyles[p.use] ?? (p.use in VENUE_EXTERIOR_STYLES ? VENUE_EXTERIOR_STYLES[p.use as keyof typeof VENUE_EXTERIOR_STYLES] : undefined);
  const w = civic?.width ?? (school ? 6.15 : p.use === "depot" ? 6.3 : 5.3),
    d = school ? 3.59 : 3.92,
    y = 0.31;
  const floors = p.plan.floors.length,
    story = 1.43,
    h = 1.78 + (floors - 1) * story;
  p.shell = { width: w, depth: d, base: y + 0.21, height: h, first: m.vertexCount, end: 0 };
  const model = placeModel(dressing, p.use);
  if (model) {
    // The plain workplace's door, so a drawn civic building keeps the entrance the session walks to.
    p.entrance = [x, y + 0.22, z + front * (d / 2 + 0.063)];
    civicBuilding(m, p, model, { x, z, front, width: Math.max(w, 6.6), depth: 4.6, y, floors, seed: k }, dressing);
    return;
  }
  if (isAmsterdamArt(dressing)) {
    amsterdamWorkplace(m, p, dressing);
    return;
  }
  if (isTokyoArt(dressing)) {
    tokyoWorkplace(m, p, dressing);
    return;
  }
  if (isRomanArt(dressing)) {
    romanWorkplace(m, p, dressing);
    return;
  }
  if (isBerlinArt(dressing)) {
    berlinWorkplace(m, p, dressing);
    return;
  }
  const roman = isRomanArt(dressing);
  const trim = roman ? "#b85c3e" : (civic?.trim ?? (school ? "#dfb761" : "#c97d61")),
    wall = roman ? (romanPlaster[k % romanPlaster.length] ?? "#e7cfa8") : (civic?.wall ?? (school ? "#ebcea1" : k % 2 ? "#c99379" : "#b88069"));
  m.tag(p.id);
  m.ground(x + 0.58, z + 0.65, w + 1.46, d + 1.2, y + 0.009, "#918e84");
  m.ground(x + 0.21, z + 0.32, w + 1.02, d + 0.9, y + 0.018, "#a29d91");
  m.box(x, y, z, w + 0.29, 0.21, d + 0.28, "#c4bba8");
  m.box(x, y + 0.21, z, w, h, d, wall);
  for (let f = 0; f < floors; f++) {
    const wy = y + 0.68 + f * story;
    for (const side of [-1, 1] as const) {
      for (let col = 0; col < 6; col++) {
        if (f === 0 && side === front && (col === 2 || col === 3)) continue;
        framedWindow(m, {
          axis: "z", wallPos: z + side * (d / 2), out: side, along: x + ((col - 2.5) * w) / 6.65, y: wy,
          width: 0.58, height: 0.66, frame: "#eee0bd", sill: "#d4c39e",
          glass: school ? "#648d8a" : "#617e83", lit: (col + f + k) % 4 === 0, mullion: "#dfd0ac",
        });
      }
      for (let col = 0; col < 3; col++)
        framedWindow(m, {
          axis: "x", wallPos: x + side * (w / 2), out: side, along: z + (col - 1) * 1.04, y: wy,
          width: 0.64, height: 0.6, frame: "#eee0bd", sill: "#d4c39e",
          glass: "#6e8c90", lit: (col + f + k) % 4 === 1, mullion: "#dfd0ac",
        });
    }
    const band = y + h + 0.14 - f * story;
    for (const side of [-1, 1]) {
      m.box(x, band, z + (side * d) / 2, w + 0.11, 0.1, 0.12, "#e1cbb0");
      m.box(x + (side * w) / 2, band, z, 0.11, 0.1, d, "#e1cbb0");
    }
  }
  const roofY = y + h + 0.23;
  if (school) {
    const yard = z - front * 2.93;
    m.ground(x, yard, 4.35, 1.43, 0.334, "#82a597");
    m.ground(x, yard, 3.82, 1.14, 0.345, "#d6d4ad");
    m.ground(x, yard, 3.71, 1.04, 0.352, "#82a597");
    m.ground(x, yard, 0.055, 1.09, 0.361, "#dfd9b7");
    m.roof(x, roofY, z, w + 0.3, 0.92, d + 0.3, roman ? "#b85c3e" : "#628c8c", "#debd8d", 0.79);
    m.box(x - w * 0.28, roofY + 0.4, z, 1.12, 0.95, 1.04, "#ebd6a3");
    m.roof(x - w * 0.28, roofY + 1.34, z, 1.37, 0.63, 1.28, roman ? "#c86d49" : "#698e8c", "#dbb984", 0.56);
    m.box(x - w * 0.28, roofY + 0.71, z + front * 0.54, 0.42, 0.39, 0.08, "#fff1b7");
    m.box(x + w * 0.55, 0.32, z - front * 1.32, 0.08, 2.67, 0.08, "#777f79");
    m.box(x + w * 0.55 + 0.31, 2.62, z - front * 1.32, 0.64, 0.34, 0.06, "#dfa85c");
  } else if (roman) {
    m.roof(x, roofY, z, w + 0.34, 0.82, d + 0.34, "#b85c3e", "#e7cfa8", 0.55);
  } else {
    m.box(x, roofY, z, w + 0.27, 0.17, d + 0.27, "#d8c8ae");
    m.ground(x, z, w - 0.28, d - 0.25, roofY + 0.18, civic?.roof || "#818a83");
  }
  if (!school && !civic && !roman) {
    m.box(x - w * 0.19, roofY + 0.18, z - 0.53, 1.71, 0.63, 1.26, "#a9b0a1");
    m.box(x - w * 0.19, roofY + 0.77, z - 0.53, 1.83, 0.12, 1.37, "#d0d0b5");
    m.box(x + w * 0.24, roofY + 0.18, z + 0.39, 0.78, 0.32, 0.81, "#b8bba7");
    for (let i = 0; i < 3; i++) m.box(x + w * 0.24, roofY + 0.5, z + 0.13 + i * 0.2, 0.59, 0.03, 0.06, "#748683");
  }
  p.entrance = [x, y + 0.22, z + front * (d / 2 + 0.063)];
  framedDoor(m, {
    axis: "z", wallPos: z + front * (d / 2), out: front > 0 ? 1 : -1, along: x, y: y + 0.21,
    width: 1.18, height: 1.05, style: "commercial", leaf: "#4d6766", frame: "#eee0bd",
    threshold: "#d9c9a7", glass: school ? "#729b97" : "#6b8d92", lit: true,
  });
  m.box(x, y + 1.28, z + front * (d / 2 + 0.23), 1.65, 0.13, 0.66, trim);
  m.box(x, 0.32, z + front * (d / 2 + 0.51), 1.78, 0.13, 0.79, "#d9c9a7");
  if (!school) workplaceDetails(m, p, w, d, roofY);
  dressing?.roofName(m, p);
  p.shell.end = m.vertexCount;
  p.anchor = [x, roofY + (school ? 1.35 : 0.8), z];
}
function park(m: CitySolids, x: number, z: number, w: number, d: number, roman = false, berlin = false): void {
  m.box(x, 0.07, z, w, 0.22, d, roman ? "#d8c7a6" : "#719763");
  m.ground(x, z, w - 0.55, 0.93, 0.315, "#ddcfaf");
  m.ground(x, z, 1.1, d - 0.55, 0.32, "#ddcfaf");
  for (const side of [-1, 1]) bench(m, x + side * 2.3, z + 0.79);
  m.oval(x, 0.333, z, 2.05, 1.47, "#e7d8b7");
  m.oval(x, 0.344, z, 1.61, 1.11, "#70afa8");
  const gx = x + w * 0.25,
    gz = z + d * 0.2;
  if (roman) {
    romanParkPavilion(m, gx, gz);
  } else if (berlin) {
    berlinParkPavilion(m, gx, gz);
  } else {
    m.box(gx, 0.32, gz, 3.32, 0.19, 2.76, "#d3b78c");
    for (const a of [-1, 1])
      for (const b of [-1, 1]) m.box(gx + a * 1.29, 0.5, gz + b * 1.04, 0.12, 1.59, 0.12, "#ae9065");
    m.roof(gx, 2.06, gz, 3.65, 0.94, 3.16, "#78918a", "#bda37b", 1.24);
  }
}
function flankPark(m: CitySolids, x: number, z: number, w: number, d: number, roman = false): void {
  pavingBox(m, x, 0.04, z, w, 0.22, d, roman ? "#e5d5b5" : "#d6cdbc");
  m.ground(x, z, w - 0.55, d - 0.56, 0.274, roman ? "#d8c7a6" : "#719763");
  m.ground(x, z, w - 0.55, 0.93, 0.285, "#ddcfaf");
  m.ground(x, z, 1.0, d - 0.56, 0.287, "#ddcfaf");
  const rx = Math.min(1.85, w * 0.16), rz = Math.min(1.4, d * 0.09);
  m.oval(x, 0.3, z, rx, rz, "#e7d8b7");
  m.oval(x, 0.31, z, rx * 0.78, rz * 0.75, "#70afa8");
  for (const side of [-1, 1]) bench(m, x + side * Math.min(2.4, w * 0.24), z + 0.85);
}
export function streetMesh(city: NeighborhoodLayout, dressing?: StreetDressing): CitySolids {
  installTransitHub(city, false, city.architecture === "roman");
  const m = citySolids(),
    amsterdamLayout = city.layout === "amsterdam",
    roman = isRomanArt(dressing, city.architecture === "roman"),
    amsterdam = isAmsterdamArt(dressing, city.architecture === "amsterdam"),
    berlin = isBerlinArt(dressing),
    tokyo = isTokyoArt(dressing),
    artDressing = amsterdam && !dressing?.architecture ? { roofName() {}, parkName() {}, boardName() {}, ...dressing, architecture: "amsterdam" } : dressing,
    [l, r, b, t] = city.bounds,
    cx = (l + r) / 2,
    cz = (b + t) / 2;
  const road = roman ? "#b8a382" : amsterdam ? AMSTERDAM_ROAD : tokyo ? TOKYO_ROAD : berlin ? BERLIN_ROAD : "#818a88",
    half = city.channelWidth / 2,
    ch = city.channelX;
  m.box(cx, -1.42, cz, r - l, 1.23, t - b, "#b4a58a");
  pavingBox(m, cx, -0.25, cz, r - l + 0.08, 0.27, t - b + 0.08, road);
  // The recessed canal has its own bed, quays and crossings.
  const crossZ = [b + 1.65, ...city.zs.map((z) => z + city.depth / 2 + city.gap / 2)];
  const dockZs = city.zs.map((z, row) => z + (row % 2 ? 1 : -1) * city.depth * 0.12);
  m.ground(ch, cz, 2 * half, t - b, 0.044, city.canal ? (amsterdam ? AMSTERDAM_WATER : berlin ? BERLIN_SPREE_WATER : "#6ba9a8") : "#789b6b");
  if (city.canal && !roman) {
    if (berlin) berlinCanalQuay(m, ch, half, b, t, crossZ, dockZs);
    else if (tokyo) tokyoCanalQuay(m, ch, half, b, t, crossZ, dockZs);
    else amsterdamCanalQuay(m, ch, half, b, t, crossZ, dockZs);
    if (amsterdam) amsterdamQuayBikeStrips(m, ch, half, b, t);
  } else {
    for (const side of [-1, 1]) {
      m.box(ch + side * (half + 0.08), 0.05, cz, 0.95, 0.25, t - b, "#ded0b0");
      m.box(ch + side * (half - 0.45), 0.065, cz, 0.17, 0.24, t - b, "#c5b995");
    }
  }
  if (city.canal) {
    for (let i = 0; i < Math.floor((t - b) * 1.4); i++) {
      const z = b + 1 + ((i * 0.71) % (t - b - 2)),
        x = ch - 2.83 + (((i * 137) % 110) / 110) * 5.66;
      const ripple = amsterdam
        ? (i % 3 === 0 ? AMSTERDAM_WATER_LIGHT : AMSTERDAM_WATER_DEEP)
        : (i % 3 === 0 ? "#a4cfbf" : "#82bab1");
      m.ground(x, z, 0.15 + (i % 4) * 0.18, 0.045, 0.065, ripple);
    }
    if (amsterdam) {
      amsterdamCanalBoats(m, ch, half, b, t, crossZ, dockZs);
    } else {
      for (let row = 0; row < city.zs.length; row++)
        boat(m, ch + (row % 2 ? 1.9 : -1.9), (city.zs[row] ?? 0) + 2, row % 2 ? "#9d684f" : "#447e83");
    }
  } else {
    m.ground(ch, cz, 1.2, t - b, 0.065, "#dcccb0");
  }
  for (const z of crossZ) {
    if (roman) romanCanalBridge(m, ch, z, city.channelWidth, road);
    else if (amsterdam) amsterdamArchedBridge(m, ch, z, b, city.channelWidth, road);
    else if (berlin) berlinCanalBridge(m, ch, z, b, city.channelWidth, road);
    else if (tokyo) tokyoCanalBridge(m, ch, z, b, city.channelWidth, road);
    else amsterdamCanalBridge(m, ch, z, b, city.channelWidth, road);
  }
  for (let row = 0; row < city.zs.length; row++)
    for (let col = 0; col < city.xs.length; col++) {
      const index = row * city.xs.length + col,
        block = city.blocks[index],
        x = city.xs[col] ?? 0,
        z = city.zs[row] ?? 0,
        w = city.width,
        d = city.depth;
      if (!block) {
        park(m, x, z, w, d, roman, berlin);
        continue;
      }
      m.tag(block.district.id);
      if (tokyo) {
        tokyoBlockBase(m, x, z, w, d, road);
      } else {
        pavingBox(m, x, 0.04, z, w, 0.22, d, roman ? "#e5d5b5" : amsterdam ? AMSTERDAM_CURB : berlin ? "#d8d2c5" : "#d6cdbc");
        if (roman) m.ground(x, z, w - 0.55, d - 0.56, 0.274, "#d8c7a6");
        else if (berlin) berlinBlockSurface(m, x, z, w, d);
        else pavingGround(m, x, z, w - 0.55, d - 0.56, 0.274, "#b68d76");
        pavingGround(m, x, z, w - 0.1, 2.52, 0.283, roman ? "#dfcfa9" : berlin ? "#d8d2c5" : "#d9ccb0");
        pavingGround(m, x, z, w + 0.12, 1.65, 0.29, berlin ? BERLIN_SIDE_LANE : road);
      }
      if (amsterdam) amsterdamBikeLanes(m, x, z, w, d);
      if (amsterdamLayout && block.alleys?.length) {
        for (const alleyX of block.alleys) amsterdamSteegje(m, alleyX, z, d);
      }
      for (const { side, plots, civicX } of block.frontages) {
        if (amsterdamLayout) {
          amsterdamCompactCivicPlot(m, civicX, z, side);
          bench(m, civicX - side * 2.78, z + side * 1.39);
          for (const [i, xx] of plots.entries()) {
            const hasHouse = block.homes.some((h) => Math.abs(h.x - xx) < 1.2 && h.side === side);
            amsterdamRowBase(m, xx, z, side, 2.72, hasHouse, i + index);
          }
          continue;
        }
        if (roman) m.ground(civicX, z + side * 4.7, 8.58, 6.47, 0.305, "#d5c29e");
        else if (berlin) berlinCivicPlot(m, civicX, z, side);
        else if (tokyo) tokyoCivicPlot(m, civicX, z, side);
        else amsterdamCivicPlot(m, civicX, z, side);
        bench(m, civicX + 2.78, z + side * 1.39);
        for (const [i, xx] of plots.entries()) {
          if (roman) {
            m.ground(xx, z + side * 4.65, 4.71, 6.54, 0.303, i % 3 === 0 ? "#dac9a8" : "#d2c09d");
          } else {
            const hasHouse = block.homes.some((h) => Math.abs(h.x - xx) < 1.5 && h.side === side);
            if (berlin) berlinResidentialPlot(m, xx, z, side, hasHouse, i + index);
            else if (tokyo) tokyoResidentialPlot(m, xx, z, side, hasHouse, i + index);
            else amsterdamResidentialPlot(m, xx, z, side, hasHouse, i + index);
          }
        }
      }
      if (amsterdamLayout) {
        for (let i = 0; i < 3; i++) m.ground(x - 7.5 + i * 7.5, z + d / 2 + city.gap / 2, 0.96, 0.075, 0.085, tokyo ? TOKYO_MARK : "#d7cfaf");
      } else {
        for (let i = 0; i < 4; i++) m.ground(x - 11 + i * 6.7, z + d / 2 + 2, 0.96, 0.075, 0.085, tokyo ? TOKYO_MARK : "#d7cfaf");
      }
      block.homes.forEach((p) => house(m, drawn(p), artDressing));
      m.tag(null);
      block.civic.forEach((p) => p.kind === "park" ? drawCityPark(m, drawn(p), roman, artDressing) : workplace(m, drawn(p), artDressing));
      m.tag(null);
    }
  for (const placed of neighborhoodBlockTrees(city)) {
    m.tag(placed.tag ?? null);
    tree(m, placed, roman, tokyo, berlin, amsterdam);
  }
  m.tag(null);
  if (city.hub) {
    for (const flank of city.hub.flanks) flankPark(m, flank.x, flank.z, flank.width, flank.depth, roman);
    transitHubMesh(m, city.hub, transitSize("bus", city.hub.scale), dressing?.architecture);
  }
  city.streetPaths = neighborhoodPaths(city, city.architecture === "roman");
  paintStreetPaths(m, city.streetPaths, city, false, roman, artDressing);
  return m;
}
