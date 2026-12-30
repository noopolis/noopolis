import { CustomBlending, OneFactor, type Mesh, type Object3D, type RawShaderMaterial } from "three";
import { describe, expect, it } from "vitest";
import { cityLighting, eyeCamera, type SkyLight, type Vec3 } from "../layout/index.ts";
import { MoonDisc } from "./moon-disc.ts";
import { MOON_MARGIN, moonShine } from "./moon-surface.ts";
import type { SceneFrame } from "./scene-frame.ts";

const direction: Vec3 = [0, Math.sin(0.5), -Math.cos(0.5)];
const lighting = (sun: number, cover = 0): SceneFrame["lighting"] => ({
  gain: [1, 1, 1], glow: 0, sun: { elevation: sun, direction: [0.8, 0.1, 0.6] },
  moon: { direction, elevation: 28.6, illuminated: 0.6, visible: true, north: [0, 0.79, -0.61] },
  sky: { setup: { air: { cover } } } as SkyLight,
}) as unknown as SceneFrame["lighting"];

function drawn(detailed: boolean): { mesh: Mesh; degrees: number } {
  const list: Object3D[] = [], view = eyeCamera([0, 1, 0], 0, -0.5, 60, 960, 640);
  const at = [0, 1, 0].map((v, i) => v - view.front[i]! * 150) as [number, number, number];
  const frame = { view, lighting: lighting(-30) };
  const toMoon = at.map((v, i) => (v - [0, 1, 0][i]!) / 150) as [number, number, number];
  (frame.lighting.moon as { direction: Vec3 }).direction = toMoon;
  new MoonDisc().sync(frame as unknown as SceneFrame, list, { dataset: {} } as HTMLCanvasElement, detailed);
  const mesh = list[0] as Mesh, m = mesh.matrix.elements;
  return { mesh, degrees: (2 * Math.atan(Math.hypot(m[0]!, m[1]!, m[2]!) / 150) * 180) / Math.PI };
}

describe("moon", () => {
  it("has its true size in the Detailed look and keeps the disc of the other looks", () => {
    const real = drawn(true), plain = drawn(false);
    expect(real.degrees / MOON_MARGIN).toBeGreaterThan(0.5);
    expect(real.degrees).toBeLessThan(0.6);
    expect(plain.degrees).toBeCloseTo((2 * Math.atan(7.2 / 150) * 180) / Math.PI, 5);
    expect((plain.mesh.material as RawShaderMaterial).fragmentShader).toContain("fragColor=vec4(0.90,0.93,1.0,1.0);");
  });

  it("adds its light to the sky, so its dark side is the sky", () => {
    const material = drawn(true).mesh.material as RawShaderMaterial;
    expect([material.blending, material.blendSrc, material.blendDst]).toEqual([CustomBlending, OneFactor, OneFactor]);
  });

  it("is bright and warm by night, a pale trace by day, and gone behind a closed cover", () => {
    const night = moonShine(lighting(-30)), day = moonShine(lighting(40));
    expect(night[0]).toBeGreaterThan(night[2]);
    expect(day[0]).toBeLessThan(night[0] * 0.25);
    expect(day[0]).toBeGreaterThan(0.1);
    expect(moonShine(lighting(-30, 0.5))[0]).toBeLessThan(night[0] * 0.6);
    expect(moonShine(lighting(-30, 1))).toEqual([0, 0, 0]);
  });

  it("knows where north is from the city's latitude", () => {
    const at = { lat: 52.5, lon: 13.4, dayOfYear: 170, timeZone: "Europe/Berlin" }, moons = Array.from({ length: 24 }, (_, hour) => cityLighting({ minute: hour * 60, light: 0.5 }, undefined, at).moon);
    expect(moons.find(Boolean)?.north?.[1]).toBeCloseTo(Math.sin((52.5 * Math.PI) / 180), 6);
  });
});

it("the resort sky uses a 0.53 degree moon and leaves the other skies alone", () => {
  const moon = new MoonDisc(), canvas = { dataset: {} } as HTMLCanvasElement;
  for (const venue of [undefined, {}, undefined]) {
    const list: Object3D[] = [];
    const frame = {
      view: { w: 1280, h: 800, right: [1, 0, 0], down: [0, -1, 0], front: [0, 0, 1], perspective: { eye: [0, 0, 0], focal: 700 } },
      lighting: { moon: { visible: true, direction: [0, 0, -1], illuminated: 1 } }, backdrop: { venue },
    };
    moon.sync(frame as unknown as SceneFrame, list, canvas);
    const m = list[0]!.matrix.elements;
    const radius = Math.hypot(m[0], m[1], m[2]), range = Math.hypot(m[12], m[13], m[14]);
    if (venue) expect(360 * Math.atan(radius / range) / Math.PI).toBeCloseTo(.53, 5);
    else expect(radius).toBe(7.2);
  }
  moon.dispose();
});
