import { expect, test } from "vitest";
import { BufferGeometry, Float32BufferAttribute, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { addLawnBlades, LAWN_BLADES } from "./doral-lawn-blades.ts";

test("the full width of every mown tuft clears even an oblique kerb", () => {
  const root = new Group();
  function patch(name: string, from: number, to: number): void {
    const geometry = new BufferGeometry();
    const points = [18, 60].flatMap(x => [x, 0, x - 46 + from, x, 0, x - 46 + to]);
    geometry.setAttribute("position", new Float32BufferAttribute(points, 3));
    geometry.setIndex([0, 1, 2, 1, 3, 2]);
    root.add(new Mesh(geometry, new MeshStandardMaterial({ name })));
  }
  patch("Arrival_BermudaLawn", -48, 0);
  patch("Arrival_GraniteKerb", 0, .13);
  addLawnBlades(root);
  const grass = root.getObjectByName(LAWN_BLADES);
  if (!(grass instanceof InstancedMesh)) throw Error("missing grass");
  const matrix = new Matrix4(), p = new Vector3(), pos = grass.geometry.getAttribute("position");
  let overlap = -Infinity, tallest = 0;
  for (let i = 0; i < grass.count; i++) {
    grass.getMatrixAt(i, matrix);
    for (let j = 0; j < pos.count; j++) {
      p.fromBufferAttribute(pos, j).applyMatrix4(matrix);
      overlap = Math.max(overlap, p.z - p.x + 46);
      tallest = Math.max(tallest, p.y);
    }
  }
  expect(grass.count).toBeGreaterThan(1000);
  expect(overlap).toBeLessThan(0);
  expect(tallest).toBeLessThan(.065);
  grass.dispose();
  for (const child of root.children) if (child instanceof Mesh) {
    child.material.map?.dispose();
    child.material.dispose();
    child.geometry.dispose();
  }
});

test("closing the arrival lawn seam snaps the open island edge watertightly onto the curb corner", () => {
  const root = new Group();
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute([
    28, 0.300, 9.20, 56, 0.393, 4.93, 54.49, 0.393, 4.11,
    28, 0.300, 14.0, 56, 0.301, 5.20, 28, 0.300, 9.20,
  ], 3));
  root.add(new Mesh(geometry, new MeshStandardMaterial({ name: "Arrival_BermudaLawn" })));
  addLawnBlades(root);
  const pos = geometry.getAttribute("position");
  expect(pos.getX(4)).toBeCloseTo(56, 3);
  expect(pos.getY(4)).toBeCloseTo(0.393, 3);
  expect(pos.getZ(4)).toBeCloseTo(4.93, 3);
  for (const child of root.children) if (child instanceof Mesh) {
    child.material.map?.dispose();
    child.material.dispose();
    child.geometry.dispose();
  }
});
