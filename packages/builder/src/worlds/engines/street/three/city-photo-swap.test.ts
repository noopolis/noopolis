// A house with a photo front draws once in every frame: as built until its picture is there, as photographed from then on.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "vitest";
import { pinLook } from "../../../core/index.ts";
import type { BackdropDraw, PhotoFacadesManifest, TileDraw } from "../../../shared/three/index.ts";
import { backdropPainter } from "../../../shared/view/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { mapBuildingId } from "../layout/city-map-visit.ts";
import { resetStreetTiles } from "../layout/city-street-tiles.ts";
import { cityBackdrop } from "./city-backdrop.ts";
import { amsterdamFile, drawUntil, streetThingsFirst } from "./city-photo-test-support.ts";
import { setPhotoFacadesManifest } from "./city-photo-state.ts";

beforeEach(() => pinLook("detailed"));
afterEach(() => { pinLook(null); setPhotoFacadesManifest("amsterdam", null); resetStreetTiles(); });

// The trees wait for their models, which a test has none of: what stays pending once every tile stands.
const HOUSE_LEVEL = 2, TREES_WAIT = 1;

/** Whether a tile draws a building's vertices: it has some, and they are not left out. */
function draws({ tile, flats, facades }: TileDraw, building: number): boolean {
  const span = tile.spans?.get(building);
  if (!span) return false;
  const whole = (from: number, to: number, out: readonly (readonly [number, number])[]): boolean => to > from && !out.some(([a, b]) => a <= from && b >= to);
  return whole(span[0], span[1], flats) || whole(span[2], span[3], facades);
}

it("never leaves a house open or draws it twice while its picture is late, fails or arrives", async () => {
  await streetThingsFirst();
  const map = cityMap("amsterdam");
  const manifest = JSON.parse(amsterdamFile("facades/manifest.json")) as PhotoFacadesManifest;
  setPhotoFacadesManifest("amsterdam", manifest);
  const zoneOf = new Map(manifest.edges.map((e) => [e.b, e.z])), backdrop = cityBackdrop(map, new Set()), painter = backdropPainter();
  const row = [...zoneOf].filter(([, zone]) => zone.startsWith("batch50_cam4")).map(([b]) => map.buildings[b]!);
  const [x, z] = [0, 1].map((i) => row.reduce((sum, b) => sum + b.centre[i as 0 | 1], 0) / row.length) as [number, number];
  const scale = 12, w = 1200, h = 900, front = [0, 0.8, 0.6] as const, down = [0, -0.6, 0.8] as const;
  const view = { right: [1, 0, 0], down, front, scale, ox: w / 2 - x * scale, oy: h / 2 - z * down[2] * scale, w, h } as const;
  const frame = (): BackdropDraw => painter.frame(backdrop, view, true)!;

  // Every house with a photo in view, by who draws it: its built self, its photographed self.
  const check = (drawn: BackdropDraw): { built: number; photographed: number } => {
    const count = { built: 0, photographed: 0 };
    for (const building of zoneOf.keys()) {
      const homes = drawn.tiles.filter(({ tile }) => tile.level === HOUSE_LEVEL && tile.spans?.has(building));
      const photos = drawn.tiles.filter(({ tile }) => tile.photoFacades.some((c) => c.spans.has(building)));
      if (!homes.length) continue;
      const built = homes.some((d) => draws(d, building)), rest = photos.some((d) => draws(d, building));
      const walls = photos.length > 0 && drawn.photoReady!.has(zoneOf.get(building)!);
      assert.equal(rest, walls, `${building}: roof and photo walls come together`);
      assert.notEqual(built, walls, `${building}: ${built ? "drawn twice" : "open"}`);
      count[walls ? "photographed" : "built"]++;
    }
    return count;
  };

  let drawn = drawUntil(frame, (now) => {
    check(now);
    return painter.stats()!.pending <= TREES_WAIT && now.tiles.some(({ tile }) => tile.photoFacades.length);
  });
  const before = check(drawn), zones = new Set(row.map((b) => zoneOf.get(b.index)!));
  assert.ok(before.built >= 10 && before.photographed === 0, `all built first: ${JSON.stringify(before)}`);
  let shown = 0;
  for (const zone of zones) {
    // The renderer has put this picture on the graphics card.
    drawn.photoReady!.add(zone);
    const now = check(drawn = frame());
    assert.ok(now.photographed > shown, `${zone} swaps in the next frame`);
    shown = now.photographed;
  }
  // With every picture there, one piece is left out of a house tile, however many of its houses have a photo.
  for (const { z: zone } of manifest.edges) drawn.photoReady!.add(zone);
  const pieces = (out: readonly (readonly [number, number])[]): number => out.filter(([from], i) => !i || from !== out[i - 1]![1]).length;
  const homes = frame().tiles.filter(({ tile }) => tile.level === HOUSE_LEVEL), left = homes.map((d) => [d.flats.length, pieces(d.flats), pieces(d.facades)] as const);
  assert.ok(left.some(([houses]) => houses >= 5) && left.every(([, flats, facades]) => flats <= 1 && facades <= 1), JSON.stringify(left));
  // Opened, a photographed house goes whole: its built self, the rest of its photographed self and its photo walls.
  const open = [...zoneOf.keys()].find((b) => drawn.photoReady!.has(zoneOf.get(b)!) && drawn.tiles.some(({ tile }) => tile.photoFacades.some((c) => c.spans.has(b))))!;
  const opened = painter.frame(backdrop, view, true, mapBuildingId(open))!;
  assert.ok(!opened.tiles.some((d) => draws(d, open)), `${open}: open, and a part of it still draws`);
  assert.ok(opened.hidden!.has(open), "the renderer leaves its photo walls out too");
  drawn.photoReady!.clear();
  assert.deepEqual(check(frame()), before, "a picture that is gone brings the built houses back");
  painter.clear();
}, 60_000);
