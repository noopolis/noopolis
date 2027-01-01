import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { launchChrome } from "../../../../scripts/chrome-driver.ts";
import type { liveCityLighting, pinCinematicLighting, pinLook, pinQuality } from "../../core/index.ts";
import type { cityLighting, restSkeleton } from "../layout/index.ts";
import { untexturedBytes } from "./custom-layer-fit-test-support.ts";
import type { ball, lookPart, skin } from "./look-kit.ts";
import type { SceneFrame } from "./scene-frame.ts";
import type { sceneRenderer } from "./scene-renderer.ts";

interface Kit {
  make: typeof sceneRenderer; quality: typeof pinQuality; look: typeof pinLook; cinematic: typeof pinCinematicLighting; light: typeof cityLighting;
  mode: typeof liveCityLighting; part: typeof lookPart; round: typeof ball; paint: typeof skin; rest: typeof restSkeleton;
}
type Colour = readonly [number, number, number];

// A person drawn as an authored character, in a shirt of one colour, beside a ball of that colour lit as the simple
// bodies are, on a clear summer day at 13:00 and at 22:10, from the south and from the north, in the open and under a
// roof, in the looks that draw the scene offscreen first.
async function sample({ make, quality, look, cinematic, light, mode, part, round, paint, rest }: Kit, tone: string) {
  const w = 360, h = 240, scale = 150, results = [], city = { lat: 52.52, lon: 13.38, dayOfYear: 200, timeZone: "Europe/Berlin" };
  const ballPart = part("test/ball", [8, 1], (m) => { round(m, 0, .5, 0, .2, .2, .2, paint, 24); }, true), shape = new Float32Array(ballPart.vertices);
  // The kit shades its faces a little by their direction; here every vertex is just the tone.
  for (let i = 0; i < shape.length; i += 6) shape.set([1, 3, 5].map((k) => parseInt(tone.slice(k, k + 2), 16) / 255), i + 3);
  const measures = { armZ: .118, legZ: .051, legR: .049, tune: .095 }, one = [1, 1, 1] as const;
  const roof = new Float32Array([[-4, -4], [4, -4], [4, 4], [-4, -4], [4, 4], [-4, 4]].flatMap(([x, z]) => [x!, 3, z!, .5, .5, .5]));
  // A canvas is smoothed or not by the look it opens in, so both renderers compared below open in the same one.
  quality("high"); look("current");
  const canvas = document.createElement("canvas"), renderer = make(canvas)!, gl = canvas.getContext("webgl2")!;
  const frameOf = (minute: number, side: number, roofed: boolean): SceneFrame => ({
    view: { w, h, scale, ox: w / 2, oy: h / 2 + 75, right: [side, 0, 0], down: [0, -.98, .2 * side], front: [0, .2, .98 * side] },
    reach: 60, ratio: 1, lighting: light({ minute, light: minute === 780 ? 1 : 0 }, { cloud: 0, sun: 1, rain: 0 }, city, mode("high")),
    base: { vertices: roof, spans: roofed ? [[0, 6]] : [], alpha: 1, bodies: [] }, layers: [], atmosphere: null, districts: null, backdrop: null,
    traffic: [{ alpha: 1, bodies: [
      { shape: new Float32Array(0), at: [-.5 * side, 0, 0], scale: 1, turn: [0, side], step: 0, ink: one, deformation: null,
        character: { character: "test", id: "a", rest: rest("standing", measures), measures, legs: .385, time: 0, blink: false, talk: 0 } },
      { shape, normals: ballPart.normals, gait: ballPart.gait, at: [.5 * side, .15, 0], scale: 1, turn: [1, 0], step: 0, ink: one, deformation: null },
    ] }],
  });
  const draw = async (on: typeof renderer, frame: SceneFrame): Promise<void> => {
    on.paint(frame);
    for (let i = 0; i < 200 && !on.characters(); i++) { await new Promise((done) => setTimeout(done, 25)); on.paint(frame); }
    on.paint(frame);
  };
  for (const [name, wanted, filmed] of [["cinematic", "current", true], ["detailed", "detailed", null]] as const) {
    look(wanted); cinematic(filmed);
    for (const minute of [780, 1330]) for (const side of [1, -1]) for (const roofed of [false, true]) {
      await draw(renderer, frameOf(minute, side, roofed));
      const read = (x: number, up: number): Colour => {
        const size = 20, pixels = new Uint8Array(size * size * 4), y = h / 2 - 75 + up * .98 * scale;
        gl.readPixels(Math.round(w / 2 + x * scale - size / 2), Math.round(y - size / 2), size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        const mean = (c: number): number => pixels.reduce((sum, v, i) => (i % 4 === c ? sum + v : sum), 0) / size / size;
        return [mean(0), mean(1), mean(2)];
      };
      results.push({ name: [name, minute, side > 0 ? "south" : "north", roofed ? "roof" : "open"].join(" "), error: gl.getError(), drawn: renderer.characters(),
        detailed: read(-.5, .56), simple: read(.5, .65) });
    }
  }
  // Back in the default look, the renderer that has drawn the others draws what a fresh one does.
  look("current"); cinematic(null);
  const plain = document.createElement("canvas"), fresh = make(plain)!, frame = frameOf(780, 1, false);
  await draw(fresh, frame);
  const wanted = plain.toDataURL();
  await draw(renderer, frame);
  const same = canvas.toDataURL() === wanted, drawn = [fresh.characters(), renderer.characters()];
  fresh.dispose(); renderer.dispose();
  return { results, same, drawn };
}

// The character's bytes with a plain shirt of `tone` over plain dark clothes, so only the light differs from the ball's.
async function painted(tone: string): Promise<string> {
  const bytes = Buffer.from(await untexturedBytes("almagro-rosa.glb")), length = bytes.readUInt32LE(12);
  const doc = JSON.parse(bytes.toString("utf8", 20, 20 + length)) as { materials: Record<string, unknown>[] };
  const linear = (hex: string): number[] => [1, 3, 5].map((i) => Number((((parseInt(hex.slice(i, i + 2), 16) / 255 + .055) / 1.055) ** 2.4).toFixed(4)));
  doc.materials = doc.materials.map(({ name }) => ({
    name, pbrMetallicRoughness: { baseColorFactor: [...linear(name === "everyday_top" ? tone : "#304058"), 1], metallicFactor: 0 } }));
  const text = Buffer.from(JSON.stringify(doc).padEnd(length));
  if (text.length !== length) throw new Error("the painted materials take more room than the character's own");
  text.copy(bytes, 20);
  return bytes.toString("base64");
}

test("a detailed person outdoors is lit as a simple one beside it: noon, night, sun and shade", {
  skip: !process.env.NOOPOLIS_PLAYWRIGHT, timeout: 90_000,
}, async (t) => {
  const { build } = await import("esbuild"), tone = "#b08060";
  const bundle = await build({ stdin: { contents: `
    import {sceneRenderer} from "./scene-renderer.ts";
    import {liveCityLighting,pinCinematicLighting,pinLook,pinQuality} from "../../core/index.ts";
    import {cityLighting,restSkeleton} from "../layout/index.ts";
    import {ball,lookPart,skin} from "./look-kit.ts";
    window.sample = () => (${sample.toString()})({make: sceneRenderer, quality: pinQuality, look: pinLook, cinematic: pinCinematicLighting, light: cityLighting,
      mode: liveCityLighting, part: lookPart, round: ball, paint: skin, rest: restSkeleton}, "${tone}");
  `, resolveDir: fileURLToPath(new URL(".", import.meta.url)) }, bundle: true, write: false, logLevel: "silent", format: "iife", conditions: ["noopolis-source"],
  plugins: [{ name: "character", setup(on) {
    on.onResolve({ filter: /^#person-characters$/ }, () => ({ path: "character", namespace: "character" }));
    on.onLoad({ filter: /.*/, namespace: "character" }, async () => ({
      contents: `export const loadCharacterFile = async () => Uint8Array.from(atob("${await painted(tone)}"), (c) => c.charCodeAt(0));
        export const hasCharacterFile = () => true, characterPath = (id) => id;` }));
  } }] });
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage(), errors: string[] = [];
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
  const { results, same, drawn: people } = await page.evaluate<Awaited<ReturnType<typeof sample>>>("window.sample()");
  expect(errors).toEqual([]);
  expect([same, people]).toEqual([true, [1, 1]]);
  const level = ([r, g, b]: Colour): number => .3 * r + .59 * g + .11 * b, wrong: string[] = [];
  for (const { name, error, drawn, detailed, simple } of results) {
    expect([error, drawn], name).toEqual([0, 1]);
    const bright = level(detailed) / level(simple), hue = detailed[0] / detailed[2] / (simple[0] / simple[2]);
    if (!(bright > .85 && bright < 1.18 && hue > .9 && hue < 1.11))
      wrong.push(`${name}: detailed ${detailed.map(Math.round)}, simple ${simple.map(Math.round)}`);
  }
  expect(wrong).toEqual([]);
});
