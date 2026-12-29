// The photo walls of one picture, drawn around the houses hidden this frame.
import assert from "node:assert/strict";
import type { BufferGeometry, WebGLRenderer } from "three";
import { it } from "vitest";
import { MapTile } from "./map-tile.ts";
import type { BackdropDraw, SceneFrame } from "./scene-frame.ts";
import type { SceneMaterials } from "./scene-material.ts";
import { paintTilePhotoFacades, type TileRanges } from "./scene-renderer-parts.ts";
import type { VertexRanges } from "./vertex-ranges.ts";

it("leaves an opened house out of the photo walls, their mirror image and their shadow", () => {
  const spans = new Map([[7, [0, 6]], [8, [6, 18]], [9, [18, 24]]] as const);
  const tile = new MapTile(4, 0, 0, { flats: new Float32Array(0), photoFacades: [{ zone: "z", spans, vertices: new Float32Array(24 * 12) }] });
  const ranges = { range: (from: number, count: number) => [from, from + count] } as unknown as VertexRanges;
  const held = new Map([[tile, [ranges, null, null, null, null, [ranges]] as unknown as TileRanges]]);
  const materials = { configurePhotoFacades() {}, keepPhotoFacades: () => new Map(), photoFacade: () => ({}), faded: () => ({}) } as unknown as SceneMaterials;
  const view = { right: [1, 0, 0], down: [0, 0, 1], scale: 10, ox: 0, oy: 0, w: 100, h: 100 } as unknown as SceneFrame["view"];
  const drawn = (hidden?: ReadonlySet<number>): unknown[][] => {
    const lists: unknown[][] = [[], [], []];
    const into = (i: number) => (geometry: BufferGeometry): void => void lists[i]!.push(geometry);
    const casters: { geometry: BufferGeometry }[] = [];
    const backdrop = { tiles: [{ tile, flats: [], facades: [] }], photoFacades: { city: "c", baseUrl: "", atlases: new Map() }, photoReady: new Set(["z"]), ...(hidden && { hidden }) };
    paintTilePhotoFacades({} as WebGLRenderer, view, backdrop as unknown as BackdropDraw, held, materials, into(0), into(1), casters as never);
    lists[2] = casters.map((c) => c.geometry);
    return lists;
  };
  const whole = [[0, 24]], around = [[0, 6], [18, 24]];
  assert.deepEqual(drawn(), [whole, whole, whole]);
  assert.deepEqual(drawn(new Set([8, 100])), [around, around, around]);
});
