import { expect, test } from "vitest";
import { driver, launchChrome } from "../../../../scripts/chrome-driver.ts";
import { AO_FRAGMENT_SHADER, TONE_FRAGMENT_SHADER } from "./detailed-post-shaders.ts";

const STEPS = [.001, .003, .005, .008, .011, .015, .02, .03, .04, .052, .08, .12, .3];

// The last picture pass over one row of greys in open shade, as houses (alpha 1) and as people (alpha 2).
// `evening` switches the evening shade on, and says if the contact pass found the row in the sun (1) or in shade (0).
function tones([fragment, steps, stops, evening]: readonly [string, readonly number[], number, (number | undefined)?]) {
  const canvas = document.createElement("canvas"), w = canvas.width = steps.length * 5, gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: false })!;
  canvas.height = 1; gl.viewport(0, 0, w, 1); gl.getExtension("OES_texture_float_linear");
  const program = gl.createProgram()!;
  for (const [kind, text] of [[gl.VERTEX_SHADER, "out vec2 vUv;void main(){vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1)*2.;vUv=p;gl_Position=vec4(p*2.-1.,0.,1.);}"], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, "#version 300 es\n" + text); gl.compileShader(shader); gl.attachShader(program, shader);
  }
  gl.linkProgram(program); gl.useProgram(program);
  const at = (name: string) => gl.getUniformLocation(program, name), grey = (v: number, a: number) => [v, v, v, a];
  const texture = (unit: number, name: string, wide: number, data: number[]) => {
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, wide, 1, 0, gl.RGBA, gl.FLOAT, new Float32Array(data));
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
    gl.uniform1i(at(name), unit);
  };
  for (const [name, v] of Object.entries({ uAO: 0, uBloom: 0, uExposure: .6, uAutoExposure: 1, uVig: 0, uDay: 1, uEvening: evening === undefined ? 0 : 1, uMarked: 1 })) gl.uniform1f(at(name), v);
  gl.uniform2f(at("uSrcTx"), 1 / w, 1);
  texture(1, "tAO", 1, [1, 1, evening ?? 0, 1]); texture(2, "tBloom", 1, grey(0, 1)); texture(3, "tAdapt", 1, grey((stops + 2) / 4, 1));
  texture(4, "tLocal", 1, grey((Math.log2(.03) + 10) / 14, 1)); texture(5, "tDepth", 1, grey(.5, 1));
  const row = (alpha: number): number[] => {
    texture(0, "tScene", w, steps.flatMap((v) => Array.from({ length: 5 }, () => grey(v ** (1 / 2.2), alpha)).flat()));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const out = new Uint8Array(4 * w); gl.readPixels(0, 0, w, 1, gl.RGBA, gl.UNSIGNED_BYTE, out);
    return steps.map((_, i) => out[(i * 5 + 2) * 4 + 1]!);
  };
  return { house: row(1), person: row(2), error: gl.getError() };
}

test("open shade leaves the dark hair, shoes and cloth of people dark, on one even slope", { skip: !driver }, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage(), shade = await page.evaluate(tones, [TONE_FRAGMENT_SHADER, STEPS, 1.6] as const), sun = await page.evaluate(tones, [TONE_FRAGMENT_SHADER, STEPS, 0] as const);
  const context = JSON.stringify({ shade, sun });
  expect(shade.error, context).toBe(0);
  expect(sun.person, context).toEqual(sun.house);
  expect(shade.person[STEPS.indexOf(.011)], context).toBeLessThan(45); // Without the mark it is 73, beside 12 for .005: grey spots.
  for (let i = 1; i < STEPS.length; i++) {
    const climb = Math.log((shade.person[i]! + 1) / (shade.person[i - 1]! + 1)) / Math.log(STEPS[i]! / STEPS[i - 1]!);
    expect(climb, STEPS[i] + " " + context).toBeGreaterThan(.1); expect(climb, STEPS[i] + " " + context).toBeLessThan(1.25);
  }
  expect(Math.abs(shade.person.at(-1)! - shade.house.at(-1)!), context).toBeLessThanOrEqual(1);
});

test("evening shade keeps the stones of a pale wall and the joints of paving apart, and the sunlit side as it was", { skip: !driver }, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const steps = [.004, .008, .015, .03, .06, .12, .2, .26, .34, .45, .6, .8, 1, 1.4, 2], at = (v: number): number => steps.indexOf(v);
  const page = await browser.newPage(), draw = (evening?: number) => page.evaluate(tones, [TONE_FRAGMENT_SHADER, steps, 1.4, evening] as const);
  const before = await draw(), shade = await draw(0), sun = await draw(1), context = JSON.stringify({ before, shade, sun });
  expect([before.error, shade.error, sun.error], context).toEqual([0, 0, 0]);
  expect(sun.house, context).toEqual(before.house);
  // A stone a third brighter than its neighbour: 1.01 times apart before, where street photos show 1.2 or more.
  expect(before.house[at(.34)]! / before.house[at(.26)]!, context).toBeLessThan(1.05);
  expect(shade.house[at(.34)]! / shade.house[at(.26)]!, context).toBeGreaterThan(1.1);
  expect(shade.house[at(.34)]! / shade.house[at(.2)]!, context).toBeGreaterThan(1.2);
  // Joints at a quarter of the stone's light are dark, not black.
  expect(shade.house[at(.008)]! / shade.house[at(.03)]!, context).toBeGreaterThan(.4);
  // One slope, with no step backwards.
  for (let i = 1; i < steps.length; i++) expect(shade.house[i]!, steps[i] + " " + context).toBeGreaterThan(shade.house[i - 1]!);
});

// The contact pass over an open floor under a low evening sun, from an eye in the street: what it says the sun lights, row by row.
function sunOnFloor(fragment: string) {
  const size = 430, canvas = document.createElement("canvas"), gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true })!;
  canvas.width = canvas.height = size; gl.viewport(0, 0, size, size);
  const program = gl.createProgram()!;
  for (const [kind, text] of [[gl.VERTEX_SHADER, "out vec2 vUv;void main(){vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1)*2.;vUv=p;gl_Position=vec4(p*2.-1.,0.,1.);}"], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, "#version 300 es\n" + text); gl.compileShader(shader); gl.attachShader(program, shader);
  }
  gl.linkProgram(program); gl.useProgram(program);
  const at = (name: string) => gl.getUniformLocation(program, name), tall = size * 2, near = .1, far = 2000;
  const eye = [.7, .5, (far + near) / (far - near), -2 * far * near / (far - near)] as const;
  // Depth has twice the pixels of the pass. The floor lies 1.1 under the eye and ends at the horizon.
  const depth = Float32Array.from({ length: tall * tall }, (_, i) => {
    const down = (.5 - (Math.floor(i / tall) + .5) / tall) * 2 * eye[1];
    return down <= 0 ? 1 : (eye[3] / (1.1 / down) + eye[2] + 1) / 2;
  });
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, tall, tall, 0, gl.RED, gl.FLOAT, depth);
  for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
  gl.uniform1i(at("tDepth"), 0); gl.uniform1i(at("sunShadowMap"), 0); gl.uniform2f(at("uRes"), size, size);
  gl.uniform4f(at("uEye"), ...eye); gl.uniform1f(at("uEvening"), 1); gl.uniform4f(at("uSun"), .6, .2, -.77, 1);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  const out = new Uint8Array(4 * size * size); gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, out);
  return { lit: Array.from({ length: size / 2 - 2 }, (_, y) => out[(y * size + size / 2) * 4 + 2]!), error: gl.getError() };
}

test("an open floor under a low evening sun is sunlit right up to the eye, without bands", { skip: !driver }, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const floor = await (await browser.newPage()).evaluate(sunOnFloor, AO_FRAGMENT_SHADER);
  expect(floor.error).toBe(0);
  expect(Math.min(...floor.lit), JSON.stringify(floor.lit)).toBeGreaterThan(250);
});
