import { expect, it, vi } from "vitest";
import { BufferAttribute, InterleavedBufferAttribute, type BufferGeometry } from "three";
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
  far.dispose();
  materials.dispose();
});

it("borrows a fully distant tree group's instance buffer and leaves it intact when the cards retire", () => {
  const { materials, far } = setup();
  const { geometry, stream } = instanceStream(model, 2);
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
  stream.array[3] = 5;
  stream.needsUpdate = true;
  expect(draw(1)).toHaveLength(2);
  far.dispose();
  expect(card!.hasAttribute("itemAtScale")).toBe(false);
  expect(geometry.hasAttribute("itemAtScale")).toBe(true);
  materials.dispose();
});
