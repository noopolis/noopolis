// The Doral entrance draws few pieces, only where the camera looks, and its shadow map only when it has to.
import { BoxGeometry, DirectionalLight, Group, InstancedMesh, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, PerspectiveCamera, type WebGLRenderer } from "three";
import { expect, test, vi } from "vitest";
import { DoralPartBatches, type Stand } from "./doral-part-batches.ts";
import { DORAL_PLACEMENTS, type DoralPlacement } from "./doral-entrance-placements.ts";
import { doralPart } from "./doral-part-pieces.ts";

const box = (name: string, color: number, x: number): Mesh => {
  const mesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ name, color }));
  mesh.position.x = x; mesh.castShadow = true;
  return mesh;
};
function car(): Group {
  const root = new Group(), mirrored = box("trim", 0x222222, 2), lamp = new Mesh(new BoxGeometry(1, 1, 1), new MeshPhysicalMaterial({ name: "lamp", transmission: 1, transparent: true }));
  mirrored.scale.x = -1; lamp.castShadow = true;
  return root.add(box("mat_body", 0x090b0f, 0), box("trim", 0xff0000, 1), mirrored, lamp);
}
const stand = (x: number, paint: number): Stand => ({ spec: { ...DORAL_PLACEMENTS[0]!, part: "car", paint } satisfies DoralPlacement, at: new Matrix4().makeTranslation(x, 0, -10), shown: true, batch: "car:mid" });

test("a car is one piece a paint and one shadow, and its glass does not draw the scene twice", () => {
  const { pieces, casts } = doralPart(car(), true);
  expect(pieces.map(({ material }) => material.name)).toEqual(["mat_body", "trim", "lamp"]);
  expect((pieces[2]!.material as MeshPhysicalMaterial).transmission).toBe(0);
  expect(casts).toHaveLength(1);
  expect(casts[0]!.geometry.getIndex()!.count).toBe(4 * 36);
  // The mirrored box still turns its sides out.
  const { geometry } = pieces[1]!, at = geometry.getAttribute("position"), normal = geometry.getAttribute("normal"), index = geometry.getIndex()!;
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((axis) => at.getComponent(index.getX(i + k), axis))) as [number[], number[], number[]];
    const u = b.map((v, k) => v - a[k]!), w = c.map((v, k) => v - a[k]!), n = [0, 1, 2].map((k) => u[(k + 1) % 3]! * w[(k + 2) % 3]! - u[(k + 2) % 3]! * w[(k + 1) % 3]!);
    expect(n.reduce((sum, v, k) => sum + v * normal.getComponent(index.getX(i), k), 0)).toBeGreaterThan(0);
  }
});

test("only cars in view are drawn, each in its own paint, and the shadow map is drawn again only after a change", () => {
  const stands = [stand(0, 0xff0000), stand(1, 0x00ff00), stand(500, 0x0000ff)], batches = new DoralPartBatches(stands), camera = new PerspectiveCamera(50, 1, 0.1, 1000);
  batches.add("car:mid", "car", doralPart(car(), true)).ready();
  camera.updateMatrixWorld();
  batches.look(camera);
  const [body] = batches.group.children[0]!.children as [InstancedMesh];
  expect(body.count).toBe(2);
  expect([...body.instanceColor!.array].slice(0, 6)).toEqual([0, 1, 0, 1, 0, 0]);

  const render = vi.fn(), renderer = { render, shadowMap: { autoUpdate: true, needsUpdate: false } } as unknown as WebGLRenderer, sun = new DirectionalLight();
  sun.castShadow = true; sun.position.set(10, 10, 0);
  for (let frame = 0; frame < 3; frame++) batches.shade(renderer, sun);
  expect(render).toHaveBeenCalledTimes(1);
  sun.position.set(10, 10.1, 0); batches.shade(renderer, sun);
  batches.set(stands[0]!, "car:mid", false); batches.shade(renderer, sun);
  expect(render).toHaveBeenCalledTimes(3);
  sun.position.set(10, 10.2, 0); batches.shade(renderer, sun, false);
  expect(render).toHaveBeenCalledTimes(3);
});

test("plain paints of a car share a draw and keep their gloss; walls toned brighter than white stay apart", () => {
  const dull = box("tyre", 0x111111, 3), wall = box("wall", 0xffffff, 0), other = box("wall", 0xffffff, 1);
  Object.assign(dull.material as MeshStandardMaterial, { roughness: 0.5, metalness: 0.25 });
  const plain = doralPart(car().add(dull), true).pieces[1]!, gloss = plain.geometry.getAttribute("gloss");
  expect([gloss.getX(0), gloss.getY(0), gloss.getX(gloss.count - 1), gloss.getY(gloss.count - 1)]).toEqual([1, 0, 0.5, 0.25]);
  (wall.material as MeshStandardMaterial).color.setRGB(5, 4, 3); (other.material as MeshStandardMaterial).color.setRGB(12, 11, 14);
  expect(doralPart(new Group().add(wall, other), false).pieces).toHaveLength(2);
});
