// A modern town's places of worship, culture and leisure: temple, playhouse, stadium, bath house, museum, library
// and the town square. One builder per model id.
import { illuminated } from "../../../shared/layout/city-solids.ts";
import { colonnade, dome, door, drum, flag, ovalWall, planters, plinth, sideWindows, streetGable, terraces, windowRow } from "./civic-parts.ts";
import type { CivicBuilder, CivicBuilt } from "./civic-parts.ts";

const frame = "#eee0bd", glass = "#617e83", leaf = "#75a889";
const built = (x: number, top: number, z: number, lift = .5): CivicBuilt => ({ top, anchor: [x, top + lift, z] });

// Temple: a gabled nave facing the street with a rose window and a spire on its street end.
const spireTemple: CivicBuilder = (m, lot) => {
  const { x, z, front, width, depth } = lot, w = width * .5, d = depth * .86;
  const y = plinth(m, lot, w + .5, d + .3, 2, "#d6ccb6");
  m.box(x, y, z, w, 2.4, d, "#eee3cb");
  streetGable(m, x, y + 2.4, z, w + .2, 1.5, d + .1, "#7e5c4f", "#eee3cb");
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++)
    m.box(x + s * (w / 2 + .02), y + .7, z - d / 3 + i * d / 3, .05, 1.2, .4, illuminated("#c7a35f", i === 1));
  const faceZ = z + front * (d / 2 + .02);
  door(m, x, y, faceZ, front, .7, 1.2, "#6a4a3a", "#c9b48d");
  m.face(Array.from({ length: 10 }, (_, i): [number, number, number] => [x + .38 * Math.cos(i * Math.PI / 5), y + 1.9 + .38 * Math.sin(i * Math.PI / 5), faceZ + front * .03]), illuminated("#c7a35f"));
  const sz = z + front * (d / 2 - .55);
  m.box(x, y + 3.9, sz, .9, 1.3, .9, "#eee3cb");
  m.crown(x, y + 5.2, sz, .55, 2.4, "#6f7f86");
  m.box(x, y + 7.55, sz, .05, .45, .05, "#c7a35f");
  planters(m, x, z + front * (d / 2 + 1.2), w + 2, 2, lot.y, leaf);
  return built(x, y + 8, z, .2);
};

// Playhouse: a tall fly tower behind a lit marquee and a row of poster frames.
const playhouse: CivicBuilder = (m, lot) => {
  const { x, z, front, width, depth, seed } = lot, w = width * .82, d = depth * .74, y = lot.y;
  m.box(x, y, z, w, 2.6, d, "#9c5d58");
  m.box(x, y + 2.6, z - front * d * .15, w * .6, 1.6, d * .6, "#8a514d");
  m.box(x, y + 4.2, z - front * d * .15, w * .62, .14, d * .62, "#e0c9a2");
  const faceZ = z + front * (d / 2 + .02);
  windowRow(m, x, faceZ, front, y + 1.7, w - .8, 4, frame, "#e8c773", seed);
  door(m, x, y, faceZ, front, 1.6, 1.05, "#4f3434", "#e0c9a2");
  m.box(x, y + 1.15, faceZ + front * .45, w * .7, .38, .9, "#e9d3a3");
  m.box(x, y + 1.2, faceZ + front * .91, w * .66, .28, .03, illuminated("#ffd87a"));
  for (let i = 0; i < 9; i++) m.box(x - w * .32 + i * w * .08, y + 1.55, faceZ + front * .9, .07, .07, .07, illuminated("#fff1b7"));
  for (const s of [-1, 1]) m.box(x + s * (w / 2 - .4), y + .3, faceZ + front * .03, .5, .75, .04, illuminated(s > 0 ? "#d66e5d" : "#5d8ad6"));
  return built(x, y + 4.34, z, .4);
};

// Stadium: an oval bowl of stands around a green pitch, with floodlight masts.
const stadiumBowl: CivicBuilder = (m, lot) => {
  const { x, z, front, width, depth } = lot, rx = width * .48, rz = depth * .5, y = lot.y, h = 1.6;
  ovalWall(m, x, y, z, rx, rz, h, "#c9cbc3", 18, "#8f9b9d", 1);
  terraces(m, x, y + .2, z, rx * .98, rz * .98, 4, y + h, "#bcc4c6", "#6aa86f", 18);
  m.ground(x, z, rx * .7, rz * .55, y + .25, "#78b77a");
  m.ground(x, z, .04, rz * .5, y + .26, "#eef3e4");
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    m.box(x + sx * rx * .75, y, z + sz * rz * .7, .1, 3.2, .1, "#9aa3a2");
    m.box(x + sx * rx * .75, y + 3.2, z + sz * rz * .7, .5, .3, .12, illuminated("#fff4c8"));
  }
  door(m, x, y, z + front * (rz + .02), front, 1, .9, "#55606a", "#c9cbc3");
  flag(m, x, y + h, z - front * rz * .9, 1.4, "#3b7bc8");
  return built(x, y + 3.5, z, .2);
};

// Bath house: a rounded hall with a dome, steam vents and a pool terrace at the side.
const bathhouse: CivicBuilder = (m, lot) => {
  const { x, z, front, width, depth, seed } = lot, w = width * .58, d = depth * .7, y = lot.y;
  const hx = x - width * .12;
  m.box(hx, y, z, w, 2.1, d, "#d9e3df");
  windowRow(m, hx, z + front * (d / 2 + .02), front, y + .6, w - .6, 3, frame, "#7aa6ad", seed, .7, .9);
  sideWindows(m, hx, z, w, d, y + .6, 2, frame, "#7aa6ad", seed);
  drum(m, hx, y + 2.1, z, d * .32, .4, "#c8d6d2", 12);
  dome(m, hx, y + 2.5, z, d * .32, "#8fb6b8", d * .3, 12);
  door(m, hx, y, z + front * (d / 2 + .02), front, .9, 1.1, "#4f6f72", "#c8d6d2");
  const px = x + width * .34;
  m.box(px, y, z, width * .3, .2, d, "#e8e2d2");
  m.ground(px, z, width * .24, d - .5, y + .21, "#6fb4c2");
  for (const s of [-1, 1]) m.box(px + s * width * .13, y + .2, z - front * d * .3, .5, .12, .3, "#d4ccb8");
  m.box(hx + w * .3, y + 2.1, z - front * d * .2, .25, .9, .25, "#b7c4c0");
  return built(hx, y + 2.5 + d * .3, z, .3);
};

// Museum: a stone gallery with a columned porch and a glass cube lantern.
const galleryMuseum: CivicBuilder = (m, lot) => {
  const { x, z, front, width, depth } = lot, w = width * .9, d = depth * .72;
  const y = plinth(m, lot, w + .3, d + .3, 2, "#d8d0bc");
  m.box(x, y, z, w, 2.5, d, "#e8dfcc");
  for (const s of [-1, 1]) m.box(x + s * w * .32, y + .9, z + front * (d / 2 + .02), w * .22, .5, .05, "#c2b79e");
  const pz = z + front * (d / 2 + .45);
  colonnade(m, x - 1.2, x + 1.2, pz, y, 2.3, 4, "#f5efe1", "#d8d0bc", .22);
  m.box(x, y + 2.3, z + front * (d / 2 + .2), 2.9, .25, 1, "#ddd3bc");
  door(m, x, y, z + front * (d / 2 + .02), front, 1, 1.4, "#665a4b", "#d8d0bc");
  m.box(x, y + 2.5, z, w * .4, 1.1, d * .5, illuminated("#a9cdd3", false));
  m.box(x, y + 3.6, z, w * .42, .1, d * .52, "#f1ece0");
  m.box(x + w * .42, lot.y, z + front * (d / 2 + 1.1), .5, .5, .5, "#a86a4e");
  m.crown(x + w * .42, lot.y + .5, z + front * (d / 2 + 1.1), .25, .6, "#b78c5c");
  return built(x, y + 3.7, z, .4);
};

// Library: a long reading hall with tall arched windows, a small dome and benches out front.
const readingLibrary: CivicBuilder = (m, lot) => {
  const { x, z, front, width, depth, seed } = lot, w = width * .88, d = depth * .7;
  const y = plinth(m, lot, w + .3, d + .3, 2, "#d3c7ad");
  m.box(x, y, z, w, 2.7, d, "#cf9e7c");
  const faceZ = z + front * (d / 2 + .02);
  windowRow(m, x, faceZ, front, y + .55, w - .8, 6, frame, glass, seed, .42, 1.6);
  m.box(x, y + 2.7, z, w + .2, .2, d + .2, "#e9d6b4");
  m.roof(x, y + 2.9, z, w + .1, .6, d + .1, "#7b8f79", "#cf9e7c", .5);
  drum(m, x, y + 3.2, z, .7, .35, "#e9d6b4", 10);
  dome(m, x, y + 3.55, z, .7, "#7b8f79", .6, 10);
  door(m, x, y, faceZ + front * .02, front, .9, 1.4, "#5d4b3a", "#e9d6b4");
  for (const s of [-1, 1]) m.box(x + s * 1.6, lot.y, z + front * (d / 2 + 1.1), 1, .3, .3, "#bf9264");
  return built(x, y + 4.15, z, .3);
};

// Town square: a paved square with a fountain, trees, benches, a band kiosk and a flagpole.
const townSquare: CivicBuilder = (m, lot) => {
  const { x, z, front, width, depth } = lot, y = lot.y;
  m.box(x, y, z, width, .12, depth, "#d9cfb6");
  m.ground(x, z, width - .6, depth - .6, y + .125, "#e3d9c1");
  m.ground(x, z, width - .6, .5, y + .13, "#cdbfa2");
  m.ground(x, z, .5, depth - .6, y + .13, "#cdbfa2");
  drum(m, x, y + .12, z, .9, .35, "#d2c7ae", 12);
  m.oval(x, y + .4, z, .78, .78, "#79b6bb", 12);
  drum(m, x, y + .4, z, .15, .7, "#d2c7ae", 6);
  m.oval(x, y + 1.1, z, .35, .35, "#d2c7ae", 8);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    m.box(x + sx * width * .36, y + .12, z + sz * depth * .3, .2, .9, .2, "#8f7759");
    m.crown(x + sx * width * .36, y + .7, z + sz * depth * .3, .8, 1.6, leaf);
  }
  const kx = x - width * .3, kz = z - front * depth * .05;
  drum(m, kx, y + .12, kz, .55, .3, "#e6d9bb", 8);
  for (let i = 0; i < 6; i++) m.box(kx + .45 * Math.cos(i * Math.PI / 3), y + .42, kz + .45 * Math.sin(i * Math.PI / 3), .07, 1, .07, "#f2ead6");
  m.crown(kx, y + 1.42, kz, .65, .7, "#b76b50");
  for (const s of [-1, 1]) m.box(x + s * 1.4, y + .12, z + front * depth * .32, .9, .28, .3, "#bf9264");
  flag(m, x + width * .3, y + .12, z - front * depth * .1, 3, "#c8574a");
  return built(x, y + 3.1, z, .2);
};

export const townCultureModels = {
  "spire-temple": spireTemple, playhouse, "stadium-bowl": stadiumBowl, bathhouse, "gallery-museum": galleryMuseum,
  "reading-library": readingLibrary, "town-square": townSquare,
} as const satisfies Record<string, CivicBuilder>;
