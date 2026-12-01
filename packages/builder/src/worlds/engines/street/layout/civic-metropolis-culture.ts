// The dense modern city's cultural buildings: cathedral, opera house, arena, spa, museum and library.
import { illuminated } from "../../../shared/layout/city-solids.ts";
import type { CitySolids, Material } from "../../../shared/layout/city-solids.ts";
import { ovalWall, streetGable } from "./civic-parts.ts";
import type { CivicBuilder, CivicBuilt } from "./civic-parts.ts";
import {
  dark, disc, entrance, faceOf, floorsOf, forecourt, glass, glassTower, greenGlass, plantedTree, pole, pyramid, sand,
  seat, storey, white,
} from "./civic-metropolis-kit.ts";

const built = (x: number, top: number, z: number, lift = .5): CivicBuilt => ({ top, anchor: [x, top + lift, z] });
const TAU = Math.PI * 2;

// A shallow dome over an oval, in rings: an arena roof.
function ovalDome(m: CitySolids, x: number, y: number, z: number, rx: number, rz: number, rise: number, color: Material, sides = 20): void {
  const rings = 3;
  for (let k = 0; k < rings; k++) {
    const a0 = Math.cos(k * Math.PI / 2 / rings), a1 = Math.cos((k + 1) * Math.PI / 2 / rings);
    const y0 = y + rise * Math.sin(k * Math.PI / 2 / rings), y1 = y + rise * Math.sin((k + 1) * Math.PI / 2 / rings);
    for (let i = 0; i < sides; i++) {
      const p = i * TAU / sides, q = (i + 1) * TAU / sides;
      m.face([[x + rx * a0 * Math.cos(p), y0, z + rz * a0 * Math.sin(p)], [x + rx * a0 * Math.cos(q), y0, z + rz * a0 * Math.sin(q)],
        [x + rx * a1 * Math.cos(q), y1, z + rz * a1 * Math.sin(q)], [x + rx * a1 * Math.cos(p), y1, z + rz * a1 * Math.sin(p)]],
      color, .76 + .16 * Math.cos(p - .8) + k * .04);
    }
  }
}

// Cathedral: a long nave under a steep gable facing the street, a transept, twin spires and a rose window.
const cathedral: CivicBuilder = (m, lot) => {
  const { x, z, front, width, depth, y, seed } = lot;
  forecourt(m, lot, "#d6cdb6");
  const nw = width * .4, nd = depth * .84, h = 4.4, wall = "#d9cfb7";
  m.box(x, y, z, nw, h, nd, wall);
  streetGable(m, x, y + h, z, nw + .2, 2.4, nd + .1, "#5d6e74", wall);
  m.box(x, y, z - front * nd * .18, width * .82, h * .85, nd * .24, wall);
  m.roof(x, y + h * .85, z - front * nd * .18, width * .84, 1.9, nd * .26, "#5d6e74", wall);
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++)
    m.box(x + s * (nw / 2 + .03), y + 1.2, z - nd / 2 + nd * (i + .5) / 4, .05, 2.4, .42, illuminated("#7c6aa8", (i + seed) % 3 === 0));
  const fz = faceOf(lot, nd);
  disc(m, x, y + h - .2, fz + front * .07, .85, "#c9b98f", 16);
  disc(m, x, y + h - .2, fz + front * .09, .7, illuminated("#8a6fb0"), 16);
  m.box(x, y, fz + front * .04, 1.1, 2.1, .1, "#5d4c3c");
  pyramid(m, x, y + 2.1, fz + front * .06, 1.3, .1, .6, "#c9b98f");
  for (const s of [-1, 1]) {
    const sx = x + s * (nw / 2 + .55), sz = fz - front * .6, th = h + 3.6;
    m.box(sx, y, sz, 1.2, th, 1.2, "#d2c7ad");
    for (let k = 0; k < 3; k++) m.box(sx, y + 2 + k * 1.9, sz + front * .61, .3, .9, .04, illuminated(dark, k === 1));
    m.box(sx, y + th, sz, 1.4, .2, 1.4, "#c9b98f");
    pyramid(m, sx, y + th + .2, sz, 1.2, 1.2, 3.6, "#5d6e74");
  }
  return built(x, y + h + 7.4, fz - front * .6, .2);
};

// Opera house: a glazed foyer under sweeping shell roofs, the auditorium behind it and a tall fly tower.
const operaHouse: CivicBuilder = (m, lot) => {
  const { x, z, front, width, depth, y, seed } = lot;
  forecourt(m, lot, "#ddd3bb");
  const fd = depth * .3, fzc = z + front * depth * .22, hz = z - front * depth * .14;
  m.box(x, y, hz, width * .76, 4.6, depth * .46, "#e8dcc2");
  m.box(x, y + 4.6, hz, width * .8, .25, depth * .5, "#c9b48d");
  m.box(x, y, hz - front * depth * .08, width * .38, 7.6, depth * .3, "#d7c8a6");
  m.box(x, y + 7.6, hz - front * depth * .08, width * .4, .2, depth * .32, "#c9b48d");
  m.box(x, y, fzc, width * .84, 3, fd, illuminated(glass, seed % 2 === 0));
  for (let i = 0; i <= 8; i++) m.box(x - width * .42 + width * .84 * i / 8, y, faceOf(lot, fd, fzc) + front * .02, .1, 3, .06, "#e9ece4");
  m.box(x, y + 1.45, faceOf(lot, fd, fzc) + front * .02, width * .84, .1, .06, "#e9ece4");
  const shells = 3;
  for (let i = 0; i < shells; i++) {
    const cx = x - width * .3 + i * width * .3, sw = width * .32, back = fzc - front * fd * .7, edge = fzc + front * (fd / 2 + .5);
    const peak = y + 5.2 - Math.abs(i - 1) * .9, low = y + 3;
    const l: [number, number, number] = [cx - sw / 2, low, edge], r: [number, number, number] = [cx + sw / 2, low, edge];
    const top: [number, number, number] = [cx, peak, back], bl: [number, number, number] = [cx - sw / 2, low, back];
    const br: [number, number, number] = [cx + sw / 2, low, back];
    m.face([l, top, bl], white, .82);
    m.face([r, br, top], white, .95);
    m.face([l, r, top], "#f3f1e8", 1);
  }
  entrance(m, x, y, faceOf(lot, fd, fzc), front, 2.4, 1.9, "#8b3b3b");
  for (const s of [-1, 1]) pole(m, x + s * width * .44, y, z + front * depth * .46, 2.6, "#8b3b3b");
  return built(x, y + 7.8, hz, .3);
};

// Arena: an oval bowl of two arcaded tiers under a shallow dome, with a lit portal on the street side.
const arenaDome: CivicBuilder = (m, lot) => {
  const { x, z, front, width, depth, y } = lot;
  forecourt(m, lot, "#cfc6b0");
  const rx = width * .46, rz = depth * .44, h = 4.2;
  ovalWall(m, x, y, z, rx, rz, h, "#c6ccc7", 24, illuminated("#56707a"), 2);
  m.oval(x, y + h, z, rx + .15, rz + .15, "#e4e6df", 24);
  ovalDome(m, x, y + h, z, rx, rz, 1.6, "#9fb7bd", 24);
  m.oval(x, y + h + 1.62, z, rx * .2, rz * .2, illuminated("#d9ecef"), 12);
  const fz = z + front * rz;
  m.box(x, y, fz, 2.6, 3.2, 1.2, "#e4e6df");
  m.box(x, y + .05, fz + front * .58, 1.8, 2.4, .06, illuminated("#a9cfd4"));
  m.box(x, y + 3.2, fz, 3, .3, 1.4, "#3f6f9a");
  for (const s of [-1, 1]) pole(m, x + s * 2.2, y, fz + front * .9, 3.4, s > 0 ? "#c8574a" : "#3f6f9a");
  return built(x, y + h + 1.62, z, .4);
};

// Spa: a low green-glass pavilion beside outdoor pools, with loungers and a slim white tower of rooms.
const spaTower: CivicBuilder = (m, lot) => {
  const { x, z, front, width, depth, y, seed } = lot;
  forecourt(m, lot, "#e1d8c2");
  const pw = width * .58, pd = depth * .5, px = x - width * .18, pz = z - front * depth * .12;
  m.box(px, y, pz, pw, 2, pd, illuminated(greenGlass, seed % 2 === 1));
  for (let i = 0; i <= 6; i++) m.box(px - pw / 2 + pw * i / 6, y, faceOf(lot, pd, pz) + front * .02, .08, 2, .05, white);
  m.box(px, y + 2, pz, pw + .5, .16, pd + .5, white);
  const wz = z + front * depth * .32;
  m.ground(px, wz, pw * .9, depth * .26, y + .05, "#e9ece4");
  m.ground(px, wz, pw * .8, depth * .18, y + .058, "#79c6cf");
  m.oval(x + width * .3, y + .058, wz, .9, .7, "#79c6cf", 12);
  for (let i = 0; i < 3; i++) {
    const lx = px - pw * .3 + i * pw * .3;
    m.box(lx, y + .05, wz - front * depth * .17, .5, .14, 1, "#efe7d4");
    m.box(lx, y, wz - front * depth * .17 + .6, .05, 1.6, .05, "#c9c6b8");
    m.box(lx, y + 1.6, wz - front * depth * .17 + .6, 1.1, .06, 1.1, i % 2 ? "#e6a66b" : "#7fb3b7");
  }
  const tx = x + width * .3, tz = z - front * depth * .18;
  const top = glassTower(m, tx, y, tz, width * .26, depth * .34, floorsOf(lot, 5, 9), white, "#9fc6cc", seed, 1.45);
  m.box(tx, top, tz, width * .16, .7, depth * .2, "#d0dad3");
  entrance(m, px, y, faceOf(lot, pd, pz), front, 1.4, 1.5, "#70a99a");
  return built(tx, top + .7, tz, .3);
};

// Art museum: two stone wings with banners around a glass atrium cube, on steps, a sculpture out front.
const museumAtrium: CivicBuilder = (m, lot) => {
  const { x, z, front, width, depth, y } = lot;
  forecourt(m, lot, "#ddd5bf");
  const ww = width * .32, wd = depth * .68, h = 3.6;
  for (const s of [-1, 1]) {
    const wx = x + s * width * .31;
    m.box(wx, y, z, ww, h, wd, sand);
    m.box(wx, y + h, z, ww + .2, .3, wd + .2, "#d9b47e");
    for (let i = 0; i < 2; i++) m.box(wx - ww * .2 + i * ww * .4, y + 1.1, faceOf(lot, wd) + front * .05, .5, 2, .05, i ? "#c8574a" : "#3f6f9a");
  }
  const aw = width * .32, ad = depth * .5, ah = 4.6;
  m.box(x, y, z, aw, ah, ad, illuminated(glass));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.box(x + sx * aw / 2, y, z + sz * ad / 2, .14, ah, .14, white);
  for (let k = 1; k < 4; k++) m.box(x, y + k * ah / 4, faceOf(lot, ad) + front * .02, aw, .06, .05, white);
  m.box(x, y + ah, z, aw + .2, .14, ad + .2, white);
  const fz = faceOf(lot, ad);
  for (let i = 0; i < 3; i++) m.box(x, y + i * .12, fz + front * (.5 - i * .15), aw + .6 - i * .2, .12, .5, "#e3dcc6");
  m.box(x, y + .36, fz + front * .03, 1.2, 1.6, .06, "#436e74");
  const sz = z + front * depth * .42;
  m.box(x + width * .3, y, sz, .7, .6, .7, "#cfc3a6");
  m.crown(x + width * .3, y + .6, sz, .35, 1.1, "#b77f4f");
  return built(x, y + ah + .14, z, .4);
};

// Central library: floors stacked like books, each one shifted and coloured, with a planted reading terrace.
const libraryTower: CivicBuilder = (m, lot) => {
  const { x, z, front, width, depth, y, seed } = lot;
  forecourt(m, lot, "#dad1ba");
  const spines = ["#c8574a", "#3f6f9a", "#d6b35a", "#5f8f6f", "#8a6fb0", "#c98a5c"];
  const base = width * .82, bd = depth * .62;
  m.box(x, y, z, base, 2, bd, sand);
  entrance(m, x, y, faceOf(lot, bd), front, 2, 1.5, dark);
  const floors = floorsOf(lot, 4, 8);
  let yy = y + 2;
  for (let f = 0; f < floors; f++) {
    const w = base * (.62 - (f % 3) * .06), d = bd * (.8 - (f % 2) * .1), dx = ((f * 7 + seed) % 5 - 2) * .25;
    const color = spines[(f + seed) % spines.length] ?? sand;
    m.box(x + dx, yy, z - front * .3, w, storey, d, color);
    for (const s of [-1, 1]) m.box(x + dx, yy + .3, z - front * .3 + s * (d / 2 + .03), w - .4, storey - .6, .05,
      illuminated("#f1e3b4", (f + seed + s) % 3 === 0));
    m.box(x + dx, yy + storey - .14, z - front * .3, w + .15, .1, d + .15, "#f2ead6");
    yy += storey;
  }
  const tz = z + front * (bd / 2 - .5);
  m.box(x, y + 2, tz, base, .12, 1, "#f2ead6");
  for (let i = 0; i < 4; i++) plantedTree(m, x - base * .4 + i * base * .27, y + 2.12, tz, .7);
  m.box(x, y + 2.12, tz + front * .48, base, .5, .04, "#c9c6b8");
  seat(m, x + .6, y + 2.12, tz - front * .1);
  return built(x, yy, z - front * .3, .3);
};

export const metropolisCultureModels = {
  cathedral, "opera-house": operaHouse, "arena-dome": arenaDome, "spa-tower": spaTower,
  "museum-atrium": museumAtrium, "library-tower": libraryTower,
} as const satisfies Record<string, CivicBuilder>;

