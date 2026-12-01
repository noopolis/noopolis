// The dense modern city's civic buildings: taller and wider than the town's. One builder per model id; the
// cultural ones (cathedral, opera, arena, spa, museum, library) live in civic-metropolis-culture.ts.
import { illuminated } from "../../../shared/layout/city-solids.ts";
import { clockFace, colonnade, door, drum } from "./civic-parts.ts";
import type { CivicBuilder, CivicBuilt } from "./civic-parts.ts";
import { metropolisCultureModels } from "./civic-metropolis-culture.ts";
import {
  dark, disc, entrance, faceOf, floorsOf, forecourt, glass, glassTower, greenGlass, pave, piers, plantedTree, pole, pyramid,
  sand, seat, stone, storey, white,
} from "./civic-metropolis-kit.ts";

const built = (x: number, top: number, z: number, lift = .5): CivicBuilt => ({ top, anchor: [x, top + lift, z] });

// Civic center: a glass tower on a stone podium behind a paved forecourt with a flag and trees.
const civicCenterTower: CivicBuilder = (m, lot) => {
  const { x, z, front, width, depth, y, seed } = lot;
  forecourt(m, lot);
  const pz = z - front * depth * .1, pw = width * .92, pd = depth * .66;
  m.box(x, y, pz, pw, 2.1, pd, sand);
  piers(m, x, y, faceOf(lot, pd, pz), front, pw - .3, 2.1, 7, "#d9b47e");
  m.box(x, y + 2.1, pz, pw + .2, .2, pd + .2, stone);
  entrance(m, x, y, faceOf(lot, pd, pz), front, 2.2, 1.6);
  const top = glassTower(m, x, y + 2.3, pz - front * pd * .1, pw * .48, pd * .58, floorsOf(lot, 4, 8), "#527b8f", glass, seed);
  m.box(x, top, pz - front * pd * .1, pw * .3, .9, pd * .3, dark);
  m.box(x, top + .9, pz - front * pd * .1, .12, 1.4, .12, stone);
  for (const s of [-1, 1]) {
    pole(m, x + s * width * .32, y, z + front * depth * .42, 3.4, s > 0 ? "#3f6f9a" : "#c8574a");
    plantedTree(m, x + s * width * .42, y, z + front * depth * .3);
  }
  return built(x, top + 2.3, pz, .2);
};

// Hall of justice: a portico of eight columns on a broad stair, a slab tower of stone piers behind it.
const justiceTower: CivicBuilder = (m, lot) => {
  const { x, z, front, width, depth, y, seed } = lot;
  forecourt(m, lot, "#dcd4bd");
  for (let i = 0; i < 4; i++) m.box(x, y + i * .15, z + front * (depth * .22 - i * .12), width * .8 - i * .2, .15, depth * .5, "#e3dcc6");
  const by = y + .6, bd = depth * .5, bz = z + front * depth * .04;
  m.box(x, by, bz - front * .3, width * .74, 2.8, bd - .6, sand);
  colonnade(m, x - width * .35, x + width * .35, faceOf(lot, bd, bz) - front * .15, by, 2.8, 8, "#f4ead2", "#d5c39e", .3);
  m.box(x, by + 2.8, bz, width * .8, .45, bd + .1, "#e4d3ae");
  door(m, x, by, faceOf(lot, bd - .6, bz - front * .3), front, 1.2, 1.9, "#5d4c3c", "#d5c39e");
  const tz = z - front * depth * .28, tw = width * .64, td = depth * .3, floors = floorsOf(lot, 5, 9);
  m.box(x, y, tz, tw, floors * storey, td, stone);
  for (let f = 0; f < floors; f++)
    for (const s of [-1, 1]) for (let i = 0; i < 6; i++)
      m.box(x - tw / 2 + tw * (i + .5) / 6, y + f * storey + .35, tz + s * (td / 2 + .03), .45, storey - .6, .05,
        illuminated(dark, (f + i + seed) % 5 === 0));
  const top = y + floors * storey;
  m.box(x, top, tz, tw + .3, .3, td + .3, "#9fb3aa");
  return built(x, top + .3, tz);
};

// Police precinct: a blue-banded block with a lit sign, a radio mast and two cruisers in their bays.
const precinctTower: CivicBuilder = (m, lot) => {
  const { x, z, front, width, depth, y, seed } = lot;
  forecourt(m, lot, "#c9c7b8");
  const bx = x - width * .12, bw = width * .66, bd = depth * .7, floors = floorsOf(lot, 3, 6);
  const top = glassTower(m, bx, y, z - front * depth * .08, bw, bd, floors, "#c8c3b4", "#5f87a4", seed, 1.4);
  for (let f = 1; f <= floors; f++) m.box(bx, y + f * 1.4 - .2, z - front * depth * .08, bw + .14, .14, bd + .14, "#2f5d8c");
  const fz = faceOf(lot, bd, z - front * depth * .08);
  entrance(m, bx, y, fz, front, 1.6, 1.4, "#2f5d8c");
  m.box(bx, y + 1.85, fz + front * .1, 2.2, .45, .08, illuminated("#8fb9e8"));
  m.box(bx + bw * .3, top, z, .1, 3, .1, "#8c938f");
  m.box(bx + bw * .3, top + 2.2, z, .8, .06, .06, "#8c938f");
  m.box(bx + bw * .3, top + 3, z, .16, .16, .16, illuminated("#d65b4f"));
  const gx = x + width * .34;
  m.box(gx, y, z - front * depth * .1, width * .26, 2.2, bd, "#b8b2a3");
  m.box(gx, y + 2.2, z - front * depth * .1, width * .28, .16, bd + .1, "#2f5d8c");
  for (const s of [-1, 1]) {
    const cx = gx + s * width * .065, cz = z + front * depth * .38;
    m.box(cx, y + .05, cz, .9, .42, 1.7, white);
    m.box(cx, y + .47, cz - front * .1, .78, .28, .9, "#2f5d8c");
    m.box(cx - .18, y + .75, cz - front * .1, .3, .07, .16, illuminated("#d65b4f"));
    m.box(cx + .18, y + .75, cz - front * .1, .3, .07, .16, illuminated("#5f9ee8"));
  }
  return built(bx, top + 3.16, z, .2);
};

// Fire station: a red engine hall with four bay doors and a tall hose-drying tower with a lookout.
const hoseTowerFirehouse: CivicBuilder = (m, lot) => {
  const { x, z, front, width, depth, y, seed } = lot;
  forecourt(m, lot, "#bdb7a8");
  const hx = x - width * .08, hw = width * .78, hd = depth * .72, fz = faceOf(lot, hd);
  m.box(hx, y, z, hw, 3.4, hd, "#b6493c");
  m.box(hx, y + 3.4, z, hw + .2, .22, hd + .2, "#ece1c8");
  for (let i = 0; i < 4; i++) {
    const bx = hx - hw * .375 + i * hw / 4;
    m.box(bx, y, fz, hw / 4 - .3, 2.5, .06, "#ece1c8");
    m.box(bx, y + .06, fz + front * .03, hw / 4 - .45, 2.34, .04, "#c83b2e");
    for (let k = 1; k < 6; k++) m.box(bx, y + k * .4, fz + front * .055, hw / 4 - .47, .05, .02, "#e7a39b");
  }
  m.box(hx, y + 2.75, fz + front * .06, hw * .5, .45, .08, "#ece1c8");
  for (let i = 0; i < 4; i++) m.box(hx - hw / 2 + hw * (i + .5) / 4, y + 2.75, z - front * (hd / 2 + .03), .6, .5, .05,
    illuminated(glass, (i + seed) % 2 === 0));
  const tx = x + width * .41, tz = z - front * depth * .15, th = 8.5;
  m.box(tx, y, tz, 1.3, th, 1.3, "#a63f34");
  for (let k = 0; k < 6; k++) m.box(tx, y + 1 + k * 1.2, tz + front * .67, .3, .55, .04, illuminated(glass, k === 5));
  m.box(tx, y + th, tz, 1.6, .2, 1.6, "#ece1c8");
  for (const s of [-1, 1]) m.box(tx + s * .72, y + th + .2, tz, .08, .9, .08, "#ece1c8");
  pyramid(m, tx, y + th + 1.1, tz, 1.7, 1.7, .7, "#6d4b3f");
  m.ground(hx, z + front * (hd / 2 + .9), hw, 1.6, y + .05, "#d4cfbf");
  return built(tx, y + th + 1.8, tz, .2);
};

// Medical center: a white podium, a green glass tower with a lit red cross and a rooftop helipad.
const medicalTower: CivicBuilder = (m, lot) => {
  const { x, z, front, width, depth, y, seed } = lot;
  forecourt(m, lot, "#d4dccf");
  const pd = depth * .72;
  m.box(x, y, z, width * .94, 2, pd, white);
  for (const s of [-1, 1]) m.box(x, y + .55, z + s * (pd / 2 + .03), width * .86, .9, .05, illuminated("#9fc6cc", s > 0));
  m.box(x, y + 2, z, width * .96, .18, pd + .1, "#d0dad3");
  const fz = faceOf(lot, pd);
  entrance(m, x, y, fz, front, 2, 1.5, "#70a99a");
  for (const s of [-1, 1]) m.box(x + s * 1.3, y, fz + front * .85, .12, 1.55, .12, white);
  const tw = width * .5, td = depth * .46, tz = z - front * depth * .06;
  const top = glassTower(m, x, y + 2.18, tz, tw, td, floorsOf(lot, 4, 8), "#e7ece6", greenGlass, seed);
  const cz = faceOf(lot, td, tz) + front * .12, cy = top - 1.1;
  m.box(x, cy - .45, cz, .32, 1.1, .06, illuminated("#d6574d"));
  m.box(x, cy - .06, cz, 1.1, .32, .06, illuminated("#d6574d"));
  drum(m, x, top, tz, Math.min(tw, td) * .42, .2, "#59655f", 12);
  m.box(x - .3, top + .21, tz, .1, .02, .8, "#f1f3ec");
  m.box(x + .3, top + .21, tz, .1, .02, .8, "#f1f3ec");
  m.box(x, top + .21, tz, .6, .02, .1, "#f1f3ec");
  return built(x, top + .4, tz, .3);
};

// Mail center: a long sawtooth sorting hall with loading docks, mail vans and a clock over the door.
const mailCenter: CivicBuilder = (m, lot) => {
  const { x, z, front, width, depth, y, seed } = lot;
  forecourt(m, lot, "#c9c3b2");
  const hw = width * .92, hd = depth * .66, hz = z - front * depth * .08, fz = faceOf(lot, hd, hz);
  m.box(x, y, hz, hw, 3, hd, "#d8b88a");
  m.box(x, y + 1.7, fz + front * .03, hw + .02, .3, .05, "#2f5d8c");
  m.box(x, y + 2.05, fz + front * .03, hw + .02, .2, .05, "#c8574a");
  const teeth = 5;
  for (let i = 0; i < teeth; i++) {
    const zz = hz - hd / 2 + hd * (i + .5) / teeth;
    m.face([[x - hw / 2, y + 3, zz - hd / teeth / 2], [x + hw / 2, y + 3, zz - hd / teeth / 2],
      [x + hw / 2, y + 3.8, zz + hd / teeth / 2], [x - hw / 2, y + 3.8, zz + hd / teeth / 2]], "#9aa4a3");
    m.face([[x - hw / 2, y + 3, zz + hd / teeth / 2], [x + hw / 2, y + 3, zz + hd / teeth / 2],
      [x + hw / 2, y + 3.8, zz + hd / teeth / 2], [x - hw / 2, y + 3.8, zz + hd / teeth / 2]], illuminated("#a9cfd4", (i + seed) % 2 === 0));
  }
  entrance(m, x, y, fz, front, 1.6, 1.5, "#2f5d8c");
  m.box(x, y + 2.3, fz, 1.6, 1.3, .1, "#ece1c8");
  clockFace(m, x, y + 2.95, fz + front * .07, front, .5);
  for (let i = 0; i < 4; i++) {
    const dx = x - hw * .45 + i * .95 + (i > 1 ? hw * .9 - 3.8 : 0);
    m.box(dx, y, fz + front * .2, .8, .55, .4, "#b9b4a6");
    m.box(dx, y + .55, fz + front * .02, .7, 1.2, .05, "#8d9699");
  }
  for (const s of [-1, 1]) {
    const vx = x + s * hw * .36, vz = z + front * depth * .4;
    m.box(vx, y + .1, vz, 1.6, .9, .8, white);
    m.box(vx + s * .9, y + .1, vz, .5, .6, .76, "#2f5d8c");
    m.box(vx, y + .55, vz + front * .41, 1.4, .14, .02, "#c8574a");
  }
  return built(x, y + 3.8, hz, .5);
};

// Bank tower: a stone banking hall with a colonnade, a dark glass tower rising from it and a gold crown.
const bankTower: CivicBuilder = (m, lot) => {
  const { x, z, front, width, depth, y, seed } = lot;
  forecourt(m, lot, "#ddd5bf");
  const bw = width * .84, bd = depth * .62, bz = z - front * depth * .06, fz = faceOf(lot, bd, bz);
  for (let i = 0; i < 3; i++) m.box(x, y + i * .14, fz + front * (.75 - i * .2), bw * .7 - i * .2, .14, .5, "#e3dcc6");
  m.box(x, y, bz, bw, 3.2, bd, sand);
  colonnade(m, x - bw * .42, x + bw * .42, fz + front * .35, y + .42, 2.78, 6, "#f4ead2", "#d5c39e", .3);
  m.box(x, y + 3.2, bz, bw + .3, .35, bd + .9, "#e4d3ae");
  door(m, x, y + .42, fz + front * .03, front, 1.1, 1.8, "#3a3a34", "#d6b35a");
  const tw = bw * .52, td = bd * .62;
  const top = glassTower(m, x, y + 3.55, bz - front * .3, tw, td, floorsOf(lot, 5, 9), "#2f3f4a", "#4f6f7e", seed, 1.55);
  m.box(x, top, bz - front * .3, tw * .8, .5, td * .8, "#d6b35a");
  m.box(x, top + .5, bz - front * .3, tw * .55, .5, td * .55, "#e2c46f");
  pyramid(m, x, top + 1, bz - front * .3, tw * .55, td * .55, 1.6, "#d6b35a");
  return built(x, top + 2.6, bz - front * .3, .2);
};

// Records office: a windowless granite vault with slit windows, a stepped cornice and a bronze door.
const archiveVault: CivicBuilder = (m, lot) => {
  const { x, z, front, width, depth, y } = lot;
  forecourt(m, lot, "#cfcab8");
  const w = width * .8, d = depth * .72, h = 4.6, fz = faceOf(lot, d);
  m.box(x, y, z, w + .3, .5, d + .3, "#8f8b7e");
  m.box(x, y + .5, z, w, h, d, "#a9a493");
  for (let i = 0; i < 7; i++) {
    if (i === 3) continue;
    const sx = x - w / 2 + w * (i + .5) / 7;
    for (const s of [-1, 1]) m.box(sx, y + 1.4, z + s * (d / 2 + .02), .14, 2.6, .05, illuminated("#5a6b6c", i === 1));
  }
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) m.box(x + s * (w / 2 + .02), y + 1.4, z - d / 3 + i * d / 3, .05, 2.6, .14, "#5a6b6c");
  m.box(x, y + .5, fz + front * .05, 1.8, 2.6, .12, "#7d7868");
  m.box(x, y + .5, fz + front * .1, 1.3, 2.2, .06, "#8a6a3c");
  disc(m, x, y + 1.6, fz + front * .14, .22, "#c9a45c", 8);
  const top = y + .5 + h;
  m.box(x, top, z, w + .3, .3, d + .3, "#bdb8a6");
  m.box(x, top + .3, z, w * .8, .35, d * .8, "#b2ad9b");
  m.box(x, top + .65, z, w * .55, .3, d * .55, "#bdb8a6");
  for (const s of [-1, 1]) m.box(x + s * w * .2, top + .95, z, .5, .5, .5, "#8f8b7e");
  return built(x, top + 1.45, z, .2);
};

// Civic plaza: a paved square with a fountain, rows of trees, benches and a canopy pavilion at the back.
const civicPlaza: CivicBuilder = (m, lot) => {
  const { x, z, front, width, depth, y } = lot;
  m.ground(x, z, width - .1, depth - .1, y + .035, "#d4c7a9");
  m.ground(x, z, width * .8, depth * .7, y + .044, pave);
  m.ground(x, z, width * .9, .5, y + .052, "#c7b998");
  m.ground(x, z, .5, depth * .8, y + .054, "#c7b998");
  const fz = z + front * depth * .08;
  drum(m, x, y, fz, 1.6, .45, "#d9d0bb", 16);
  m.oval(x, y + .4, fz, 1.4, 1.4, illuminated("#79b7c4", false), 16);
  drum(m, x, y + .4, fz, .35, .9, "#d9d0bb", 8);
  drum(m, x, y + 1.3, fz, .6, .12, "#d9d0bb", 8);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) plantedTree(m, x + sx * width * .38, y, z + sz * depth * .32, 1.1);
  for (const s of [-1, 1]) seat(m, x + s * 2.4, y, fz + front * 1.4);
  const cz = z - front * depth * .32, cw = width * .5;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.box(x + sx * cw * .45, y, cz + sz * .7, .14, 2.6, .14, "#e9ece4");
  m.box(x, y + 2.6, cz, cw + .4, .16, 2, "#ecf0ea");
  m.box(x, y + 2.76, cz, cw * .7, .06, 1.4, illuminated("#a9cfd4"));
  pole(m, x + width * .4, y, z + front * depth * .42, 3.2, "#3f6f9a");
  return built(x, y + 3.2, z, .4);
};

export const metropolisModels = {
  "civic-center-tower": civicCenterTower, "justice-tower": justiceTower, "precinct-tower": precinctTower,
  "hose-tower-firehouse": hoseTowerFirehouse, "medical-tower": medicalTower, "mail-center": mailCenter,
  "bank-tower": bankTower, "archive-vault": archiveVault, "civic-plaza": civicPlaza, ...metropolisCultureModels,
} as const satisfies Record<string, CivicBuilder>;
