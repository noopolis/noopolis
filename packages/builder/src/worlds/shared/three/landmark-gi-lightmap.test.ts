import { expect, it } from "vitest";
import { BufferGeometry, Group, Mesh, MeshStandardMaterial, ShaderLib, Texture, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from "three";
import { applyDualLightmapShader, createGiUniforms, syncGiUniforms } from "./landmark-gi-lightmap.ts";
import { takeLightmaps } from "./landmark-glb-layer.ts";

const gi = createGiUniforms(new Texture(), new Texture());

function compiled(open: boolean): { fragment: string; key: string } {
  const material = new MeshStandardMaterial(), { vertexShader, fragmentShader } = ShaderLib.standard;
  applyDualLightmapShader(material, gi, open);
  const shader = { uniforms: {}, vertexShader, fragmentShader } as WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, {} as WebGLRenderer);
  return { fragment: shader.fragmentShader, key: material.customProgramCacheKey() };
}

it("lets no bare sun glare on the floor of a hall, and outside only where the shadow map lets the sun through", () => {
  const hall = compiled(false), outside = compiled(true);
  expect(hall.fragment).toContain("#define SUN_GLARE 0.0");
  expect(outside.fragment).toContain("#define SUN_GLARE 1.0");
  for (const { fragment } of [hall, outside]) {
    const lights = fragment.indexOf("#include <lights_fragment_end>"), glare = fragment.indexOf("reflectedLight.directSpecular *= SUN_GLARE * lmVis;");
    expect(lights).toBeGreaterThan(0);
    expect(glare, "after three.js has added its sun").toBeGreaterThan(lights);
  }
  expect(hall.key, "a program each").not.toBe(outside.key);
});

it("takes the meshes that only carry the lightmaps out of the scene, so nothing compiles them", () => {
  const scene = new Group(), hall = new Group(), named = (name: string): Mesh => new Mesh(new BufferGeometry(), new MeshStandardMaterial({ name, map: new Texture() }));
  const wall = named("Tile"), sky = named("Hall__LmSky"), lamp = named("Hall__LmLamp");
  scene.add(hall.add(wall, sky), lamp);
  const maps = [sky, lamp].map((mesh) => (mesh.material as MeshStandardMaterial).map);
  expect(Object.values(takeLightmaps(scene))).toEqual([...maps, false]);
  const left: Mesh[] = [];
  scene.traverse((node) => { if (node instanceof Mesh) left.push(node); });
  expect(left).toEqual([wall]);
});

it("lights a hall with lamps of its own for the night by them alone after dark, and never leaves it darker on the way there", () => {
  const scene = new Group(), named = (name: string): Mesh => new Mesh(new BufferGeometry(), new MeshStandardMaterial({ name, map: new Texture() }));
  scene.add(named("Hall__LmSky"), named("Hall__LmLampNight"));
  const { nightLamps } = takeLightmaps(scene), at = (glow: number, level: number): { sky: number; lamps: number } => {
    syncGiUniforms(gi, { glow, gain: [level, level, level] }, nightLamps);
    return { sky: gi.uSkyGain.value, lamps: gi.uLampGain.value };
  };
  expect(nightLamps).toBe(true);
  expect(at(0, 1.1).lamps, "the day picture holds the lamps of the day").toBe(0);
  const night = at(1, 0.5);
  expect(night.sky).toBe(0);
  // Of the light of noon 2.48 * 1.1 the lamps are about a third: at no hour does less than that light the hall.
  for (const [glow, level] of [[0, 0.8], [0.13, 0.63], [0.5, 0.55], [0.9, 0.5]] as const) {
    const { sky, lamps } = at(glow, level);
    expect(sky * 0.38 + lamps, `glow ${glow}`).toBeGreaterThan(1.04);
  }
  syncGiUniforms(gi, { glow: 1, gain: [0.5, 0.5, 0.5] });
  expect([gi.uSkyGain.value, gi.uLampGain.value], "one lamp picture for all hours").toEqual([0.16, 1.6]);
});
