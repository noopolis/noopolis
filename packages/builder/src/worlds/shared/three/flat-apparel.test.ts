import assert from "node:assert/strict";
import { test } from "vitest";
import { BufferAttribute, Mesh, RawShaderMaterial, type Object3D } from "three";
import { clothes, Spectacles } from "./flat-apparel.ts";

test("sleepwear reads the same bone indices in both solid and hair-edge passes, leaving the crowd alone", () => {
  const basis = new RawShaderMaterial({ vertexShader: "void main(){ivec4 j=bones();}", fragmentShader: "void main(){  fragColor=vec4(cityLight(toScreen(c),N,vRoom),1.);}" });
  const a = basis.clone(), b = basis.clone(), actor = new Mesh(undefined, [a, b]), sleeping = { value: 0 };
  const foam = { value: .65 };
  const eyelids = { value: 1 };
  clothes(actor, sleeping, true, foam, eyelids);
  sleeping.value = 1;
  for (const material of actor.material) {
    assert.equal(material.uniforms["inBed"]!.value, 1);
    assert.ok(material.vertexShader.includes("garment=vec4"));
    assert.equal(material.uniforms["lather"], foam);
    assert.equal(material.uniforms["eyelids"], eyelids);
    assert.ok(material.fragmentShader.includes("eyelids>.5"));
    assert.ok(material.fragmentShader.includes("roomLight(skyWorld,N) : indoorLight(N,false)"));
    assert.ok(!material.fragmentShader.includes("cityLight(toScreen(c)"));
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

test("foam breaks into knuckle, web and wrist patches with clear skin between them", () => {
  const material = new RawShaderMaterial({ uniforms: { nearSpan: { value: [0, 1] } } });
  const actor = new Mesh(undefined, material), geometry = actor.geometry;
  const samples = [
    [.438, 1.001, .152, 10], [.48, .949, .221, 12], [.486, .94, .182, 16],
    [.46, .988, .157, 10], [.49, .91, .245, 14], [.438, 1.001, .152, 8],
  ];
  for (const sign of [-1, 1]) {
    const xyz = samples.flatMap(([x, y, z]) => [sign * x!, y!, z!, 1]);
    const joints = samples.flatMap(([, , , j]) => [j! + (sign < 0 ? 24 : 0), 0, 0, 0]);
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(xyz), 4));
    geometry.setAttribute("joints", new BufferAttribute(new Uint8Array(joints), 4));
    clothes(actor, { value: 0 }, false);
    const mask = geometry.getAttribute("foam");
    for (const i of [0, 1, 2]) assert.ok(mask.getX(i) > .25, "missing patch " + i);
    for (const i of [3, 4, 5]) assert.equal(mask.getX(i), 0);
    geometry.deleteAttribute("foam");
  }
  geometry.dispose(); material.dispose();
});

test("the dressed resident takes light from the same windows and lamps as the room", async () => {
  const { crowdFragment, crowdVertex } = await import("./library/shader.ts");
  const material = new RawShaderMaterial({
    uniforms: { homeField: { value: null } }, vertexShader: crowdVertex(true), fragmentShader: crowdFragment(true),
  });
  const actor = new Mesh(undefined, material);
  clothes(actor, { value: 1 }, false);
  assert.ok(material.fragmentShader.includes("homeLightAt(skyWorld,N)"));
  assert.ok(!material.fragmentShader.includes("fragColor=vec4(cityLight"));
  assert.ok(material.vertexShader.includes("float lapel="));
  actor.geometry.dispose(); material.dispose();
});
