import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import { beforeAll, test } from "vitest";
import { looseJewels, nightFragment, nightRule, throatOf } from "./flat-night.ts";
import type { FaceMesh } from "./flat-pieces.ts";
import { lidPicture } from "./flat-lids.ts";
import { fileOf, nearChild, withChildren } from "./library/child.ts";
import { loadPeopleFile } from "./library/files-node.ts";
import { measureResident } from "./library/near.ts";
import { readNear, readPeople, type NearBody } from "./library/pack.ts";
import { faceOf, runRule } from "./flat-rule-test-support.ts";

interface Basis { initializeBasis(): void; KTX2File: new (bytes: Uint8Array) => { startTranscoding(): number; getImageLevelInfo(level: number, layer: number, face: number): { origWidth: number; origHeight: number };
  getImageTranscodedSizeInBytes(level: number, layer: number, face: number, format: number): number; transcodeImage(out: Uint8Array, level: number, layer: number, face: number, format: number, flags: number, a: number, b: number): number; close(): void; delete(): void } }
let basis: Basis;
beforeAll(async () => {
  const from = createRequire(import.meta.url), file = from.resolve("three/examples/jsm/libs/basis/basis_transcoder.js");
  const make = new Function("require", "__dirname", "__filename", readFileSync(file, "utf8") + "\nreturn BASIS;")(from, dirname(file), file) as (o: object) => Promise<Basis>;
  basis = await make({ wasmBinary: readFileSync(file.replace(/js$/, "wasm")) });
  basis.initializeBasis();
});

/** One level of a packed picture, 0 to 1, red green blue alpha. */
function unpack(bytes: Uint8Array, level: number): (u: number, v: number) => readonly number[] {
  const RGBA = 13, file = new basis.KTX2File(bytes);
  file.startTranscoding();
  const { origWidth: w, origHeight: h } = file.getImageLevelInfo(level, 0, 0), out = new Uint8Array(file.getImageTranscodedSizeInBytes(level, 0, 0, RGBA));
  assert.ok(file.transcodeImage(out, level, 0, 0, RGBA, 0, -1, -1));
  file.close(); file.delete();
  return (u, v) => { const k = (Math.min(h - 1, Math.floor(v * h)) * w + Math.min(w - 1, Math.floor(u * w))) * 4; return [0, 1, 2, 3].map((i) => out[k + i]! / 255); };
}

const linear = (v: number) => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
const blue = (c: readonly number[]) => linear(c[2]!) / Math.max(1e-4, linear(c[0]!));
const light = (c: readonly number[]) => .3 * linear(c[0]!) + .6 * linear(c[1]!) + .1 * linear(c[2]!);

test("in bed each place of all 46 bodies is shirt, its own skin or its own hair, by the part of the body and not by its height", async () => {
  const people = withChildren(await readPeople((await loadPeopleFile("people"))!)), pictures = new Map<string, ReturnType<typeof unpack>[]>();
  assert.ok(people.persons.length >= 46);
  let tails = 0, collars = 0, vest = 0, kept = 0;
  for (const { id, sex } of people.persons) {
    const file = fileOf(id), near: NearBody = nearChild(id, await readNear((await loadPeopleFile(file))!), people.joints);
    let own = pictures.get(file);
    if (!own) pictures.set(file, own = [unpack(near.picture, 1), unpack(near.picture, 5), unpack(near.zones, 0)]);
    const [fine, soft, zones] = own as [ReturnType<typeof unpack>, ReturnType<typeof unpack>, ReturnType<typeof unpack>];
    const face: FaceMesh = faceOf(near), m = measureResident(id, near, sex === "m"), { chin, hollow } = throatOf(m), { opening } = lidPicture(face, m)!;
    const rule = runRule(nightRule(m), ["x", "y", "z", "skin", "hair", "woven", "blue", "green", "light", "cheek", "cheekBlue", "around"], ["shirt", "flesh", "bare"]);
    assert.ok(nightFragment(m, "vec3(1.)").includes(nightRule(m)), "the shader draws by the same rule");
    const loose = new Set(looseJewels(face, m)), cheeks = [soft(opening.cheek[0], opening.cheek[1]), soft(opening.cheek[2], opening.cheek[3])];
    const wrong = { hair: 0, cloth: 0, skin: 0 }, seen = { hair: 0, cloth: 0, skin: 0 };
    for (let t = 0; t < face.index.length; t += 3) {
      const three = [0, 1, 2].map((k) => face.index[t + k]!), mean = (of: (i: number) => number) => (of(three[0]!) + of(three[1]!) + of(three[2]!)) / 3;
      const [x, y, z] = [0, 1, 2].map((k) => mean((i) => face.places[i * 3 + k]!)) as [number, number, number];
      if (face.kind(three[0]!) !== 0 || loose.has(three[0]!) || y < hollow - .2 || y > m.eyeY - .03) continue;
      const u = mean((i) => face.uv.getX(i)), v = mean((i) => face.uv.getY(i)), c = fine(u, v), w = zones(u, v).map((n) => Math.max(0, Math.min(1, (n - .06) * 1.12)));
      const skin = Math.max(0, c[3]! * 2 - 1), hair = w[0]!, woven = Math.max(w[1]!, w[2]!);
      const { shirt, flesh, bare } = rule(x, y, z, skin, hair, woven, blue(c), linear(c[1]!) / Math.max(1e-4, linear(c[0]!)), light(c), light(cheeks[x > 0 ? 0 : 1]!), blue(cheeks[x > 0 ? 0 : 1]!), soft(u, v)[3]!);
      if (id === "jacket-dark" && skin > .5 && y < hollow + .05 && (y < hollow || Math.abs(x) > .056) && light(c) < .45 * light(cheeks[0]!)) { vest++; kept += Number(shirt < .8); }
      if (hair > .95) { seen.hair++; wrong.hair += Number(shirt > .05 || bare > .05); tails += Number(y < hollow); }
      else if (skin < .05 && hair < .05 && (y < hollow || woven > .9)) { seen.cloth++; wrong.cloth += Number(shirt + flesh + bare < .9); collars += Number(y > hollow); }
      else if (skin > .95 && y > hollow + .02 * m.ratio && (Math.abs(x) < .05 || y > hollow + .056)) { seen.skin++; wrong.skin += Number(shirt > .05); }
    }
    if (process.env.NIGHT) console.log(id, loose.size, JSON.stringify(seen), JSON.stringify(wrong));
    assert.ok(seen.cloth > 60 && seen.skin > 60, `${id}: ${JSON.stringify(seen)}`);
    assert.equal(wrong.hair, 0, `${id}: hair drawn as skin or cloth`);
    assert.equal(wrong.skin, 0, `${id}: the face or the throat drawn as cloth`);
    assert.ok(wrong.cloth <= seen.cloth * .004, `${id}: ${wrong.cloth} of ${seen.cloth} places keep the day clothes`);
    if (id === "jumper-white" || id === "blouse-blue") assert.ok(loose.size > 100, `${id}: the beads stay on`);
    if (id === "berlin-f04") for (const i of loose) assert.ok(face.places[i * 3 + 1]! < chin, "earrings stay");
  }
  assert.ok(vest > 40 && kept < vest * .05, `${kept} of ${vest} places of a red vest stay skin`);
  assert.ok(tails > 100 && collars > 1000, `${tails} places of long hair, ${collars} of collars`);
}, 60_000);
