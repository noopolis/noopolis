import { describe, expect, it } from "vitest";
import { InstancedBufferGeometry } from "three";
import { DOT_INSTANCE_FLOATS, eyeCamera, sceneCamera, writeDotInstance } from "../layout/index.ts";
import { Occlusion } from "./occlusion.ts";
import { TileOcclusion } from "./tile-occlusion.ts";
import { InstanceOcclusion } from "./instance-occlusion.ts";
import { MapTile } from "./map-tile.ts";
import { TreeDraws } from "./tree-draws.ts";
import { TREE_CARD } from "./tree-field.ts";
import { DotDraws } from "./dot-draws.ts";
import { BodyDraws } from "./body-draws.ts";
import type { BodyInstance, SceneFrame, TileDraw } from "./scene-frame.ts";
import { trafficInstanceFloats } from "./shader-chunks.ts";

const view = eyeCamera([0,2,0], 0, 0, 70, 800, 450);
const wall = new Float32Array([-4,-5,0,5, 4,-5,0,5]);
const triangle = new Float32Array([-.1,0,0,1,1,1, .1,0,0,1,1,1, 0,.25,0,1,1,1]);
function facade(code = 0): MapTile {
  const values = [0,1,2,0,2,3].flatMap(k => [k === 1 || k === 2 ? 4 : -4,k < 2 ? 0 : 5,-5,1,1,1,0,0,5,code]);
  return new MapTile(2,0,0,{ flats: new Float32Array(), facades: new Float32Array(values) });
}
function frame(draw: TileDraw): SceneFrame {
  return { view, reach: 300, ratio: 1, lighting: { gain: [1,1,1], glow: 1 }, base: null, traffic: [], layers: [],
    atmosphere: null, districts: null, backdrop: { tiles: [draw], released: [], ghosts: null } };
}

describe("current-frame occlusion", () => {
  it("only drops a box entirely beyond the wall, inside the wall's edges", () => {
    const test = new Occlusion();
    test.begin(view, 300);
    test.wall(wall, 0);
    expect(test.box(0,2,-10,1,1,1)).toBe(true);
    expect(test.box(0,2,-6,1,1,1)).toBe(false);
    expect(test.box(0,2,-4,1,1,1)).toBe(false);
    expect(test.box(8,2,-10,1,1,1)).toBe(false);
    expect(test.box(0,7,-10,1,1,1)).toBe(false);
    test.begin(eyeCamera([10,2,0],.65,0,70,800,450),300);
    test.wall(wall,0);
    expect(test.box(0,2,-10,1,1,1)).toBe(false);
  });

  it("keeps a sub-cell slit clear and rejects near-plane crossings", () => {
    const test = new Occlusion();
    test.begin(view,300);
    test.wall(new Float32Array([-4,-5,0,5,-.001,-5,0,5]),0);
    test.wall(new Float32Array([.001,-5,0,5,4,-5,0,5]),0);
    test.wall(new Float32Array([-4,-5,0,5,4,.1,0,5]),0);
    expect(test.box(0,2,-10,.01,.01,.01)).toBe(false);
    expect(test.box(-3,2,-10,.01,.01,.01)).toBe(true);
  });

  it("ignores cut, dithered and red-window facades, and never hides the occluder itself", () => {
    const solid = facade(), red = facade(64), tiles = new TileOcclusion();
    for (const tile of [solid,red]) tiles.capture(tile,tile.take()!);
    const draw = { tile: solid, flats: [], facades: [] };
    const hidden = (d: TileDraw): boolean => {
      tiles.begin(frame(d), false);
      return tiles.active!.box(0,2,-10,1,1,1);
    };
    expect(hidden(draw)).toBe(true);
    expect(tiles.holes(draw,"wall",[])).toEqual([]);
    expect(hidden({ ...draw, fade: .5 })).toBe(false);
    expect(hidden({ ...draw, facades: [[0,6]] })).toBe(false);
    expect(hidden({ ...draw, tile: red })).toBe(false);
  });

  it("reprojects useful walls and never reuses a stale depth after moving", () => {
    const solid = facade(), tiles = new TileOcclusion();
    tiles.capture(solid, solid.take()!);
    const f = frame({ tile: solid, flats: [], facades: [] });
    for (let i = 0; i < 10; i++) {
      f.view = i === 1 ? eyeCamera([10,2,0],.65,0,70,800,450) : view;
      tiles.begin(f, false);
      const hidden = tiles.active!.box(0,2,-10,1,1,1);
      if (i === 1) expect(hidden).toBe(false);
      if (i === 0 || i >= 7) expect(hidden).toBe(true);
    }
  });

  it("reveals through the open window grid on the frame it appears", () => {
    const solid = facade(), tiles = new TileOcclusion();
    tiles.capture(solid, solid.take()!);
    const f = frame({ tile: solid, flats: [], facades: [] });
    for (const x of [10, -1, 10]) {
      f.backdrop!.openWindows = { key: String(x), origin: [x, -6], size: 1, cell: 2, bits: new Uint8Array([1,0,0,0]) };
      tiles.begin(f, false);
      expect(tiles.active!.box(0,2,-10,1,1,1)).toBe(x === 10);
    }
  });

  it("culls hidden ground, building and detail ranges, retaining cutaway holes on reveal", () => {
    const solid = facade(), tiles = new TileOcclusion();
    const flats = triangle.slice();
    for (let i = 0; i < flats.length; i += 6) { flats[i+1]! += 2; flats[i+2] = -12; }
    const ground = new Float32Array([0,2,-12,1,1,1,0, .1,2,-12,1,1,1,0, 0,2,-13,1,1,1,0]);
    const hidden = new MapTile(3,0,0,{ flats, ground });
    for (const tile of [solid,hidden]) tiles.capture(tile,tile.take()!);
    const draw = { tile: hidden, flats: [], facades: [] };
    const f = frame({ tile: solid, flats: [], facades: [] });
    f.view = sceneCamera([-10,10,-10,10],6,{ yaw: 0, tilt: .14, zoom: 1, orbitPan: { x: 0,y: 0 } },800,450);
    tiles.begin(f,false);
    expect(tiles.groundHidden(hidden,0)).toBe(true);
    expect(tiles.holes(draw,"flat",[])).toEqual([[0,3]]);
    f.backdrop = null;
    tiles.begin(f,false);
    expect(tiles.groundHidden(hidden,0)).toBe(false);
    expect(tiles.holes(draw,"flat",[[0,3]])).toEqual([[0,3]]);
  });

  it("compacts far walkers without mutating their source on the next frame", () => {
    const dots = new DotDraws(), test = new Occlusion();
    const data = new Float32Array(DOT_INSTANCE_FLOATS*2);
    writeDotInstance(data,0,0,2,-10,"coral",1,false);
    writeDotInstance(data,DOT_INSTANCE_FLOATS,0,2,-3,"blue",1,false);
    for (const blocked of [true,false]) {
      test.begin(view,300);
      if (blocked) test.wall(wall,0);
      const mesh = dots.prepare({ data, count: 2 },view,300,{ gain: [1,1,1], glow: 0 },test);
      expect(mesh?.geometry).toBeInstanceOf(InstancedBufferGeometry);
      const g = mesh!.geometry as InstancedBufferGeometry;
      expect(g.instanceCount).toBe(blocked ? 1 : 2);
      expect(g.getAttribute("dotPosSize").getZ(0)).toBe(blocked ? -3 : -10);
    }
    dots.dispose();
  });

  it("shortens trees and moving batches only after shadows, and restores them on the reveal frame", () => {
    const visibility = new InstanceOcclusion(), trees = new TreeDraws(), bodies = new BodyDraws();
    visibility.active = new Occlusion();
    trees.visibility = bodies.visibility = visibility;
    const stride = trafficInstanceFloats, data = new Float32Array(stride*2);
    const items: BodyInstance[] = [-10,-3].map((z,i) => {
      data.set([0,2,z,1,1,0,0,0,0,0,8,1,1],i*stride);
      return { shape: triangle, at: [0,2,z], scale: 1, turn: [1,0], step: 0, ink: [1,1,1], deformation: null };
    });
    const batch = { source: { stride }, instances: data, groups: [{ model: triangle, trees: new Int32Array([0,1]) }] };
    for (const blocked of [true,false,true]) {
      visibility.active.begin(view,300);
      if (blocked) visibility.active.wall(wall,0);
      bodies.begin();
      const parts = [...trees.draw(batch), ...bodies.draw(items)];
      expect(parts.map(p => p.instanceCount)).toEqual([2,2]);
      visibility.afterShadows();
      for (const part of parts) {
        expect(part.instanceCount).toBe(blocked ? 1 : 2);
        expect(part.getAttribute("itemAtScale").getZ(0)).toBe(blocked ? -3 : -10);
      }
      bodies.end();
    }
    trees.dispose();
    bodies.dispose();
  });
});

it("keeps tree fade coverage with each reordered caster through an occlusion and reveal", () => {
  const visibility = new InstanceOcclusion(), trees = new TreeDraws();
  trees.visibility = visibility;
  const stride = trafficInstanceFloats, data = new Float32Array(stride * 3);
  for (const [i, z] of [-10, -3, -9].entries()) {
    data.set([0, 2, z, 1, 1, 0, .6, 0, 0, 0, 8, 1, 1, .3], i * stride);
    data[i * stride + 24] = 1;
  }
  const ids = new Int32Array([0, 1, 2]), coverage = new Uint8Array([4, 12, 8]);
  const groups = [triangle, TREE_CARD].map(model => ({ model, trees: ids, coverage }));
  const batch = { source: { stride }, instances: data, groups };
  for (const blocked of [true, false, true]) {
    visibility.active = blocked ? new Occlusion() : null;
    visibility.active?.begin(view, 300);
    visibility.active?.wall(wall, 0);
    const meshes = trees.draw(batch);
    for (const geometry of meshes) {
      expect(geometry.instanceCount).toBe(3);
      const positions = geometry.getAttribute("itemAtScale"), shares = geometry.getAttribute("itemIdle");
      for (let i = 0; i < 3; i++)
        expect(shares.getW(i)).toBe(positions.getZ(i) === -3 ? .75 : positions.getZ(i) === -10 ? .25 : .5);
    }
    visibility.afterShadows();
    for (const mesh of meshes) {
      expect(mesh.instanceCount).toBe(blocked ? 1 : 3);
      expect(mesh.getAttribute("itemAtScale").getZ(0)).toBe(blocked ? -3 : -10);
    }
  }
  expect([...coverage]).toEqual([4, 12, 8]);
  expect([...ids]).toEqual([0, 1, 2]);
  trees.dispose();
});

it("keeps a wide card whose crown can extend past a wall", () => {
  const visibility = new InstanceOcclusion();
  visibility.active = new Occlusion();
  visibility.active.begin(view, 300);
  visibility.active.wall(wall, 0);
  const data = new Float32Array(trafficInstanceFloats);
  data.set([6, 2, -10, 1, 1, 0, .6, 0, 0, 0, 8, 1, 1, .3]);
  data[24] = 1;
  const group = { model: TREE_CARD, trees: new Int32Array([0]) };
  expect(visibility.trees(group, data, trafficInstanceFloats)[1]).toBe(0);
  data[6] = 2;
  expect(visibility.trees(group, data, trafficInstanceFloats)[1]).toBe(1);
});
