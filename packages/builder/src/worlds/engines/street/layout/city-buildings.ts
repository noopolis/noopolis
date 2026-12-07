import { civicStyles } from "@noopolis/model";
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import { parcelSeed as seed } from "../../../shared/layout/city-parcels.ts";
import { VENUE_EXTERIOR_STYLES } from "../../../shared/layout/city-venues.ts";
import { civicBuilding, placeModel } from "./civic-models.ts";
import { framedDoor, framedWindow } from "./facade-openings.ts";
import { parcelWalls } from "./parcel-walls.ts";
import { romanHouse, romanWorkplace } from "./roman-street-masonry.ts";
import { amsterdamLandmark } from "./amsterdam-landmarks.ts";
import { amsterdamHouse, amsterdamWorkplace, isAmsterdamArt } from "./skin-amsterdam.ts";
import { florenceHouse, florenceWorkplace, isFlorenceArt } from "./skin-florence.ts";
import { berlinHouse, berlinWorkplace } from "./skin-berlin.ts";
import { isParisArt, parisHouse, parisWorkplace } from "./skin-paris.ts";
import { tokyoHouse, tokyoWorkplace } from "./skin-tokyo.ts";
import { classicalColonnadeWorkplace, classicalCourtyardHouse } from "./classical-street-architecture.ts";
import type { StreetDressing } from "./street-dressing.ts";
import type { StreetBuilding } from "./street-scene.ts";
import { workplaceDetails } from "./workplace-details.ts";

const roofs = ["#b76b50", "#557e82", "#db9265", "#a25d55", "#71868a", "#c58a5c", "#7b8f79"];
const plaster = ["#f1d9aa", "#edd1ac", "#d2d9bb", "#f3d7bf", "#e7ca9f"];
const isRomanArt = (dressing?: StreetDressing): boolean =>
  dressing?.architecture === "roman";
const isBerlinArt = (dressing?: StreetDressing): boolean => dressing?.architecture === "berlin";
const isTokyoArt = (dressing?: StreetDressing): boolean => dressing?.architecture === "tokyo";

export function house(m: CitySolids, p: StreetBuilding, dressing?: StreetDressing): void {
  if (isAmsterdamArt(dressing)) {
    amsterdamHouse(m, p, dressing);
    return;
  }
  if (isFlorenceArt(dressing)) {
    florenceHouse(m, p, dressing);
    return;
  }
  if (isParisArt(dressing)) {
    parisHouse(m, p, dressing);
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
  if (dressing?.houseType === "classical-courtyard") {
    classicalCourtyardHouse(m, p, dressing);
    return;
  }
  const k = seed(p.id),
    x = p.x,
    z = p.z,
    front = -p.side;
  const townhouse = k % 6 < 2,
    gabled = k % 4 === 2;
  const { width: w, depth: d, base, height: h } = p.shell;
  const [doorX, doorY, faceZ] = p.entrance;
  const col = plaster[k % plaster.length] ?? "",
    roof = roofs[(k >>> 5) % roofs.length] ?? "",
    y = 0.33;
  const leftX = x - w / 2,
    rightX = x + w / 2,
    bodyW = rightX - leftX,
    bodyX = (leftX + rightX) / 2;
  const trimL = x - w / 2 - 0.065,
    trimR = x + w / 2 + 0.065;
  const corniceL = x - w / 2 - 0.09,
    corniceR = x + w / 2 + 0.09;
  p.shell.first = m.vertexCount;
  m.tag(p.id);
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
  m.ground(x, z + front * 2.07, 0.86, 1.42, y + 0.022, "#c6b9a2");
  m.ground(x, z + front * 2.07, 0.68, 1.32, y + 0.026, "#b88e76");
  m.box((trimL + trimR) / 2, y, z, trimR - trimL, 0.18, d + 0.13, "#bdac90");
  parcelWalls(m, p, base, h, col);
  m.box((corniceL + corniceR) / 2, y + h + 0.15, z, corniceR - corniceL, 0.12, d + 0.18, "#916f56");
  const eave = y + h + 0.27,
    rise = 1.03 + (k % 4) * 0.1;
  if (gabled) {
    const left = x - w / 2 - 0.17,
      right = x + w / 2 + 0.17,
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
  framedDoor(m, {
    axis: "z", wallPos: wallZ, out, along: doorX, y: doorY, width: 0.6, height: 1.02, style: "residential",
    leaf: "#567068", frame: "#f1dfb4", threshold: "#cbbba0", glass: "#6b8d90", lit: k % 2 === 0,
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
  for (const side of [-1, 1] as const)
    for (const wz of [-0.68, 0.63])
      framedWindow(m, {
        axis: "x", wallPos: x + side * (w / 2), out: side, along: z + wz, y: y + 0.64, width: 0.54, height: 0.62,
        frame: "#f1dfb4", sill: "#d9c69b", glass: "#749396", lit: wz * side > 0, mullion: "#e2d0a6",
      });
  if (k % 3 !== 1) {
    m.box(x - w * 0.23, y + h + 0.8, z - 0.26, 0.43, 0.89, 0.46, "#b77f65");
    m.box(x - w * 0.23, y + h + 1.66, z - 0.26, 0.53, 0.12, 0.55, "#dbc3a0");
  } else {
    m.roof(x + w * 0.22, y + h + 0.63, z + front * 0.64, 0.92, 0.38, 0.9, roof, col);
    m.box(x + w * 0.22, y + h + 0.27, z + front * 0.7, 0.78, 0.43, 0.63, col);
  }
  if (k % 3 === 0) {
    m.box(x - 0.12, y + 0.03, z - front * 2.15, w + 0.43, 0.36, 0.23, "#496d4d");
    m.box(x + w * 0.56, y + 0.03, z - front * 1.04, 0.18, 0.32, 1.98, "#587c59");
  }
  dressing?.roofName(m, p);
  p.shell.end = m.vertexCount;
  p.anchor = [x, y + h + 1.05, z];
}
export function workplace(m: CitySolids, p: StreetBuilding, dressing?: StreetDressing): void {
  const k = seed(p.id),
    school = p.kind === "school",
    x = p.x,
    z = p.z,
    front = -p.side;
  const civic = civicStyles[p.use] ?? (p.use in VENUE_EXTERIOR_STYLES ? VENUE_EXTERIOR_STYLES[p.use as keyof typeof VENUE_EXTERIOR_STYLES] : undefined);
  const { width: w, depth: d, base, height: h } = p.shell;
  const [doorX, doorY] = p.entrance;
  const y = .31;
  const floors = p.plan.floors.length, story = 1.43;
  p.shell.first = m.vertexCount;
  const model = placeModel(dressing, p.use);
  if (isAmsterdamArt(dressing)) {
    const church = model === "spire-temple" || (!model && p.use === "temple");
    if (church || model === "clock-tower-hall" || (!model && p.use === "city-hall")) {
      amsterdamLandmark(m, p, church, dressing);
      return;
    }
    if (!model || model === "reading-library" || model === "gallery-museum") {
      amsterdamWorkplace(m,p,dressing);
      return;
    }
  }
  if (isFlorenceArt(dressing) && (!model || model === "reading-library" || model === "gallery-museum")) {
    florenceWorkplace(m, p, dressing);
    return;
  }
  if (model) {
    civicBuilding(m, p, model, { x, z, front, width: w, depth: d, y, floors, seed: k }, dressing);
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
  if (isParisArt(dressing)) {
    parisWorkplace(m, p, dressing);
    return;
  }
  if (dressing?.houseType === "classical-courtyard") {
    classicalColonnadeWorkplace(m, p, dressing);
    return;
  }
  const trim = civic?.trim ?? (school ? "#dfb761" : "#c97d61"),
    wall = civic?.wall ?? (school ? "#ebcea1" : k % 2 ? "#c99379" : "#b88069");
  m.tag(p.id);
  m.ground(x + 0.58, z + 0.65, w + 1.46, d + 1.2, y + 0.009, "#918e84");
  m.ground(x + 0.21, z + 0.32, w + 1.02, d + 0.9, y + 0.018, "#a29d91");
  m.box(x, y, z, w + 0.29, 0.21, d + 0.28, "#c4bba8");
  m.box(x, base, z, w, h, d, wall);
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
    m.roof(x, roofY, z, w + 0.3, 0.92, d + 0.3, "#628c8c", "#debd8d", 0.79);
    m.box(x - w * 0.28, roofY + 0.4, z, 1.12, 0.95, 1.04, "#ebd6a3");
    m.roof(x - w * 0.28, roofY + 1.34, z, 1.37, 0.63, 1.28, "#698e8c", "#dbb984", 0.56);
    m.box(x - w * 0.28, roofY + 0.71, z + front * 0.54, 0.42, 0.39, 0.08, "#fff1b7");
    m.box(x + w * 0.55, 0.32, z - front * 1.32, 0.08, 2.67, 0.08, "#777f79");
    m.box(x + w * 0.55 + 0.31, 2.62, z - front * 1.32, 0.64, 0.34, 0.06, "#dfa85c");
  } else {
    m.box(x, roofY, z, w + 0.27, 0.17, d + 0.27, "#d8c8ae");
    m.ground(x, z, w - 0.28, d - 0.25, roofY + 0.18, civic?.roof || "#818a83");
  }
  if (!school && !civic) {
    m.box(x - w * 0.19, roofY + 0.18, z - 0.53, 1.71, 0.63, 1.26, "#a9b0a1");
    m.box(x - w * 0.19, roofY + 0.77, z - 0.53, 1.83, 0.12, 1.37, "#d0d0b5");
    m.box(x + w * 0.24, roofY + 0.18, z + 0.39, 0.78, 0.32, 0.81, "#b8bba7");
    for (let i = 0; i < 3; i++) m.box(x + w * 0.24, roofY + 0.5, z + 0.13 + i * 0.2, 0.59, 0.03, 0.06, "#748683");
  }
  framedDoor(m, {
    axis: "z", wallPos: z + front * (d / 2), out: front > 0 ? 1 : -1, along: doorX, y: doorY,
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
