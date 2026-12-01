// A modern town's civic buildings: a city hall with a clock tower and steps, a columned courthouse, a glass
// hospital, a fire station with bay doors and the rest. One builder per model id; culture lives beside it.
import { illuminated } from "../../../shared/layout/city-solids.ts";
import type { CitySolids, Material } from "../../../shared/layout/city-solids.ts";
import { clockFace, colonnade, door, flag, planters, plinth, sideWindows, streetGable, windowRow } from "./civic-parts.ts";
import type { CivicBuilder, CivicBuilt, CivicLot } from "./civic-parts.ts";
import { townCultureModels } from "./civic-town-culture.ts";

const frame = "#eee0bd", glass = "#617e83", stone = "#d9d0bb", leaf = "#75a889";

// A hall of `floors` storeys with windows on every side and a cornice; returns its roof height.
export function townHall(m: CitySolids, lot: CivicLot, x: number, w: number, d: number, y: number, floors: number, wall: Material,
  trim: Material, story = 1.35): number {
  const { z, front, seed } = lot, faceZ = z + front * (d / 2 + .02);
  m.box(x, y, lot.z, w, floors * story + .3, d, wall);
  for (let f = 0; f < floors; f++) {
    windowRow(m, x, faceZ, front, y + .45 + f * story, w - .6, Math.max(2, Math.round(w / 1.1)), frame, glass, seed + f);
    windowRow(m, x, z - front * (d / 2 + .02), -front, y + .45 + f * story, w - .6, Math.max(2, Math.round(w / 1.1)), frame, glass, seed + f + 1);
    sideWindows(m, x, z, w, d, y + .45 + f * story, Math.max(2, Math.round(d / 1.2)), frame, glass, seed + f);
  }
  const top = y + floors * story + .3;
  m.box(x, top, z, w + .22, .16, d + .22, trim);
  return top + .16;
}

const built = (x: number, top: number, z: number, lift = .5): CivicBuilt => ({ top, anchor: [x, top + lift, z] });

// City hall: a two-storey hall on a wide flight of steps, a clock tower above the door and a flag.
const clockTowerHall: CivicBuilder = (m, lot) => {
  const { x, z, front, width, depth } = lot, w = width * .9, d = depth * .7;
  const y = plinth(m, lot, w + .4, d + .4, 3, stone);
  const roof = townHall(m, lot, x, w, d, y, 2, "#ead7b4", "#c9b48d");
  m.roof(x, roof, z, w + .1, .7, d + .1, "#5f7f86", "#ead7b4", .4);
  const faceZ = z + front * (d / 2 + .02);
  door(m, x, y, faceZ + front * .02, front, 1, 1.15, "#55706d", "#c9b48d");
  colonnade(m, x - 1.1, x + 1.1, faceZ + front * .45, y, 2.6, 4, "#f3ead6", "#d8c7a4", .2);
  m.box(x, y + 2.6, faceZ + front * .3, 2.7, .2, .9, "#e0d0ae");
  const tw = 1.25, ty = roof + .35;
  m.box(x, roof, z, tw, 3, tw, "#e9d5ae");
  m.box(x, ty + 2.65, z, tw + .2, .14, tw + .2, "#c9b48d");
  for (const s of [-1, 1]) clockFace(m, x, ty + 1.9, z + s * (tw / 2 + .01), s, .42);
  m.box(x, ty + 2.8, z, tw * .8, .7, tw * .8, "#e9d5ae");
  m.crown(x, ty + 3.45, z, tw * .62, 1.25, "#5f7f86");
  flag(m, x + w / 2 - .4, y, z + front * (d / 2 + .8), 3.3, "#c8574a");
  planters(m, x, z + front * (d / 2 + 1.35), w, 4, lot.y, leaf);
  return built(x, ty + 4.7, z, .3);
};

// Courthouse: a temple front of six columns under a pediment, on a podium of steps, with a domed lantern.
const columnedCourthouse: CivicBuilder = (m, lot) => {
  const { x, z, front, width, depth } = lot, w = width * .86, d = depth * .72;
  const y = plinth(m, lot, w + .5, d + .6, 4, "#e2dccb");
  m.box(x, y, z - front * .35, w - .2, 2.9, d - .7, "#efe6d0");
  sideWindows(m, x, z - front * .35, w - .2, d - .7, y + .9, 3, frame, glass, lot.seed);
  colonnade(m, x - w / 2 + .3, x + w / 2 - .3, z + front * (d / 2 - .25), y, 2.9, 6, "#f7f1e3", "#d9cfb6", .28);
  m.box(x, y + 2.9, z, w + .1, .3, d + .1, "#e6dcc4");
  streetGable(m, x, y + 3.2, z, w + .2, 1.05, d + .2, "#9b9a8c", "#f3ecda");
  door(m, x, y, z + front * (d / 2 - .82), front, .9, 1.7, "#5d4c3c", "#d9cfb6");
  m.box(x, y + 3.6, z - front * .5, .9, .9, .9, "#efe6d0");
  m.crown(x, y + 4.5, z - front * .5, .55, .75, "#8aa39b");
  return built(x, y + 5.25, z, .3);
};

// Police station: a brick block with a blue band, a lamp over the door and a squad car bay.
const policeStation: CivicBuilder = (m, lot) => {
  const { x, z, front, width, depth } = lot, w = width * .74, d = depth * .7, y = lot.y;
  const hx = x - width * .1;
  const roof = townHall(m, lot, hx, w, d, y, 2, "#a8705a", "#30577a");
  m.box(hx, y + 1.25, z + front * (d / 2 + .03), w + .04, .26, .05, "#30577a");
  door(m, hx, y, z + front * (d / 2 + .02), front, .95, 1.05, "#2f4a5f", "#30577a");
  m.box(hx, y + 1.25, z + front * (d / 2 + .3), .4, .3, .2, illuminated("#7fb2e6"));
  m.box(hx, roof, z, w * .4, .5, d * .4, "#b8bcb2");
  m.box(hx + w * .2, roof + .5, z, .06, 1.1, .06, "#8c938f");
  const gx = x + width * .4;
  m.ground(gx, z + front * .3, 1.4, d, y + .02, "#9fa29a");
  m.box(gx, y, z - front * .1, 1.1, .45, 1.8, "#e8eef0");
  m.box(gx, y + .45, z - front * .2, .95, .3, 1, "#4f6f8a");
  m.box(gx, y + .75, z - front * .2, .5, .07, .2, illuminated("#d65b4f"));
  return built(hx, roof + 1.6, z, .2);
};

// Fire station: a red engine house with three tall bay doors and a drill tower.
const bayDoorFirehouse: CivicBuilder = (m, lot) => {
  const { x, z, front, width, depth } = lot, w = width * .82, d = depth * .78, y = lot.y;
  const hx = x - width * .06, faceZ = z + front * (d / 2 + .02);
  m.box(hx, y, z, w, 2.4, d, "#b6493c");
  m.box(hx, y + 2.4, z, w + .2, .18, d + .2, "#e9dcc2");
  for (let i = 0; i < 3; i++) {
    const bx = hx - w / 3 + i * w / 3;
    m.box(bx, y, faceZ, w / 3 - .3, 1.75, .06, "#e9dcc2");
    m.box(bx, y + .05, faceZ + front * .03, w / 3 - .45, 1.62, .04, "#c9cfcb");
    for (let k = 1; k < 5; k++) m.box(bx, y + k * .33, faceZ + front * .055, w / 3 - .47, .04, .02, "#9ea7a5");
  }
  m.ground(hx, z + front * (d / 2 + .9), w, 1.5, y + .02, "#b9b4a6");
  const tx = x + width / 2 - .55;
  m.box(tx, y, z - front * .6, .9, 4.6, .9, "#a63f34");
  for (let k = 0; k < 4; k++) m.box(tx, y + .8 + k * .95, z - front * .6 + front * .46, .32, .42, .04, illuminated(glass, k === 2));
  m.roof(tx, y + 4.6, z - front * .6, 1.1, .5, 1.1, "#6d4b3f", "#a63f34", .3);
  m.box(hx, y + 2.6, z + front * (d / 2 - .05), 1.8, .35, .1, "#e9dcc2");
  return built(hx, y + 2.6, z, 2.6);
};

// Hospital: a glass slab over a stone base, a white cross, a covered drop-off and a rooftop plant.
const glassHospital: CivicBuilder = (m, lot) => {
  const { x, z, front, width, depth, seed } = lot, w = width * .92, d = depth * .7, y = lot.y;
  const floors = Math.max(3, lot.floors + 1), story = 1.15;
  m.box(x, y, z, w + .2, .7, d + .2, "#dfe5d8");
  for (let f = 0; f < floors; f++) {
    const fy = y + .7 + f * story;
    m.box(x, fy, z, w, story - .12, d, illuminated("#9fc6cc", (f + seed) % 3 === 0));
    m.box(x, fy + story - .12, z, w + .1, .12, d + .1, "#f1f3ec");
  }
  const top = y + .7 + floors * story;
  for (const mx of [-.4, -.2, 0, .2, .4]) m.box(x + mx * w, y + .7, z + front * (d / 2 + .02), .08, top - y - .7, .04, "#d9e3e0");
  m.box(x, y, z + front * (d / 2 + .8), 2.4, .08, 1.4, "#cfd8d0");
  m.box(x, y + 1.25, z + front * (d / 2 + .7), 2.6, .12, 1.5, "#70a99a");
  for (const s of [-1, 1]) m.box(x + s * 1.15, y, z + front * (d / 2 + 1.3), .1, 1.25, .1, "#f1f3ec");
  door(m, x, y, z + front * (d / 2 + .1), front, 1.1, 1.05, "#456e72", "#70a99a");
  const cz = z + front * (d / 2 + .05), cy = top - .7;
  m.box(x + w * .3, cy - .35, cz, .22, .7, .05, "#f2f6f3");
  m.box(x + w * .3, cy - .12, cz, .7, .22, .05, "#f2f6f3");
  m.box(x + w * .3, cy - .3, cz + front * .02, .14, .6, .05, "#d6574d");
  m.box(x + w * .3, cy - .07, cz + front * .02, .6, .14, .05, "#d6574d");
  m.box(x - w * .25, top, z, 1.4, .6, 1.1, "#b7c2bc");
  return built(x, top + .6, z, .3);
};

// Post office: a low hall with a round-arched door, a mail box, a clock and a slim flag.
const postOffice: CivicBuilder = (m, lot) => {
  const { x, z, front, width, depth } = lot, w = width * .8, d = depth * .7, y = lot.y;
  const roof = townHall(m, lot, x, w, d, y, 1, "#d7b48a", "#3f6f8f", 1.7);
  m.roof(x, roof, z, w + .2, .8, d + .2, "#7c5a46", "#d7b48a");
  const faceZ = z + front * (d / 2 + .02);
  door(m, x, y, faceZ, front, 1, 1.2, "#3f6f8f", "#f0e2c2");
  m.box(x, y + 1.35, faceZ, 1.3, .1, .06, "#3f6f8f");
  clockFace(m, x, roof + .32, faceZ + front * .12, front, .26);
  m.box(x + w / 2 + .25, y, z + front * (d / 2 + .7), .4, .75, .35, "#3a6fb0");
  m.box(x + w / 2 + .25, y + .75, z + front * (d / 2 + .7), .44, .1, .4, "#2f5c94");
  flag(m, x - w / 2 - .3, y, z + front * (d / 2 + .6), 2.8, "#3a6fb0");
  return built(x, roof + .8, z, .4);
};

// Bank: a stone hall with four pilasters, tall windows and a heavy cornice.
const bankHall: CivicBuilder = (m, lot) => {
  const { x, z, front, width, depth, seed } = lot, w = width * .78, d = depth * .7;
  const y = plinth(m, lot, w + .3, d + .3, 2, "#cfc6b0");
  m.box(x, y, z, w, 2.8, d, "#e4dac2");
  const faceZ = z + front * (d / 2 + .02);
  for (const px of [-.42, -.14, .14, .42]) m.box(x + px * w, y, faceZ, .3, 2.8, .14, "#efe7d4");
  for (const wx of [-.28, .28]) {
    m.box(x + wx * w, y + .5, faceZ, .55, 1.6, .05, frame);
    m.box(x + wx * w, y + .55, faceZ + front * .03, .45, 1.5, .04, illuminated("#6f8a86", seed % 2 === 0));
  }
  door(m, x, y, faceZ + front * .02, front, .8, 1.6, "#5b4a33", "#c3a45f");
  m.box(x, y + 2.8, z, w + .35, .3, d + .35, "#d5c8a8");
  m.box(x, y + 3.1, z, w - .4, .4, d - .4, "#e4dac2");
  m.box(x, y + 3.15, z + front * (d / 2 - .1), 1.6, .3, .05, "#c3a45f");
  return built(x, y + 3.5, z, .4);
};

// Records hall: a plain three-storey block with narrow windows and a loading door at the side.
const recordsHall: CivicBuilder = (m, lot) => {
  const { x, z, front, width, depth } = lot, w = width * .7, d = depth * .7, y = lot.y;
  const roof = townHall(m, lot, x, w, d, y, Math.max(2, lot.floors), "#c3b59b", "#8f8270", 1.25);
  door(m, x, y, z + front * (d / 2 + .02), front, .9, 1, "#5f5546", "#8f8270");
  m.box(x + w / 2 + .5, y, z, 1, 1.4, d * .8, "#b5a78d");
  m.box(x + w / 2 + .5, y + 1.4, z, 1.1, .12, d * .85, "#8f8270");
  m.box(x - w * .2, roof, z, w * .3, .45, d * .4, "#a8a08e");
  return built(x, roof + .45, z, .4);
};

export const townModels = {
  "clock-tower-hall": clockTowerHall, "columned-courthouse": columnedCourthouse, "police-station": policeStation,
  "bay-door-firehouse": bayDoorFirehouse, "glass-hospital": glassHospital, "post-office": postOffice, "bank-hall": bankHall,
  "records-hall": recordsHall, ...townCultureModels,
} as const satisfies Record<string, CivicBuilder>;
