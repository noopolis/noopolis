import assert from "node:assert/strict";
import { test } from "vitest";
import { BufferGeometry, Group, Mesh, Scene, Vector4, type WebGLRenderer } from "three";
import { AxisCamera, type AxisView } from "./axis-camera.ts";
import { SceneMaterials } from "./scene-material.ts";
import { TreeLayer } from "./tree-material.ts";
import { Atlas } from "./impostor-atlas.ts";

test("the two halves of a fade stay on the same city pixels across integer drags", () => {
  const view: AxisView = { w: 1440, h: 900, scale: 10, ox: 2879.047, oy: 461.31, right: [1, 0, 0], down: [0, 0, 1], front: [0, 1, 0] };
  const scene = new Scene(), camera = new AxisCamera(), geometry = new BufferGeometry(), mesh = new Mesh(geometry);
  const materials = new SceneMaterials(), solid = materials.model(true, "solid"), trees = new TreeLayer(solid);
  const atlas = new Atlas({ x: 0, y: 0, z: 0, radius: 5 }, false, solid, new Vector4());
  for (const ratio of [1, 2]) {
    const renderer = { getCurrentViewport: (v: Vector4) => v.set(0, 0, ratio * view.w, ratio * view.h) } as unknown as WebGLRenderer;
    for (const move of [0, 1, 7, 32, -17]) {
      camera.set({ ...view, ox: view.ox + move, oy: view.oy - 3 * move }, 200);
      for (const material of [trees.colour, materials.faded(materials.facade(), -.5), materials.faded(solid, .5), materials.split(solid), atlas.material]) {
        material.onBeforeRender(renderer, scene, camera, geometry, mesh, new Group());
        const phase = material.uniforms["lodOrigin"]?.value;
        assert.ok(phase);
        assert.equal((move * ratio - phase.x) & 3, -Math.round((view.ox - view.w / 2) * ratio) & 3);
        assert.equal((3 * move * ratio - phase.y) & 3, -Math.round((view.h / 2 - view.oy) * ratio) & 3);
      }
    }
  }
  trees.dispose(); atlas.dispose(); materials.dispose(); geometry.dispose();
});
