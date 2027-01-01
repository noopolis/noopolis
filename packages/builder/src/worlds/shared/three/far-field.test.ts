import { expect, it, vi } from "vitest";
import { BufferAttribute, InterleavedBufferAttribute, type BufferGeometry, type Material } from "three";
import { paintTile } from "./scene-renderer-parts.ts";
import { TileOcclusion } from "./tile-occlusion.ts";
import type { ShadowCaster } from "./sun-shadow-pass.ts";
import { FarField } from "./far-field.ts";
import { SceneMaterials } from "./scene-material.ts";
import { instanceStream } from "./tree-draws.ts";
import { MapTile } from "./map-tile.ts";
import { VertexRanges } from "./vertex-ranges.ts";

const frame = (scale: number) => ({
  view: { right: [1, 0, 0], down: [0, 0, 1], front: [0, 1, 0], scale, ox: 50, oy: 50, w: 100, h: 100 } as const,
  ratio: 2, backdrop: { tiles: [], released: [], ghosts: null },
});
const model = new Float32Array([-1, 0, 0, 1, 1, 1, 1, 0, 0, 1, 1, 1, 0, 1, 0, 1, 1, 1]);
function setup() {
  const renderer = { getRenderTarget: () => null, setRenderTarget: vi.fn(), clear: vi.fn(), render: vi.fn() };
  const materials = new SceneMaterials(), far = new FarField(renderer, materials);
  return { renderer, materials, far };
}

it("zooms indexed traffic from a card through complementary coverage to the original geometry", () => {
  const { renderer, materials, far } = setup();
  const { geometry, stream } = instanceStream(model, 1);
  geometry.setIndex(new BufferAttribute(Uint16Array.of(0, 1, 2), 1));
  geometry.instanceCount = 1;
  stream.array[3] = stream.array[4] = 1;
  stream.array[13] = 4;
  const draw = (scale: number) => {
    far.begin(frame(scale));
    const draws: BufferGeometry[] = [];
    far.draw(geometry, materials.model(true, "solid"), g => draws.push(g));
    return draws;
  };
  expect(draw(1)[0]!.getAttribute("position").count).toBe(6);
  const attr = draw(1)[0]!.getAttribute("particleAlpha");
  if (!(attr instanceof InterleavedBufferAttribute)) throw Error("missing instance coverage");
  const version = attr.data.version;
  draw(1);
  expect(attr.data.version).toBe(version);
  stream.array[3] = 4;
  stream.needsUpdate = true;
  expect(draw(1)).toEqual([geometry]);
  stream.array[3] = 1;
  stream.needsUpdate = true;
  const [body, card] = draw(1.8);
  expect(body!.index!.count).toBe(3);
  const near = body!.getAttribute("particleAlpha").getX(0), away = card!.getAttribute("particleAlpha").getX(0);
  expect(near).toBeGreaterThan(0);
  expect(away).toBeLessThan(0);
  expect(near - away).toBeCloseTo(1);
  expect(draw(4)).toEqual([geometry]);
  expect(renderer.render).toHaveBeenCalledTimes(1);
  expect(renderer.setRenderTarget).toHaveBeenLastCalledWith(null);
  far.dispose();
  materials.dispose();
});

it("replaces only the landmark span and reuses a still view's depth and normal sample", () => {
  const { renderer, materials, far } = setup();
  const tile = new MapTile(2, 0, 0, { flats: new Float32Array(54), landmarks: [{ start: 3, model }] });
  const ranges = new VertexRanges([["position", 3], ["color", 3]]);
  const emit = vi.fn();
  for (const scale of [1, 2]) {
    far.begin(frame(scale));
    expect(far.landmarks(tile, ranges, emit)).toEqual([[3, 6]]);
  }
  expect(emit).toHaveBeenCalledTimes(2);
  expect(renderer.render).toHaveBeenCalledTimes(1);
  // A still view sends nothing to the card again: the still city (still-layer.ts) would be drawn anew each time.
  const card = emit.mock.lastCall![0] as BufferGeometry, version = (card.getAttribute("particleAlpha") as InterleavedBufferAttribute).data.version;
  far.begin(frame(2)); far.landmarks(tile, ranges, emit);
  expect(emit).toHaveBeenCalledTimes(3);
  expect((card.getAttribute("particleAlpha") as InterleavedBufferAttribute).data.version).toBe(version);
  far.dispose();
  materials.dispose();
});

it("borrows a fully distant tree group's instance buffer and leaves it intact when the cards retire", () => {
  const { materials, far } = setup();
  const crown = new Float32Array(Array.from({ length: 10 }, () => [...model]).flat());
  const { geometry, stream } = instanceStream(crown, 2);
  geometry.instanceCount = 2;
  for (const i of [0, stream.stride]) {
    stream.array[i + 3] = stream.array[i + 4] = stream.array[i + 11] = 1;
    stream.array[i + 10] = 8;
  }
  const draw = (scale: number) => {
    far.begin(frame(scale));
    const draws: BufferGeometry[] = [];
    far.draw(geometry, materials.model(true, "solid"), g => draws.push(g));
    return draws;
  };
  const [card] = draw(1);
  expect(card!.getAttribute("itemAtScale")).toBe(geometry.getAttribute("itemAtScale"));
  expect(card!.getAttribute("position").count).toBe(6);
  expect(draw(.8)[0]).toBe(card);
  expect(draw(1.8)).toHaveLength(2);
  expect(draw(1)[0]).toBe(card);
  stream.array[3] = 5;
  stream.needsUpdate = true;
  expect(draw(1)).toHaveLength(2);
  far.dispose();
  expect(card!.hasAttribute("itemAtScale")).toBe(false);
  expect(geometry.hasAttribute("itemAtScale")).toBe(true);
  materials.dispose();
});

it("skips card work for mid and low views, even for an object small enough to bake", () => {
  const { materials, renderer, far } = setup();
  const { geometry, stream } = instanceStream(model, 1);
  geometry.instanceCount = 1;
  stream.array[3] = .01;
  stream.array[4] = 1;
  const source = materials.model(true, "solid"), emit = vi.fn();
  const tile = new MapTile(2, 0, 0, { flats: model, landmarks: [{ start: 0, model }] });
  const ranges = new VertexRanges([["position", 3], ["color", 3]]);
  for (const [scale, elevation] of [[4, .42], [1, .28], [1, .09]] as const) {
    const input = frame(scale);
    far.begin({ ...input, view: { ...input.view, front: [0, Math.sin(elevation), Math.cos(elevation)] } });
    expect(far.active).toBe(false);
    expect(far.landmarks(tile, ranges, emit)).toEqual([]);
    far.draw(geometry, source, emit);
    expect(emit).toHaveBeenCalledExactlyOnceWith(geometry, source);
    emit.mockClear();
  }
  expect(renderer.render).not.toHaveBeenCalled();
  expect(source.defines["INSTANCE_FADE"]).toBeUndefined();
  far.dispose();
  materials.dispose();
});

it("changes the dither on a tilt with no zoom or instance edits, then retires the idle atlas", () => {
  const { materials, renderer, far } = setup();
  const { geometry, stream } = instanceStream(model, 1);
  geometry.instanceCount = 1;
  stream.array[3] = .1;
  stream.array[4] = 1;
  const source = materials.model(true, "solid"), input = frame(1);
  function draw(frontY: number) {
    far.begin({ ...input, view: { ...input.view, front: [0, frontY, Math.sqrt(1 - frontY * frontY)] } });
    const calls: [BufferGeometry, Material][] = [];
    far.draw(geometry, source, (part, pass) => calls.push([part, pass]));
    return calls;
  }
  expect(draw(.45)).toHaveLength(1);
  for (const y of [.375, .35, .325]) {
    const calls = draw(y);
    expect(calls).toHaveLength(2);
    expect(calls[0]![1]).toBe(materials.split(source));
    expect(materials.split(source).defines["INSTANCE_FADE"]).toBe(1);
    expect(calls[0]![0].getAttribute("particleAlpha").getX(0)).toBeCloseTo((.4 - y) * 10);
    expect(calls[1]![0].getAttribute("particleAlpha").getX(0)).toBeCloseTo((.4 - y) * 10 - 1);
  }
  for (let i = 0; i < 60; i++) expect(draw(.25)).toEqual([[geometry, source]]);
  expect(renderer.render).toHaveBeenCalledTimes(1);
  draw(.45);
  expect(renderer.render).toHaveBeenCalledTimes(2);
  far.dispose();
  materials.dispose();
});

it("keeps the existing crossed tree cards without another bake, buffer or dither pass", () => {
  const { materials, renderer, far } = setup();
  const solid = materials.model(true, "solid");
  for (const faces of [6, 8]) {
    const crossed = new Float32Array(Array.from({ length: faces }, () => [...model]).flat());
    const { geometry, stream } = instanceStream(crossed, 2);
    geometry.instanceCount = 2;
    for (const i of [0, stream.stride]) {
      stream.array[i + 3] = i ? 1.8 : 1;
      stream.array[i + 4] = stream.array[i + 11] = 1;
      stream.array[i + 10] = 8;
    }
    const emit = vi.fn();
    far.begin(frame(1));
    far.draw(geometry, solid, emit);
    expect(emit).toHaveBeenCalledExactlyOnceWith(geometry, solid);
    geometry.dispose();
  }
  expect(renderer.render).not.toHaveBeenCalled();
  far.dispose();
  materials.dispose();
});

it("keeps the landmark in the shadow pass and respects cutaways when rendering cards", () => {
  const { materials, far } = setup();
  const flats = new Float32Array(54);
  const tile = new MapTile(2, 0, 0, { flats, landmarks: [{ start: 3, model }] });
  const ranges = new VertexRanges([["position", 3], ["color", 3]]);
  ranges.load(flats);
  const solid = materials.model(false, "solid"), visibility = new TileOcclusion();
  for (const cut of [false, true]) {
    const casters: ShadowCaster[] = [], meshes: number[] = [];
    let cards = 0;
    ranges.begin();
    far.begin(frame(1));
    const holes = cut ? [[3, 6] as const] : [];
    paintTile({ tile, flats: holes, facades: [] }, ranges, holes, solid, "flat", visibility, casters, (geometry, material) => {
      if (material === solid) meshes.push(geometry.drawRange.count);
      else cards++;
    }, null, far);
    expect(meshes).toEqual([3, 3]);
    expect(cards).toBe(cut ? 0 : 1);
    expect(casters.map(caster => caster.geometry.drawRange.count)).toEqual(cut ? [3, 3] : [9]);
  }
  ranges.release();
  far.dispose();
  materials.dispose();
});
