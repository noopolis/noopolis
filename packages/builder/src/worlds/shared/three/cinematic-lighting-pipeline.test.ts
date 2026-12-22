import assert from "node:assert/strict";
import { afterEach, describe, test } from "vitest";
import { BufferGeometry, Group, Mesh, type Scene, type WebGLRenderer, type WebGLRenderTarget } from "three";
import { SceneMaterials } from "./scene-material.ts";
import { CinematicPostPass } from "./cinematic-post.ts";
import { pinCinematicLighting, pinQuality } from "../../core/index.ts";
import { cityLighting, dayOfYear, type AxisView, type SunContext } from "../layout/index.ts";
import { sunFragmentChunk } from "./sun-chunks.ts";
import { SunShadowPass } from "./sun-shadow-pass.ts";

const AMSTERDAM_AUG: SunContext = {
  lat: 52.3731,
  lon: 4.8929,
  dayOfYear: dayOfYear(2026, 8, 13),
  timeZone: "Europe/Amsterdam",
};
const CLEAR = { cloud: 0.05, sun: 0.95, rain: 0 };

function luma(c: readonly number[]): number {
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}

function makeView(scale = 8, w = 1280, h = 800): AxisView {
  return { w, h, scale, ox: w * 0.5, oy: h * 0.5, right: [1, 0, 0], down: [0, -0.6, 0.8], front: [0, 0.8, 0.6] };
}

function makeStubRenderer(maxTextureSize = 4096) {
  let current: WebGLRenderTarget | null = null;
  const rendered: Scene[] = [];
  let lastTarget: WebGLRenderTarget | null = null;
  const renderer = {
    capabilities: { maxTextureSize },
    autoClear: true,
    getRenderTarget: () => current,
    setRenderTarget(target: WebGLRenderTarget | null) {
      current = target;
      if (target) lastTarget = target;
    },
    extensions: { has: () => false },
    clear() {},
    clearDepth() {},
    render(scene: Scene) {
      rendered.push(scene);
    },
  } as unknown as WebGLRenderer;
  return { renderer, rendered, getLastTarget: () => lastTarget };
}

afterEach(() => {
  pinCinematicLighting(null);
  pinQuality(null);
});

describe("cinematic lighting pipeline", () => {
  test("increases afternoon key-to-fill ratio and cool shadow separation while keeping night identical", () => {
    const std = cityLighting({ minute: 15 * 60 + 50, light: 1 }, CLEAR, AMSTERDAM_AUG, false);
    const cin = cityLighting({ minute: 15 * 60 + 50, light: 1 }, CLEAR, AMSTERDAM_AUG, true);
    assert.ok(std.sun && cin.sun);

    const stdRatio = luma(std.sun.color) / luma(std.sun.ambient);
    const cinRatio = luma(cin.sun.color) / luma(cin.sun.ambient);
    assert.ok(cinRatio > stdRatio * 1.4, `expected stronger key:fill (${cinRatio.toFixed(2)} vs ${stdRatio.toFixed(2)})`);
    assert.ok(
      cin.sun.ambient[2]! - cin.sun.ambient[0]! > std.sun.ambient[2]! - std.sun.ambient[0]!,
      "cinematic shadow ambient has cleaner cool sky separation",
    );

    const stdNight = cityLighting({ minute: 22 * 60 + 30, light: 0 }, CLEAR, AMSTERDAM_AUG, false);
    const cinNight = cityLighting({ minute: 22 * 60 + 30, light: 0 }, CLEAR, AMSTERDAM_AUG, true);
    assert.deepEqual(cinNight.sun?.ambient, stdNight.sun?.ambient);
    assert.deepEqual(cinNight.sun?.color, [0, 0, 0]);
    assert.equal(cinNight.glow, 1);
  });

  test("exposes sunCinematic hemisphere bounce and highlight shoulder in GLSL3 chunk", () => {
    const frag = sunFragmentChunk();
    assert.ok(frag.includes("uniform vec4 sunCinematic;"));
    assert.ok(frag.includes("sunCinematic.x>0.5"));
    assert.ok(frag.includes("skyFill*sideSculpt*bounce"));
  });

  test("upgrades SunShadowPass to 4096 and renders posed character objects in cinematic high tier", () => {
    pinQuality("high");
    pinCinematicLighting(true);
    const stub = makeStubRenderer(4096);
    const pass = new SunShadowPass(stub.renderer);
    const sun = cityLighting({ minute: 15 * 60 + 50, light: 1 }, CLEAR, AMSTERDAM_AUG, true).sun!;
    const person = new Group();
    person.add(new Mesh(new BufferGeometry()));
    pass.render(sun, makeView(), 240, [{ geometry: new BufferGeometry(), instanced: false }], "sig-1", false, false, undefined, [person]);

    assert.equal(stub.getLastTarget()?.width, 4096);
    assert.equal(pass.uniforms.sunCinematic.value[0], 1);
    assert.equal(stub.rendered.length, 2, "renders both static casters and posed character depth pass");
    pass.dispose();
  });
});

test("the film samples four subpixels at HD and stays within the GPU texture limit", () => {
  for (const [limit, expected] of [[4096, 3840], [2048, 1920]] as const) {
    const stub = makeStubRenderer(limit);
    const post = new CinematicPostPass(stub.renderer);
    post.begin(1920, 1080);
    assert.equal(stub.getLastTarget()?.width, expected);
    assert.equal(stub.getLastTarget()?.height, expected * 9 / 16);
    post.dispose();
  }
});

test("live daylight improves wall and roof contrast within the high tier's existing shadow budget", () => {
  pinQuality("high");
  const sky = { minute: 1020, light: 1 };
  const lighting = cityLighting(sky, CLEAR, AMSTERDAM_AUG, "interactive");
  const ordinary = cityLighting(sky, CLEAR, AMSTERDAM_AUG, false).sun!;
  const sun = lighting.sun!;
  assert.ok(luma(sun.color) / luma(sun.ambient) > 1.1 * luma(ordinary.color) / luma(ordinary.ambient));
  const stub = makeStubRenderer(), pass = new SunShadowPass(stub.renderer);
  pass.render(sun, makeView(), 240, [{ geometry: new BufferGeometry(), instanced: false }], "house");
  assert.equal(stub.getLastTarget()?.width, 2048);
  assert.equal(pass.uniforms.sunCinematic.value[0], 0);
  assert.equal(pass.uniforms.sunCinematic.value[1], 1);
  const materials = new SceneMaterials(pass.uniforms);
  materials.begin(lighting);
  assert.equal(materials.facade().uniforms["materialPass"]?.value, 1);
  assert.equal(materials.model(false, "solid").uniforms["materialPass"]?.value, 1);
  assert.equal(materials.ground().uniforms["materialPass"]?.value, 0);
  const dark = { minute: 1350, light: 0 };
  const night = cityLighting(dark, CLEAR, AMSTERDAM_AUG, "interactive");
  assert.deepEqual(night, cityLighting(dark, CLEAR, AMSTERDAM_AUG, false));
  materials.begin(night);
  assert.equal(materials.facade().uniforms["materialPass"]?.value, 0);
  materials.dispose(); pass.dispose();
});
