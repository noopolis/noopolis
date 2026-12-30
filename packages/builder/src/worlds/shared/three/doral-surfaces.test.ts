import { expect, test } from "vitest";
import { Mesh, MeshStandardMaterial, Texture, Vector3 } from "three";
import { buildBroadleafProto } from "./doral-aerial-geo.ts";
import { clayRows } from "./doral-clay.ts";
import { refineDoralPartMaterials } from "./doral-entrance-materials.ts";
import { sceneFragmentShader } from "./shader-chunks.ts";

function surface(part: string, name: string): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({ name, map: new Texture(), normalMap: new Texture() });
  const one = { value: 1 };
  refineDoralPartMaterials(new Mesh(undefined, mat), part, false, true, {
    sunDir: { value: new Vector3() }, sunStrength: one, windClock: one, wet: one,
    encodeOffscreen: one, exposure: one, anisotropy: 4, emissives: [],
    gi: { skyGain: one, lampGain: one, plantGain: one },
  });
  return mat;
}

test("the smooth drive, stone apron and court have less relief than their kerb", () => {
  const kerb = surface("entrance-paving", "DoralLimestoneKerb");
  for (const [part, name] of [
    ["doral-arrival-details", "Arrival_StampedConcrete"],
    ["entrance-paving", "DoralCourtPavers"],
    ["entrance-paving", "DoralTravertineApron"],
  ] as const) {
    const mat = surface(part, name);
    expect(mat.normalScale.x).toBeLessThan(kerb.normalScale.x * .15);
    expect(mat.normalScale.y).toBeLessThan(kerb.normalScale.y * .15);
    expect(mat.roughness).toBeGreaterThan(.7);
  }
});

test("close broadleaf trees fork above the flare and have a soil bed around it", () => {
  const tree = buildBroadleafProto("near");
  const p = tree.getAttribute("position"), leaf = tree.getAttribute("leafAt");
  let limbs = 0, roots = 0, bed = 0, largest = 0;
  for (let i = 0; i < p.count; i++) {
    const r = Math.hypot(p.getX(i), p.getZ(i)), y = p.getY(i);
    if (leaf.getZ(i) < -1.5 && r > .08) bed++;
    if (leaf.getZ(i) === -1 && r > .07 && y < .12) roots++;
    if (leaf.getZ(i) === -1 && r > .13 && y > .32) limbs++;
    if (i % 3 === 0 && leaf.getZ(i) > 0) {
      largest = Math.max(largest, new Vector3().fromBufferAttribute(p, i).distanceTo(new Vector3().fromBufferAttribute(p, i + 1)));
    }
  }
  expect(bed).toBeGreaterThan(12);
  expect(roots).toBeGreaterThan(10);
  expect(limbs).toBeGreaterThan(20);
  expect(largest).toBeLessThan(.32);
  expect(p.count / 3).toBeLessThan(830);
  tree.dispose();
});

test("the day and night shaders of the drive can share a scope", () => {
  const mat = surface("doral-arrival-details", "Arrival_StampedConcrete");
  const shader = {
    uniforms: {}, vertexShader: "#include <project_vertex>",
    fragmentShader: "#include <map_fragment>\n#include <dithering_fragment>",
  };
  mat.onBeforeCompile(shader as Parameters<typeof mat.onBeforeCompile>[0], {} as Parameters<typeof mat.onBeforeCompile>[1]);
  expect(shader.fragmentShader).toContain("vec2 court");
  expect(shader.fragmentShader).not.toContain("float court =");
  mat.dispose();
});

test("the cream finish has little relief and the tile courses follow each pitch", () => {
  const plaster = surface("doral-arrival-houses", "House_Stucco");
  const roof = surface("doral-arrival-houses", "House_Tile");
  expect(plaster.normalScale.x).toBeLessThan(.08);
  expect(plaster.aoMapIntensity).toBeLessThan(.65);
  expect(roof.customProgramCacheKey()).not.toBe(plaster.customProgramCacheKey());
  const shader = { uniforms: {}, vertexShader: "", fragmentShader: "#include <dithering_fragment>" };
  roof.onBeforeCompile(shader as Parameters<typeof roof.onBeforeCompile>[0], {} as Parameters<typeof roof.onBeforeCompile>[1]);
  expect(shader.fragmentShader).toContain("dot(roofAt.xz, across) / .25");
  expect(shader.fragmentShader).toContain("* slopeSec / .38");
  expect(shader.fragmentShader).toContain("colVis = 1. - smoothstep(.18, .55, fw.x)");
  expect(shader.fragmentShader).toContain("stepShadow");
  const flatSlope = clayRows("p", "N", "ink", "sunDir", "roofLay");
  expect(flatSlope).toContain("float tilt = length(roofLay)");
  expect(flatSlope).not.toContain("dFdx(lightPoint)");
  expect(sceneFragmentShader).toContain("vec3(1.10,.99,.81)*dot(shaded,vec3(.3,.6,.1)),sunGrade.y*(1.-nightGlow)");
  plaster.dispose();
  roof.dispose();
});

test("the shaded lawn and fronds retain indirect daylight as exposure changes", () => {
  for (const [part, name] of [["doral-arrival-details", "Arrival_BermudaLawnBlades"], ["royal-palm-a", "Frond"]] as const) {
    const mat = surface(part, name);
    const shader = { uniforms: {}, vertexShader: "", fragmentShader: "#include <dithering_fragment>" };
    mat.onBeforeCompile(shader as Parameters<typeof mat.onBeforeCompile>[0], {} as Parameters<typeof mat.onBeforeCompile>[1]);
    expect(shader.fragmentShader).toContain("(1. - uDoralNight) / max(uDoralExposure, .28)");
    mat.dispose();
  }
});

test("the bed and cut blades lose direct sun together at dusk", () => {
  for (const name of ["Arrival_BermudaLawn", "Arrival_BermudaLawnBlades"]) {
    const mat = surface("doral-arrival-details", name);
    const shader = { uniforms: {}, vertexShader: "", fragmentShader: "#include <dithering_fragment>" };
    mat.onBeforeCompile(shader as Parameters<typeof mat.onBeforeCompile>[0], {} as Parameters<typeof mat.onBeforeCompile>[1]);
    expect(shader.fragmentShader).toContain("smoothstep(.30, .92, uDoralSunStrength)");
    expect(shader.fragmentShader).toContain("mowing");
    mat.dispose();
  }
});
