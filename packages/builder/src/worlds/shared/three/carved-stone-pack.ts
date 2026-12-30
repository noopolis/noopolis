// Reads a file of carved stones (blender/stone_sculpt.py): a list in front (JSON), the zipped shapes and a small picture of
// the fine cuts of each stone. A shape is stored as units, each once however often it stands round the stone: corner numbers
// one kind after the other, each as its change from the corner before, first all low bytes and then all high ones.
import type { StoneArrays } from "./carved-stone-mesh.ts";
import type { CarvedModel } from "./carved-stone.ts";
import { unzip } from "./library/pack.ts";

/** Where its numbers start, corners, triangles, the turns it stands at, 1 if each also stands mirrored, 1 if it has a place on the picture. */
type Unit = readonly [offset: number, corners: number, triangles: number, turns: readonly number[], both: 0 | 1, mapped: 0 | 1];
type Part = readonly [offset: number, bytes: number];
/** `units`: whole numbers to a metre, to the length of a normal, to full light and across the picture. */
type Units = readonly [place: number, normal: number, light: number, map: number];
interface List { readonly units: Units; readonly stones: Readonly<Record<string, { readonly down: readonly number[]; readonly shapes: Part; readonly levels: readonly (readonly Unit[])[]; readonly map?: Part; readonly steep?: number }>> }

export async function openStonePack(bytes: Uint8Array): Promise<Record<string, CarvedModel>> {
  const length = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true), list = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + length))) as List;
  const part = ([offset, size]: Part): Uint8Array => bytes.subarray(4 + length + offset, 4 + length + offset + size);
  return Object.fromEntries(await Promise.all(Object.entries(list.stones).map(async ([name, { down, shapes, levels, map, steep = 1 }]): Promise<[string, CarvedModel]> => {
    // Node has no pictures to decode; there a stone is its shape alone.
    const [raw, picture] = await Promise.all([unzip(part(shapes)), map && typeof createImageBitmap === "function" ? createImageBitmap(new Blob([part(map) as Uint8Array<ArrayBuffer>], { type: "image/avif" }), { colorSpaceConversion: "none", premultiplyAlpha: "none" }) : undefined]), body = new Uint8Array(raw);
    return [name, { levels: levels.map((units, k) => ({ arrays: layStone(body, units, list.units), down: down[k] ?? 0 })), ...(picture && { map: { picture, depth: steep } }) }];
  })));
}

/** Low bytes first, then the high ones. */
const joined = (body: Uint8Array, at: number, count: number): Int16Array => { const out = new Int16Array(count); for (let i = 0; i < count; i++) out[i] = body[at + i]! | body[at + count + i]! << 8; return out; };

function layStone(body: Uint8Array, units: readonly Unit[], [scale, turnScale, lightScale, mapScale]: Units): StoneArrays {
  const copies = units.reduce((n, [, , , turns, both]) => n + turns.length * (1 + both), 0), corners = units.reduce((n, [, c, , turns, both]) => n + c * turns.length * (1 + both), 0), edges = units.reduce((n, [, , t, turns, both]) => n + t * 3 * turns.length * (1 + both), 0), mapped = units.some((unit) => unit[5]);
  const position = new Float32Array(corners * 3), normal = new Int8Array(corners * 4), look = new Uint8Array(corners * 4), uv = mapped ? new Uint16Array(corners * 2) : undefined, index = corners < 65536 ? new Uint16Array(edges) : new Uint32Array(edges);
  if (!copies) return { position, normal, look, uv, index };
  let first = 0, edge = 0;
  for (const [offset, count, triangles, turns, both, has] of units) {
    const columns = has ? 9 : 7, table = joined(body, offset, count * columns), tops = joined(body, offset + count * columns * 2, triangles * 3), own = new Uint32Array(triangles * 3);
    for (let c = 0; c < columns; c++) for (let i = 1; i < count; i++) table[c * count + i]! += table[c * count + i - 1]!;
    for (let i = 0, high = 0; i < own.length; i++) { own[i] = high - tops[i]!; high = Math.max(high, own[i]! + 1); }
    const at = (c: number, i: number): number => table[c * count + i]!;
    for (const turn of turns) for (const side of both ? [1, -1] : [1]) {
      const cos = Math.cos(turn), sin = Math.sin(turn);
      for (let i = 0; i < count; i++) {
        const k = first + i, x = at(0, i) * side, y = at(1, i), nx = at(3, i) * side / turnScale * 127, ny = at(4, i) / turnScale * 127;
        // The maker's z is up and its front looks to -y; here y is up and the front looks to z.
        position.set([(x * cos - y * sin) / scale, at(2, i) / scale, -(x * sin + y * cos) / scale], k * 3);
        normal.set([nx * cos - ny * sin, at(5, i) / turnScale * 127, -(nx * sin + ny * cos)].map(Math.round), k * 4);
        look[k * 4 + 1] = Math.round(at(6, i) / lightScale * 255); look[k * 4 + 2] = 90;
        if (uv && has) uv.set([at(7, i), at(8, i)].map((v) => Math.round(v / mapScale * 65535)), k * 2);
      }
      for (let i = 0; i < own.length; i += 3) index.set(side > 0 ? [own[i]! + first, own[i + 1]! + first, own[i + 2]! + first] : [own[i]! + first, own[i + 2]! + first, own[i + 1]! + first], edge + i);
      first += count; edge += own.length;
    }
  }
  return { position, normal, look, uv, index };
}
