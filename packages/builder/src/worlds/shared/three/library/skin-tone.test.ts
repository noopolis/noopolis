import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInThisContext } from "node:vm";
import { beforeAll, expect, it } from "vitest";
import { loadPeopleFile } from "./files-node.ts";
import { cornerOf, readNear, readPeople, type PeopleData } from "./pack.ts";

interface Opened { getWidth(): number; getHeight(): number; startTranscoding(): number; getImageTranscodedSizeInBytes(...of: number[]): number; transcodeImage(to: Uint8Array, ...of: number[]): number; close(): void; delete(): void }
interface Decoder { initializeBasis(): void; KTX2File: new (bytes: Uint8Array) => Opened }
interface Picture { readonly at: (u: number, v: number) => readonly [number, number, number, number] }
let decoder: Decoder, romans: PeopleData, picture: Picture, zones: Picture;
/** The finest step of a picture as plain colours. */
function open(bytes: Uint8Array): Picture {
  const file = new decoder.KTX2File(bytes), wide = file.getWidth(), high = file.getHeight(), RGBA = 13;
  file.startTranscoding();
  const out = new Uint8Array(file.getImageTranscodedSizeInBytes(0, 0, 0, RGBA));
  expect(file.transcodeImage(out, 0, 0, 0, RGBA, 0, -1, -1)).toBeTruthy();
  file.close(); file.delete();
  return { at: (u, v) => { const i = (Math.min(high - 1, Math.floor(v * high)) * wide + Math.min(wide - 1, Math.floor(u * wide))) * 4; return [out[i]!, out[i + 1]!, out[i + 2]!, out[i + 3]!]; } };
}
beforeAll(async () => {
  const require = createRequire(import.meta.url), file = (end: string): string => require.resolve(`three/examples/jsm/libs/basis/basis_transcoder.${end}`);
  const make = runInThisContext(`(require, __dirname) => { ${readFileSync(file("js"), "utf8")}\nreturn BASIS; }`) as (...of: unknown[]) => (with_: object) => Promise<Decoder>;
  decoder = await make(require, "")({ wasmBinary: readFileSync(file("wasm")) });
  decoder.initializeBasis();
  romans = await readPeople((await loadPeopleFile("romans"))!);
  picture = open(romans.picture); zones = open(romans.zones);
});

type Three = readonly [number, number, number];
interface Spot { readonly place: Three; readonly u: number; readonly v: number }
const skinOf = (alpha: number): number => Math.max(0, alpha / 255 * 2 - 1);
const line = (c: number): number => c <= 10 ? c / 3295 : ((c / 255 + .055) / 1.055) ** 2.4;
/** How light a colour looks, 0 to 100. */
const light = ([r, g, b]: readonly number[]): number => 116 * Math.cbrt(.2126 * line(r!) + .7152 * line(g!) + .0722 * line(b!)) - 16;
const middle = (list: number[]): number => list.sort((a, b) => a - b)[list.length >> 1]!;
/** The bones of both arms with their hands: long cloth hangs on other bones than short clothes. */
const armsOf = (id: string): (bone: number) => boolean => {
  const [left, right, count] = /toga|palla/.test(id) ? [8, 29, 18] : [10, 36, 20];
  return (bone) => bone >= left && bone < left + count || bone >= right && bone < right + count;
};
const INSIDE = [[1 / 3, 1 / 3, 1 / 3], [.6, .2, .2], [.2, .6, .2], [.2, .2, .6]] as const, RIM = [[.96, .02, .02], [.02, .96, .02], [.02, .02, .96], [.49, .49, .02], [.49, .02, .49], [.02, .49, .49]] as const;
/** Points inside the triangles whose corners all pass. */
function spots(count: number, corner: (i: number) => Spot, passes: (i: number) => boolean, points: readonly Three[] = INSIDE): Spot[] {
  const out: Spot[] = [];
  for (let t = 0; t < count; t += 3) {
    if (![t, t + 1, t + 2].every(passes)) continue;
    const [a, b, c] = [corner(t), corner(t + 1), corner(t + 2)];
    for (const [x, y, z] of points) {
      const mix = (of: (s: Spot) => number): number => of(a) * x + of(b) * y + of(c) * z;
      out.push({ place: [mix((s) => s.place[0]), mix((s) => s.place[1]), mix((s) => s.place[2])], u: mix((s) => s.u), v: mix((s) => s.v) });
    }
  }
  return out;
}
/** The points of a size of a far body where all three corners pass. */
function far([first, count]: readonly [number, number], passes: (bone: number, place: Three) => boolean, points?: readonly Three[]): Spot[] {
  const { shape, span: [low, reach] } = romans, long = (n: number): number => low + n * reach / 65535;
  const corner = (i: number): Spot => { const [p] = cornerOf(romans, first, i); return { place: [long(shape[p]! & 65535), long(shape[p]! >>> 16), long(shape[p + 1]! & 65535)], u: (shape[p + 2]! & 65535) / 65535, v: (shape[p + 2]! >>> 16) / 65535 }; };
  return spots(count, corner, (i) => passes(shape[cornerOf(romans, first, i)[1] + 3]! & 127, corner(i).place), points);
}

it("bare arms of a far Roman are skin as on the near body, in the tone of the face, and sleeves stay cloth", async () => {
  for (const { id, levels } of romans.persons) {
    const near = await readNear((await loadPeopleFile(id))!), shown = open(near.picture), arm = armsOf(id), [low, reach] = near.span;
    const truth = spots(near.solid, (t) => { const i = near.index[t]!; return { place: [0, 1, 2].map((k) => low + near.places[i * 4 + k]! * reach / 65535) as unknown as Three, u: near.uv[i * 2]! / 65535, v: near.uv[i * 2 + 1]! / 65535 }; }, (t) => arm(near.joints[near.index[t]! * 4]!))
      .map((s) => ({ ...s, skin: skinOf(shown.at(s.u, s.v)[3]) }));
    for (const [size, range] of levels.entries()) {
      let bare = 0, dyed = 0, cloth = 0, pale = 0;
      const tones: number[] = [], reaches = size < 3 ? .02 : .05;
      // The smallest size hangs some corners of a bare arm on the chest: there the arms of a mantle go by their place.
      for (const { place, u, v } of size < 3 || !id.includes("palla") ? far(range, arm) : far(range, () => true).filter(({ place: [x, y] }) => Math.abs(x) > .3 && y > 1)) {
        let best = Infinity, skin = 0, beside = 0;
        for (const s of truth) { const d = (s.place[0] - place[0]) ** 2 + (s.place[1] - place[1]) ** 2 + (s.place[2] - place[2]) ** 2; if (d < best) { best = d; skin = s.skin; } if (d < .03 ** 2) beside = Math.max(beside, s.skin); }
        if (best > reaches ** 2) continue;
        const colour = picture.at(u, v), [, upper, lower] = zones.at(u, v);
        if (skin > .9) { bare++; tones.push(light(colour)); if (skinOf(colour[3]) < .5 || upper + lower > 128) dyed++; }
        // Three centimetres from the hem on, where the sizes may differ.
        if (beside < .1) { cloth++; if (skinOf(colour[3]) > .5) pale++; }
      }
      const at = `${id}, size ${size}`;
      if (bare > 7) expect.soft(dyed, `${at}: of ${bare} points of a bare arm in the dye of the clothes`).toBeLessThan(Math.max(2, bare * .1));
      if (cloth > 30) expect.soft(pale / cloth, `${at}: sleeve in the tone of the skin`).toBeLessThan(.1);
      if (!/toga|palla/.test(id) || size || bare < 20) continue;
      const top = Math.max(...far(range, (bone) => bone === 6).map(({ place }) => place[1]));
      const face = far(range, (bone, [, y, z]) => bone === 6 && z > .05 && y > top - .24 && y < top - .1).map(({ u, v }) => picture.at(u, v)).filter((c) => skinOf(c[3]) > .7).map(light);
      expect.soft(Math.abs(middle(tones) - middle(face)), `${at}: arms against the face`).toBeLessThan(8);
    }
  }
}, 60_000);
it("the rim of a piece of cloth shows no skin, and the rim of a bare arm shows no cloth", () => {
  const skin = ({ u, v }: Spot): number => skinOf(picture.at(u, v)[3]);
  for (const { id, levels: [largest] } of romans.persons) {
    if (!/toga|palla/.test(id)) continue;
    const arm = armsOf(id);
    for (const [what, passes, whole, wrong, least] of [["its cloth", (bone) => !arm(bone), (s) => skin(s) < .1, (s) => skin(s) > .5, 5000], ["its bare arms", arm, (s) => skin(s) > .9, (s) => skin(s) < .5, 200]] as [string, (bone: number) => boolean, (s: Spot) => boolean, (s: Spot) => boolean, number][]) {
      const inside = far(largest, passes), rim = far(largest, passes, RIM).filter((_, i) => { const t = Math.floor(i / 6) * 4; return inside.slice(t, t + 4).every(whole); });
      expect(rim.length, `${id}, ${what}`).toBeGreaterThan(least);
      expect.soft(rim.filter(wrong).length, `${id}: of ${rim.length} points on the rim of ${what}`).toBeLessThanOrEqual(22);
    }
  }
});
