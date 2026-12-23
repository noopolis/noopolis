import { BoxGeometry, BufferAttribute, DataTexture, Group, type Material, Mesh, MeshStandardMaterial, ShaderLib, Texture, type WebGLRenderer } from "three";
import { expect, it } from "vitest";
import { eyeDepth } from "./eye-depth.ts";
import { takeEyeDepth } from "./landmark-eye.ts";
import { dressHbf, isHbfModel } from "./landmark-hbf.ts";

const NAMES = ["GraniteHall", "GlassPortalOut", "GlassPortalIn", "GlassCurtain", "GlassVault", "HbfGlow", "HbfPaint", "PortalLetters", "TrainPartRed", "Steel"];

function station(): Group {
  const scene = new Group();
  for (const name of ["Hbf_MainHall", "Hbf_UpperStadtbahn", "Hbf_Tiefbahnhof", "Hbf_Shell"]) {
    const group = new Group();
    group.name = name;
    for (const paint of NAMES) {
      const box = new BoxGeometry();
      box.setAttribute("uv1", new BufferAttribute(new Float32Array(48), 2));
      group.add(new Mesh(box, new MeshStandardMaterial({ name: paint, transparent: paint.startsWith("Glass") })));
    }
    scene.add(group);
  }
  const map = new DataTexture(new Uint8Array(4), 1, 1);
  for (const picture of ["LmSky", "LmLamp", "UpperLmSky", "UpperLmLamp", "TiefLm"])
    scene.children[0]!.add(new Mesh(new BoxGeometry(), new MeshStandardMaterial({ name: `__Hbf${picture}`, map })));
  return scene;
}

it("knows the Hauptbahnhof by its groups", () => {
  expect(isHbfModel(station())).toBe(true);
  expect(isHbfModel(new Group().add(new Group()))).toBe(false);
});

it("gives every surface it draws the depth of the scene, whatever light the surface has", () => {
  const scene = station(), uniform = { value: [0, 1, -0.2] };
  const { materials } = dressHbf(scene, { renderer: {} as WebGLRenderer, sky: new Texture(), interior: new Texture() });
  for (const mat of materials) takeEyeDepth(mat, uniform);
  let drawn = 0;
  scene.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const mat = object.material as Material, shader = { uniforms: {} as Record<string, unknown>, ...ShaderLib.standard };
    expect(materials, mat.name).toContain(mat);
    mat.onBeforeCompile(shader as never, null as never);
    expect(shader.vertexShader.split("#include <project_vertex>")[1]!.trimStart().startsWith(eyeDepth), mat.name).toBe(true);
    drawn++;
  });
  expect(drawn).toBe(4 * NAMES.length);
});
