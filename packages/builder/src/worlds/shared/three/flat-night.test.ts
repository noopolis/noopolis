import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import { beforeAll, test } from "vitest";
import { overNeck } from "./flat-collar.ts";
import { looseJewels, nightFragment, nightRule, throatOf } from "./flat-night.ts";
import { piecesOf, type FaceMesh } from "./flat-pieces.ts";
import { lidPicture } from "./flat-lids.ts";
import { fileOf, nearChild, withChildren } from "./library/child.ts";
import { loadPeopleFile } from "./library/files-node.ts";
import { measureResident } from "./library/near.ts";
import { readNear, readPeople, type NearBody } from "./library/pack.ts";
import { faceOf, runRule, spotsOf } from "./flat-rule-test-support.ts";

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

/** As the shader reads the soft picture: a part `t` of the way from one level to the next. */
const between = (a: ReturnType<typeof unpack>, b: ReturnType<typeof unpack>, t: number): ReturnType<typeof unpack> => (u, v) => { const p = a(u, v), q = b(u, v); return p.map((n, i) => n + (q[i]! - n) * t); };
const linear = (v: number) => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
const blue = (c: readonly number[]) => linear(c[2]!) / Math.max(1e-4, linear(c[0]!));
const light = (c: readonly number[]) => .3 * linear(c[0]!) + .6 * linear(c[1]!) + .1 * linear(c[2]!);

test("in bed each place of all 46 bodies is shirt, its own skin or its own hair, by the part of the body and not by its height", async () => {
  const people = withChildren(await readPeople((await loadPeopleFile("people"))!)), pictures = new Map<string, ReturnType<typeof unpack>[]>();
  assert.ok(people.persons.length >= 46);
  let tails = 0, collars = 0, vest = 0, kept = 0;
  for (const { id, sex } of people.persons) {
    const file = fileOf(id), body: NearBody = nearChild(id, await readNear((await loadPeopleFile(file))!), people.joints);
    let own = pictures.get(file);
    if (!own) pictures.set(file, own = [unpack(body.picture, 1), between(unpack(body.picture, 4), unpack(body.picture, 5), Math.log2(1408) - 5.9 - 4), unpack(body.zones, 0)]);
    const [fine, soft, zones] = own as [ReturnType<typeof unpack>, ReturnType<typeof unpack>, ReturnType<typeof unpack>];
    const face: FaceMesh = faceOf(body), m = measureResident(id, body, sex === "m"), { chin, hollow } = throatOf(m), { opening } = lidPicture(face, m)!;
    const rule = runRule(nightRule(m), ["x", "y", "z", "skin", "hair", "woven", "blue", "green", "light", "cheek", "cheekBlue", "around", "flap"], ["shirt", "flesh", "bare"]);
    assert.ok(nightFragment(m, "vec3(1.)").includes(nightRule(m)), "the shader draws by the same rule");
    const over = overNeck(face, m), lid = lidPicture(face, m)!.uv;
    for (const i of over) assert.ok(lid[i * 4]! + lid[i * 4 + 1]! === 2 || lid[i * 4 + 2] === 0 && lid[i * 4 + 3] === 0, `${id}: the shader does not know the collar`);
    const loose = new Set(looseJewels(face, m)), cheeks = [soft(opening.cheek[0], opening.cheek[1]), soft(opening.cheek[2], opening.cheek[3])];
    const wrong = { hair: 0, cloth: 0, skin: 0 }, seen = { hair: 0, cloth: 0, skin: 0 };
    const look = (u: number, v: number, x: number, y: number, z: number, flap: number) => {
      const c = fine(u, v), w = zones(u, v).map((n) => Math.max(0, Math.min(1, (n - .06) * 1.12))), cheek = cheeks[x > 0 ? 0 : 1]!;
      const skin = Math.max(0, c[3]! * 2 - 1), hair = w[0]!, woven = Math.max(w[1]!, w[2]!);
      return { c, skin, hair, woven, ...rule(x, y, z, skin, hair, woven, blue(c), linear(c[1]!) / Math.max(1e-4, linear(c[0]!)), light(c), light(cheek), blue(cheek), soft(u, v)[3]!, flap) };
    };
    // Stains: small spots of skin or of the day clothes that lie alone in the night shirt.
    const whole = new Set(piecesOf(face, (a, b, c) => [a, b, c].every((i) => face.kind(i) === 0)).sort((a, b) => b.length - a.length)[0]); // no earrings
    const near = (i: number) => whole.has(i) && Math.abs(face.places[i * 3 + 1]! - hollow) < .13;
    const stains = spotsOf(face, 704, 448, near, (u, v, [x, y, z], k, i) => {
      const { shirt, hair } = look(u, v, x, y, z, i.reduce((sum, at, n) => sum + Number(over.has(at)) * k[n]!, 0));
      return shirt >= (id === "jacket-dark" && y < hollow - .02 && Math.hypot(x, y - hollow) > .06 ? .8 : .5) && hair < .5;
    }).filter(({ size, place }) => size > (id === "jacket-dark" ? .02 : .1) && size < 14 && place[1] < hollow + .08);
    if (process.env.NIGHT) console.log(id, "stains", stains.map(({ size, place }) => `${size.toFixed(2)}(${place.map((v, k) => (k === 1 ? v - hollow : v).toFixed(3)).join()})`).join(" "));
    assert.ok(stains.length <= 4 && stains.every(({ size }) => size < .9), `${id}: ${stains.length} stains on the night shirt, ${stains.map(({ size, place }) => `${size.toFixed(2)} cm2 at ${place.map((v) => v.toFixed(3)).join()}`).join(" and ")}`);
    // And the other way round: no spot of the shirt on a cheek.
    const face3 = (i: number) => whole.has(i) && face.places[i * 3 + 2]! > 0 && face.places[i * 3 + 1]! > hollow + .03 && face.places[i * 3 + 1]! < m.eyeY - .03;
    const dots = spotsOf(face, 704, 448, face3, (u, v, [x, y, z], k, i) => {
      const flap = i.reduce((sum, at, n) => sum + Number(over.has(at)) * k[n]!, 0), { shirt, skin, woven } = look(u, v, x, y, z, flap);
      return shirt < .5 || flap > .2 && (skin < .5 || y < hollow + .045 * m.ratio) || Math.abs(x) > .05 && woven > .5 && skin < .5;
    });
    if (process.env.NIGHT && dots.length) console.log(id, "stains on face", dots.map(({ size, place }) => `${size.toFixed(2)} at ${place.map((v) => v.toFixed(3)).join()}`).join(" "));
    // (A hood and a scarf lie around the face itself.)
    if (id !== "hoodie-grey" && id !== "scarf-olive") assert.ok(dots.every(({ size }) => size < .15), `${id}: a spot of the shirt on the face`);
    if (id === "jacket-dark") assert.equal(stains.length, 0, "stains on the red collar");
    for (let t = 0; t < face.index.length; t += 3) {
      const three = [0, 1, 2].map((k) => face.index[t + k]!), mean = (of: (i: number) => number) => (of(three[0]!) + of(three[1]!) + of(three[2]!)) / 3;
      const [x, y, z] = [0, 1, 2].map((k) => mean((i) => face.places[i * 3 + k]!)) as [number, number, number];
      if (face.kind(three[0]!) !== 0 || loose.has(three[0]!) || y < hollow - .2 || y > m.eyeY - .03) continue;
      const u = mean((i) => face.uv.getX(i)), v = mean((i) => face.uv.getY(i));
      const { c, skin, hair, woven, shirt, flesh, bare } = look(u, v, x, y, z, mean((i) => Number(over.has(i))));
      if (id === "jacket-dark" && skin > .5 && y < hollow + .05 && (y < hollow || Math.abs(x) > .056) && light(c) < .45 * light(cheeks[0]!)) { vest++; kept += Number(shirt < .8); }
      if (hair > .95) { seen.hair++; wrong.hair += Number(shirt > .05 || bare > .05); tails += Number(y < hollow); }
      else if (skin < .05 && hair < .05 && (y < hollow || woven > .9)) { seen.cloth++; wrong.cloth += Number(shirt + flesh + bare < .9); collars += Number(y > hollow); }
      else if (skin > .95 && y > hollow + .02 * m.ratio && (Math.abs(x) < .05 || y > hollow + .056) && !three.some((i) => over.has(i))) { seen.skin++; wrong.skin += Number(shirt > .05); }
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
}, 120_000);
