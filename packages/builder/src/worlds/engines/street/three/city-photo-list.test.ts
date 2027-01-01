// The list of a city's photo fronts comes on its own: the city stands as built until it is there, and never waits for it.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it, vi } from "vitest";
import { pinLook } from "../../../core/index.ts";
import type { MapTile } from "../../../shared/three/index.ts";
import { treeAssetsPending } from "../../../shared/three/tree-assets.ts";
import { backdropPainter } from "../../../shared/view/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { resetStreetTiles } from "../layout/city-street-tiles.ts";
import { cityBackdrop } from "./city-backdrop.ts";
import { amsterdamFile, drawUntil, streetThingsFirst, tilesStand } from "./city-photo-test-support.ts";

beforeEach(() => pinLook("detailed"));
afterEach(() => { pinLook(null); vi.unstubAllGlobals(); resetStreetTiles(); });

const HOUSE_LEVEL = 2;

it("builds the city while the list of its fronts is on its way, and fits the houses beside the fronts once it is there", async () => {
  const list = amsterdamFile("facades/manifest.json");
  await streetThingsFirst();
  let arrive = (): void => assert.fail("nobody asked for the list");
  vi.stubGlobal("fetch", () => new Promise((resolve) => { arrive = () => resolve(new Response(list)); }));
  const map = cityMap("amsterdam"), house = map.buildings[8474]!, backdrop = cityBackdrop(map, new Set()), painter = backdropPainter();
  const [x, z] = house.centre, scale = 12, w = 900, h = 700, front = [0, 0.8, 0.6] as const, down = [0, -0.6, 0.8] as const;
  const view = { right: [1, 0, 0], down, front, scale, ox: w / 2 - x * scale, oy: h / 2 - z * down[2] * scale, w, h } as const;
  const frame = (on = painter): MapTile[] => on.frame(backdrop, view, true)!.tiles.map((d) => d.tile);
  const homes = (tiles: readonly MapTile[]): MapTile[] => tiles.filter((t) => t.level === HOUSE_LEVEL);
  const settle = (on = painter, done = tilesStand): MapTile[] => drawUntil(() => frame(on), (tiles) => done(on) && homes(tiles).length > 0);
  // All that is left to do, beside the models of the trees, is to wait for the list.
  const onlyTheList = (on = painter): boolean => on.stats()!.pending - Number(treeAssetsPending()) === 1;

  const early = homes(settle(painter, onlyTheList));
  assert.ok(early.some((t) => t.spans?.has(house.index)), "the houses stand without the list");
  assert.ok(!tilesStand(painter), "a still waits for the list");

  arrive();
  await vi.waitFor(() => assert.ok(frame().length));
  await new Promise((resolve) => setTimeout(resolve, 50));
  const keys = new Set(early.map((t) => `${t.column}:${t.row}`));
  for (let i = 0; i < 200; i++) {
    const now = new Set(homes(frame()).map((t) => `${t.column}:${t.row}`));
    for (const key of keys) assert.ok(now.has(key), `house tile ${key} stays while its new self is built`);
  }
  const late = settle();
  assert.ok(late.some((t) => t.photoFacades.length), "the fronts come with the list");
  assert.ok(homes(late).some((t) => !early.includes(t)), "the houses beside a front are built anew");
  const sizes = (tiles: readonly MapTile[]): string[] => homes(tiles).map((t) => `${t.column}:${t.row} ${t.flats} ${t.facades}`).sort();
  const fresh = backdropPainter();
  assert.deepEqual(sizes(late), sizes(settle(fresh)), "as if the list had been there from the start");
  painter.clear();
  fresh.clear();
}, 120_000);
