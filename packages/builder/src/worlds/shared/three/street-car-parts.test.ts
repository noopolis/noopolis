// Looks at the loose parts of every near car: no maker sign, whole lamps, round wheels on the ground.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Box3, Mesh, ShaderLib, Vector3, Vector4 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { beforeAll, test } from "vitest";
import { eyeDepth, eyeDepthUniform } from "./eye-depth.ts";
import { STREET_CAR_IDS, type StreetCarId } from "./street-car-catalog.ts";
import { loadCarModel } from "./street-car-models.ts";
import { OWN_PLATES, platesInto, RIGHT_STRIP_PART, STRIP_PART, streetCarMaterial, streetCarPart } from "./street-car-paint.ts";

interface Part { readonly material: string; readonly box: Box3; readonly triangles: readonly (readonly [Vector3, Vector3, Vector3])[] }
const cars = new Map<StreetCarId, Part[]>();

/** The parts of one mesh that hang together, with corners at the same place welded. */
function looseParts(mesh: Mesh): Part[] {
  const position = mesh.geometry.getAttribute("position"), index = mesh.geometry.getIndex()!;
  const places = new Map<string, number>(), points: Vector3[] = [], up: number[] = [];
  const weld = (i: number): number => {
    const v = new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
    const key = v.toArray().map((c) => Math.round(c * 2000)).join();
    let at = places.get(key);
    if (at === undefined) { places.set(key, at = points.length); up.push(at); points.push(v); }
    return at;
  };
  const root = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]!]!; return i; };
  const faces = Array.from({ length: index.count / 3 }, (_, f) => [0, 1, 2].map((k) => weld(index.getX(f * 3 + k))) as [number, number, number]);
  for (const [a, b, c] of faces) { up[root(a)] = root(b); up[root(b)] = root(c); }
  const groups = new Map<number, [Vector3, Vector3, Vector3][]>();
  for (const f of faces) {
    const key = root(f[0]), group = groups.get(key) ?? [];
    group.push([points[f[0]]!, points[f[1]]!, points[f[2]]!]); groups.set(key, group);
  }
  return [...groups.values()].map((triangles) => ({ material: (mesh.material as { name: string }).name, triangles, box: new Box3().setFromPoints(triangles.flat()) }));
}

beforeAll(async () => {
  await MeshoptDecoder.ready;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  for (const id of STREET_CAR_IDS) {
    const bytes = new Uint8Array(readFileSync(fileURLToPath(new URL(`./street-cars/${id}-near.glb`, import.meta.url))));
    const { scene } = await loader.parseAsync(bytes.buffer, "");
    const parts: Part[] = [];
    scene.updateMatrixWorld(true);
    scene.traverse((o) => { if (o instanceof Mesh) parts.push(...looseParts(o)); });
    cars.set(id, parts);
  }
});

test("no car keeps a maker sign, or a cover plate for one, in the middle of its nose or tail", () => {
  const found: string[] = [];
  for (const [id, parts] of cars) {
    const nose = Math.max(...parts.map((p) => p.box.max.z)), tail = Math.min(...parts.map((p) => p.box.min.z));
    for (const { material, box } of parts) {
      if (/plate|interior|light/.test(material)) continue;
      const size = box.getSize(new Vector3()), mid = box.getCenter(new Vector3());
      const atAnEnd = mid.z > nose - .35 || mid.z < tail + .35, badge = size.x > .05 && size.x < .36 && size.y > .045 && size.y < .27;
      if (atAnEnd && badge && Math.abs(mid.x) < .1 && size.x / size.y < 2.6 && size.y / size.x < 1.6) found.push(`${id} ${material} ${size.toArray().map((v) => v.toFixed(2)).join("x")}`);
    }
  }
  assert.deepEqual(found, []);
});

test("every lamp is whole: its outline is short for its surface", () => {
  const torn: string[] = [];
  for (const [id, parts] of cars) for (const lamp of ["car_headlight", "car_taillight"]) for (const side of [1, -1]) {
    let area = 0; const edges = new Map<string, number>(), ends = new Map<string, number>();
    for (const part of parts) if (part.material === lamp) for (const t of part.triangles) {
      if ((t[0].x + t[1].x + t[2].x) * side < 0) continue;
      area += t[1].clone().sub(t[0]).cross(t[2].clone().sub(t[0])).length() / 2;
      for (const [a, b] of [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]] as const) {
        const key = [a, b].map((v) => v.toArray().join()).sort().join("|");
        edges.set(key, (edges.get(key) ?? 0) + 1); ends.set(key, a.distanceTo(b));
      }
    }
    let outline = 0;
    for (const [key, uses] of edges) if (uses === 1) outline += ends.get(key)!;
    const ragged = outline / Math.sqrt(area);
    if (!(area > .009) || ragged > 16) torn.push(`${id} ${lamp} ${side} ${ragged.toFixed(1)}`);
  }
  assert.deepEqual(torn, []);
});

test("the wheels are round and all four stand on the ground", () => {
  const wrong: string[] = [];
  for (const [id, parts] of cars) for (const front of [1, -1]) for (const left of [1, -1]) {
    const wheel = new Box3();
    for (const p of parts) if (p.material === "car_tyre") for (const v of p.triangles.flat()) if (v.z * front > 0 && v.x * left > 0) wheel.expandByPoint(v);
    const size = wheel.getSize(new Vector3());
    if (Math.abs(size.z / size.y - 1) > .08 || Math.abs(wheel.min.y) > .015) wrong.push(`${id} ${size.z.toFixed(2)}x${size.y.toFixed(2)} at ${wheel.min.y.toFixed(3)}`);
  }
  assert.deepEqual(wrong, []);
});

test("a parked car takes its depth from the line every shader of the scene shares, so walls and trees hide it rightly", () => {
  const depth = { value: [0, 1, -2] }, uniforms = { eye: { value: new Vector3() }, light: { value: new Vector4() }, plate: { value: new Vector4() }, depth, night: {} };
  const shader = { uniforms: {} as Record<string, unknown>, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
  streetCarMaterial(null, uniforms, false).onBeforeCompile(shader as never, null as never);
  assert.ok(shader.vertexShader.includes(`#include <project_vertex>\n${eyeDepth}`));
  assert.ok(shader.vertexShader.includes(eyeDepthUniform));
  assert.equal(shader.uniforms["eyeDepth"], depth);
});

test("a plate's second strip lies on the plate at the end away from the first, and shows only where a city has both", async () => {
  for (const id of STREET_CAR_IDS) for (const lod of ["near", "mid", "far"] as const) {
    const { body } = await loadCarModel(id, lod, false), position = body.getAttribute("position"), part = body.getAttribute("carPart");
    for (const front of [1, -1]) {
      const reach = (row: number): [number, number] => {
        const across: number[] = [];
        for (let i = 0; i < position.count; i++) if (part.getX(i) === row && position.getZ(i) * front > 0) across.push(position.getX(i) * front);
        return [Math.min(...across), Math.max(...across)];
      };
      const [low, high] = reach(streetCarPart("car_plate_yellow")), first = reach(STRIP_PART), second = reach(RIGHT_STRIP_PART);
      assert.ok(Math.abs(first[0] - low) < .002 && Math.abs(second[1] - high) < .002 && second[0] - first[1] > .3, `${id} ${lod} ${front}`);
    }
  }
  const plate = new Vector4();
  platesInto(plate, undefined);
  assert.equal(plate.w, OWN_PLATES);
  platesInto(plate, { color: "#eceeec", strip: "both" });
  assert.equal(plate.w, 2);
  platesInto(plate, { color: "#eceeec", strip: "left" });
  assert.equal(plate.w, 1);
  platesInto(plate, { color: "#eceeec" });
  assert.equal(plate.w, 0);
});

test("a parked car takes the light of the street lamps beside it", () => {
  const lightMap = { value: null }, uniforms = { eye: { value: new Vector3() }, light: { value: new Vector4() }, plate: { value: new Vector4() }, depth: { value: [0, 1, -2] }, night: { lightMap } };
  const shader = { uniforms: {} as Record<string, unknown>, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
  streetCarMaterial(null, uniforms, false).onBeforeCompile(shader as never, null as never);
  const lit = /if \(nightGlow > 0\.\) \{([\s\S]*?)\n {2}\}/.exec(shader.fragmentShader)![1]!;
  // From the lamps round it like a bus, on the flank that faces them and on the roof, and with a sheen that black paint keeps.
  for (const part of ["lampLight(lightAt(carAt))", "nightSpill(carAt, normal)", "groundLamp(carAt.xz)", "+ NIGHT_SHEEN"]) assert.ok(lit.includes(part), part);
  assert.ok(shader.fragmentShader.indexOf("vec3 nightSpill(") < shader.fragmentShader.indexOf("nightSpill(carAt"));
  assert.equal(shader.uniforms["lightMap"], lightMap);
});
