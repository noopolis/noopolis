import assert from "node:assert/strict";
import { test } from "vitest";
import { Mesh, RawShaderMaterial, type Object3D } from "three";
import { clothes, Spectacles } from "./flat-apparel.ts";

test("sleepwear reads the same bone indices in both solid and hair-edge passes, leaving the crowd alone", () => {
  const basis = new RawShaderMaterial({ vertexShader: "void main(){ivec4 j=bones();}", fragmentShader: "void main(){  fragColor=vec4(cityLight(),1.);}" });
  const a = basis.clone(), b = basis.clone(), actor = new Mesh(undefined, [a, b]), sleeping = { value: 0 };
  const foam = { value: .65 };
  clothes(actor, sleeping, true, foam);
  sleeping.value = 1;
  for (const material of actor.material) {
    assert.equal(material.uniforms["inBed"]!.value, 1);
    assert.ok(material.vertexShader.includes("garment=vec4"));
    assert.equal(material.uniforms["lather"], foam);
    assert.ok(material.vertexShader.includes("j.x>=10 && j.x<30"));
    assert.ok(material.vertexShader.includes("j.x>=34 && j.x<54"));
    assert.ok(material.fragmentShader.includes("lather*smoothstep"));
    assert.ok(material.fragmentShader.includes("*417."));
    assert.ok(material.fragmentShader.includes("stubble"));
    material.dispose();
  }
  assert.equal(basis.uniforms["inBed"], undefined);
  actor.geometry.dispose(); basis.dispose();
});

test("reading glasses move with the head joint, reuse one mesh and release it", () => {
  const glasses = new Spectacles(), material = new RawShaderMaterial(), objects: Object3D[] = [];
  const data = new Int16Array(67 * 8), head = 54 * 8;
  data[head + 3] = 32767;
  const item = { at: [2, 0, 0], turn: [1, 0] } as const;
  glasses.show(objects, material, item, data, .5);
  const old = objects[0]!.matrixWorld.clone();
  data[head + 5] = 1000;
  glasses.show(objects, material, item, data, .5);
  assert.equal(objects[0], objects[1]);
  assert.ok(Math.abs(objects[0]!.matrixWorld.elements[13]! - old.elements[13]! - 2000 / 32767) < .0001);
  let freed = false;
  (objects[0] as Mesh).geometry.addEventListener("dispose", () => { freed = true; });
  glasses.dispose();
  assert.ok(freed);
  material.dispose();
});
