import { BufferGeometry, MeshBasicMaterial } from "three";
import { expect, it } from "vitest";
import { eyeCamera, sceneCamera } from "../layout/index.ts";
import { TileOrder } from "./tile-order.ts";

it("batches disjoint opaque tiles but preserves every possible depth tie", () => {
  const view = sceneCamera([-100,100,-100,100],20,{ yaw: 0, tilt: .14, zoom: 2, orbitPan: { x: 0,y: 0 } },800,450);
  const a = new BufferGeometry(), b = new BufferGeometry(), material = new MeshBasicMaterial();
  const box = { x: 0,y: 2,z: 0,dx: 4,dy: 2,dz: 4 };
  const draws: BufferGeometry[] = [], order = new TileOrder(g => draws.push(g));
  order.begin(view,500,false);
  order.wall(a,material,box);
  order.before({ ...box,x: 40 },false);
  expect(draws).toEqual([]);
  order.wall(b,material,{ ...box,x: 40 });
  order.before({ ...box,x: 8.001 },false);
  expect(draws).toEqual([a,b]);
  order.wall(a,material,box);
  order.before({ ...box,x: 40 },true);
  expect(draws).toEqual([a,b,a]);
  order.begin(eyeCamera([0,2,0],0,0,60,800,450),500,false);
  order.wall(b,material,box);
  expect(draws).toEqual([a,b,a,b]);
});
