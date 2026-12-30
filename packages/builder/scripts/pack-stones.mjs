// Lays the carved stones of the Colosseum in one file: the shapes that blender/build_colosseum_stones.py writes, and the map
// of each stone's fine cuts as one small picture, its slopes across and up side by side in grey.
// @ts-check
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
// sharp comes with the website, not with the builder.
const { default: sharp } = await import(process.env["SHARP"] ?? "sharp");

const [folder, out] = process.argv.slice(2);
if (!folder || !out) throw new Error("usage: node scripts/pack-stones.mjs <folder of the shapes and maps> <out.bin>");
/** Down to how many pixels of a stone's own size its levels are drawn, how wide its map is and how steep its cuts may be. */
const DOWN = [260, 100, 42], STONES = { capital: { down: DOWN, wide: 704 }, griffin: { down: DOWN, wide: 640 }, dolphin: { down: DOWN, wide: 512 }, scroll: { down: DOWN, wide: 448 }, panel: { down: [170, 80, 30], wide: 576 } };
/** @typedef {[offset: number, bytes: number]} Place
 * @typedef {[offset: number, count: number, triangles: number, turns: number[], both: number, has: number]} Unit
 * @typedef {{ down: number[], shapes: Place, levels: Unit[][], map?: Place, steep?: number }} Stone */
const STEEP = 1.6;
/** @type {Buffer[]} */
const parts = [];
/** @type {Record<string, Stone>} */
const stones = {};
/** @type {number[]} */
let units = [];
let offset = 0;
/** @param {Buffer} part @returns {Place} */
const lay = (part) => { parts.push(part); offset += part.length; return [offset - part.length, part.length]; };
/** Thinning a shape draws the shade of a small hollow over the large faces that remain. Gives every level the light of the
 * finest: its shade grows thinner in one measure until both see as much of the sky.
 * @param {Buffer} raw @param {Unit[][]} levels @param {number} full the number that stands for open sky */
function evenLight(raw, levels, full) {
  const read = (/** @type {number} */ at, /** @type {number} */ count, /** @type {number} */ i) => ((raw[at + i] ?? 0) | (raw[at + count + i] ?? 0) << 8) << 16 >> 16;
  const parts = levels.map((level) => level.map(([offset, count, triangles, turns, both, has]) => {
    const cells = count * (has ? 9 : 7), tops = offset + cells * 2;
    const column = (/** @type {number} */ c) => { let sum = 0; return Int32Array.from({ length: count }, (_, i) => (sum += read(offset, cells, c * count + i))); };
    const x = column(0), y = column(1), z = column(2), light = column(6);
    let high = 0, area = 0, shade = 0;
    const corner = (/** @type {number} */ i) => { const k = high - read(tops, triangles * 3, i); high = Math.max(high, k + 1); return { x: x[k] ?? 0, y: y[k] ?? 0, z: z[k] ?? 0, light: light[k] ?? full }; };
    for (let i = 0; i < triangles * 3; i += 3) {
      const a = corner(i), b = corner(i + 1), c = corner(i + 2), ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
      const size = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) * turns.length * (1 + both);
      area += size; shade += size * (1 - (a.light + b.light + c.light) / 3 / full);
    }
    return { offset, count, cells, light, area, shade };
  }));
  const shades = parts.map((level) => level.reduce((n, p) => n + p.shade, 0) / (level.reduce((n, p) => n + p.area, 0) || 1));
  parts.forEach((level, k) => {
    const share = Math.min(1, (shades[0] ?? 0) / (shades[k] || 1));
    if (share < 1) for (const { offset, count, cells, light } of level) light.reduce((before, v, i) => {
      const now = Math.round(full - (full - v) * share), step = now - before, at = offset + 6 * count + i;
      raw[at] = step & 255; raw[at + cells] = step >> 8 & 255;
      return now;
    }, 0);
  });
  return shades;
}
for (const [name, { down, wide }] of Object.entries(STONES)) {
  const file = join(folder, name + ".png");
  if (!existsSync(join(folder, name + ".raw"))) { console.log("no", name); continue; }
  const table = JSON.parse(readFileSync(join(folder, name + ".json"), "utf8")), raw = readFileSync(join(folder, name + ".raw"));
  console.log(name, "shade of its levels before", evenLight(raw, table.levels, table.units[2]).map((v) => v.toFixed(2)).join(" "));
  const shapes = gzipSync(raw, { level: 9 });
  units = table.units;
  /** @type {Stone} */
  const stone = { down, shapes: lay(shapes), levels: table.levels };
  stones[name] = stone;
  if (!existsSync(file)) { console.log(name, shapes.length); continue; }
  const { data } = await sharp(file).resize(wide, wide).removeAlpha().raw().toBuffer({ resolveWithObject: true }), grey = Buffer.alloc(wide * wide * 2);
  // Rows are turned over: a texture's first row lies at the foot of the map.
  for (let y = 0; y < wide; y++) for (let x = 0; x < wide; x++) {
    const i = ((wide - 1 - y) * wide + x) * 3, slope = (/** @type {number} */ k) => (data[i + k] ?? 128) / 127.5 - 1, up = Math.max(slope(2), .2);
    for (const k of [0, 1]) grey[(y * 2 + k) * wide + x] = Math.round(128 + 127 * Math.max(-1, Math.min(1, slope(k) / up / STEEP)));
  }
  const picture = await sharp(grey, { raw: { width: wide * 2, height: wide, channels: 1 } }).avif({ quality: 40, effort: 6, chromaSubsampling: "4:2:0" }).toBuffer();
  Object.assign(stone, { map: lay(picture), steep: STEEP });
  console.log(name, shapes.length, "map", picture.length);
}
const head = Buffer.from(JSON.stringify({ units, stones })), size = Buffer.alloc(4);
size.writeUInt32LE(head.length);
writeFileSync(out, Buffer.concat([size, head, ...parts]));
console.log("all", 4 + head.length + offset);
