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
const DOWN = [260, 100, 42], STONES = { capital: { down: DOWN, wide: 768 }, griffin: { down: DOWN, wide: 768 }, dolphin: { down: DOWN, wide: 512 }, scroll: { down: DOWN, wide: 512 }, panel: { down: [330, 130, 40], wide: 640 } };
const STEEP = 1.6, parts = [], stones = {};
let offset = 0, units = [];
/** @param {Buffer} part */
const lay = (part) => { const at = [offset, part.length]; parts.push(part); offset += part.length; return at; };
for (const [name, { down, wide }] of Object.entries(STONES)) {
  const file = join(folder, name + ".png");
  if (!existsSync(join(folder, name + ".raw"))) { console.log("no", name); continue; }
  const table = JSON.parse(readFileSync(join(folder, name + ".json"), "utf8")), shapes = gzipSync(readFileSync(join(folder, name + ".raw")), { level: 9 });
  units = table.units;
  stones[name] = { down, shapes: lay(shapes), levels: table.levels };
  if (!existsSync(file)) { console.log(name, shapes.length); continue; }
  const { data } = await sharp(file).resize(wide, wide).removeAlpha().raw().toBuffer({ resolveWithObject: true }), grey = Buffer.alloc(wide * wide * 2);
  // Rows are turned over: a texture's first row lies at the foot of the map.
  for (let y = 0; y < wide; y++) for (let x = 0; x < wide; x++) {
    const i = ((wide - 1 - y) * wide + x) * 3, n = [0, 1, 2].map((k) => data[i + k] / 127.5 - 1), up = Math.max(n[2], .2);
    for (const k of [0, 1]) grey[(y * 2 + k) * wide + x] = Math.round(128 + 127 * Math.max(-1, Math.min(1, n[k] / up / STEEP)));
  }
  const picture = await sharp(grey, { raw: { width: wide * 2, height: wide, channels: 1 } }).avif({ quality: 40, effort: 6, chromaSubsampling: "4:2:0" }).toBuffer();
  Object.assign(stones[name], { map: lay(picture), steep: STEEP });
  console.log(name, shapes.length, "map", picture.length);
}
const head = Buffer.from(JSON.stringify({ units, stones })), size = Buffer.alloc(4);
size.writeUInt32LE(head.length);
writeFileSync(out, Buffer.concat([size, head, ...parts]));
console.log("all", 4 + head.length + offset);
