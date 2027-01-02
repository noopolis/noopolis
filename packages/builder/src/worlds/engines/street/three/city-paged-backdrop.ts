// The backdrop of a paged city (docs/cities.md, "Paged cities"): the whole city at every zoom, in the same four levels
// as a map's backdrop (city-backdrop.ts) over the city's page grid, and a fifth from afar, the overview
// (city-overview-tiles.ts). Up to PAGES_FROM the overview draws the city, and the working map its own ground and blocks.
// Nearer, each tile is a page's: the working map's own backdrop draws the pages the world is laid out on, and every
// other page is loaded when a tile of it comes into view, decoded, indexed a step a frame and drawn by a backdrop of
// its own. While a page loads, is out of reach or its tiles are over the tile budget, the overview's tile stands in
// for it. The least recently drawn pages go past MAX_PAGES. Buildings outside the working map are drawn but never
// opened, so their tiles keep no spans. Opening a building and ghosts belong to the working map.
import type { CityMap } from "../layout/city-map-data.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import type { CityOverview } from "../layout/city-overview-format.ts";
import { pageKey, pageOf } from "../layout/city-pages.ts";
import { screenToPlane } from "../../../shared/layout/index.ts";
import { levelSteps, type Backdrop, type LightMap, type TileBox, type TileData, type TileLevel, type TileSource } from "../../../shared/three/index.ts";
import { finishSteps, type WorkSteps } from "../../../core/index.ts";
import { cityBackdrop } from "./city-backdrop.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
import { groundPalette } from "./city-ground-layers.ts";
import { overviewLevel } from "./city-overview-tiles.ts";
import { joinedTrees } from "./city-paged-trees.ts";

// Canvas pixels per unit from which pages replace the overview.
export const PAGES_FROM = 0.9;
// Pages held besides the working map's, and how many load at once.
export const MAX_PAGES = 20;
const LOADS = 2;
// The overview as it stands in for the page levels' tiles, whose ground and blocks over the budget or still loading
// it draws, last (so the renderer's shadow casters stay the first three).
const STAND_IN = 7;

type PageState = { state: "loading" } | { state: "indexing" | "ready"; backdrop: Backdrop; used: number } | { state: "failed" };

export interface PagedBackdropOptions {
  // The city's id, its overview and the pages the working map joins.
  city: string;
  overview: CityOverview;
  working: readonly string[];
  // Loads and decodes one page.
  loadPage(key: string): Promise<CityMap | undefined>;
}

/** The whole city around a world laid out on its working map, whose backdrop is `inner`. */
export function pagedBackdrop(inner: Backdrop, workingMap: CityMap, options: PagedBackdropOptions): Backdrop {
  const { overview, city } = options, { grid } = overview, size = grid.size, working = new Set(options.working);
  const pages = new Map<string, PageState>(), wanted = new Map<string, number>();
  let generation = 0, frame = 0, loading = 0;
  const [wl, , wn] = workingMap.bounds;
  const pageOfTile = (tileSize: number, column: number, row: number): string =>
    pageKey(Math.floor(column * tileSize / size), Math.floor(row * tileSize / size));
  // The backdrop drawing a page, and its tile's column and row in that backdrop's own grid.
  const drawer = (tileSize: number, column: number, row: number): [Backdrop, number, number, boolean] | undefined => {
    const key = pageOfTile(tileSize, column, row);
    if (working.has(key)) return [inner, column - Math.round((wl - grid.left) / tileSize), row - Math.round((wn - grid.near) / tileSize), true];
    const page = pages.get(key);
    if (page?.state !== "ready") return undefined;
    page.used = frame;
    const per = size / tileSize, [c, r] = key.split("-").map(Number);
    return [page.backdrop, column - (c ?? 0) * per, row - (r ?? 0) * per, false];
  };
  const pageLevel = (index: number, inherited: TileLevel): TileLevel => ({
    ...inherited,
    from: Math.max(PAGES_FROM, inherited.from),
    ...(index < 3 && { standIn: STAND_IN }),
    ...(inherited.shadowTop && { shadowTop(column: number, row: number) {
      const found = drawer(inherited.size, column, row);
      return found?.[0].tiles.levels[index]?.shadowTop?.(found[1], found[2]) ?? inherited.ceiling;
    } }),
    pending(column, row) {
      const key = pageOfTile(inherited.size, column, row);
      const state = pages.get(key)?.state;
      if (working.has(key) || !overview.pages.has(key) || state === "ready" || state === "failed") return false;
      if (!wanted.has(key)) wanted.set(key, wanted.size);
      return true;
    },
    box(column, row): TileBox | null {
      const found = drawer(inherited.size, column, row);
      if (found) return found[0].tiles.levels[index]!.box(found[1], found[2]);
      const key = pageOfTile(inherited.size, column, row);
      if (!overview.pages.has(key)) return null;
      const x = grid.left + column * inherited.size, z = grid.near + row * inherited.size;
      return [x, x + inherited.size, z, z + inherited.size];
    },
    build: (column, row) => finishSteps(pageSteps(index, inherited.size, column, row)),
    buildInSteps: (column, row) => pageSteps(index, inherited.size, column, row),
  });
  // A tile of a page drawn by the page's own level, in that level's steps.
  function* pageSteps(index: number, tileSize: number, column: number, row: number): WorkSteps<TileData> {
    const found = drawer(tileSize, column, row);
    if (!found) return { flats: new Float32Array(0) };
    const data = yield* levelSteps(found[0].tiles.levels[index]!, found[1], found[2]);
    if (found[3] || !data.spans) return data;
    const rest = { ...data };
    delete rest.spans;
    return rest;
  }
  const start = (key: string): void => {
    pages.set(key, { state: "loading" });
    loading++;
    options.loadPage(key).then((map) => {
      pages.set(key, map ? { state: "indexing", backdrop: cityBackdrop(map, new Set(), { streamed: true }), used: frame } : { state: "failed" });
    }, () => { pages.set(key, { state: "failed" }); }).finally(() => { loading--; });
  };
  const evict = (): void => {
    const held = [...pages].flatMap(([key, page]) => page.state === "ready" ? [[key, page.used] as const] : []);
    if (held.length <= MAX_PAGES) return;
    held.sort((a, b) => a[1] - b[1]);
    for (const [key, used] of held.slice(0, held.length - MAX_PAGES)) {
      if (used >= frame - 1) break;
      pages.delete(key);
      generation++;
    }
  };
  const levels = inner.tiles.levels.map((level, index) => pageLevel(index, level)), whole = overviewLevel(overview, city, PAGES_FROM);
  // From afar the working map's own ground and blocks, in place of the overview there.
  const workingLevel = (index: number): TileLevel => {
    const level = inner.tiles.levels[index]!, local = (column: number, row: number): [number, number] =>
      [column - Math.round((wl - grid.left) / level.size), row - Math.round((wn - grid.near) / level.size)];
    return {
      ...level, from: 0, until: PAGES_FROM, shadowTop: undefined,
      box: (column, row) => working.has(pageOfTile(level.size, column, row)) ? level.box(...local(column, row)) : null,
      build: (column, row) => level.build(...local(column, row)),
      buildInSteps: (column, row) => levelSteps(level, ...local(column, row)),
    };
  };
  const tiles: TileSource = {
    left: grid.left, near: grid.near, width: grid.columns * size, depth: grid.rows * size,
    ...(inner.tiles.groundFloats && { groundFloats: inner.tiles.groundFloats }),
    ...(inner.tiles.prepare && { prepare: () => inner.tiles.prepare!() }),
    ...(inner.tiles.idle && { idle: () => inner.tiles.idle!() }),
    levels: [...levels, { ...whole, box: (column, row) => working.has(pageKey(column, row)) ? null : whole.box(column, row) },
      workingLevel(0), workingLevel(1), { ...whole, from: PAGES_FROM, until: PAGES_FROM }],
    generation: () => generation,
    step(deadline) {
      frame++;
      for (const key of [...wanted.keys()]) {
        if (loading >= LOADS) break;
        if (!pages.has(key)) start(key);
      }
      wanted.clear();
      let advanced = false;
      for (const page of pages.values()) {
        if (page.state !== "indexing") continue;
        const source = page.backdrop.tiles;
        let done = !source.prepare;
        // Even a spent frame gives the queue one step, shared across all indexing pages.
        while (!done && (!advanced || globalThis.performance.now() < deadline)) {
          advanced = true;
          done = source.prepare!();
        }
        if (!done) break;
        page.state = "ready";
        generation++;
      }
      evict();
    },
  };
  const land = new BackdropSink(1 << 12);
  land.polygon([overview.outline], GROUND_Y, groundPalette(city).land.color);
  const [l, r, n, f] = overview.bounds, top = Math.max(...overview.towers.map((tower) => tower.top), 0);
  let planted = -1, field: ReturnType<typeof joinedTrees> = null;
  // Bake just the page under the night camera. Never retain a texture per visited page.
  let visiting: {key: string; light: LightMap | null} | undefined;
  return {
    ...inner,
    light(view) {
      if (view && city === "buenos-aires" && view.scale >= PAGES_FROM) {
        const [x,,z] = view.perspective?.eye ?? screenToPlane(view,view.w / 2,view.h / 2);
        const key = pageKey(...pageOf(grid,[x ?? 0,z ?? 0]));
        const page = pages.get(key);
        if (page?.state === "ready") {
          if (visiting?.key !== key) visiting = {key, light: page.backdrop.light?.(view) ?? null};
          return visiting.light;
        }
      }
      visiting = undefined;
      return inner.light?.() ?? null;
    },
    trees() {
      if (planted !== generation) {
        const workingTrees = inner.trees?.();
        const sources = workingTrees ? [workingTrees] : [];
        for (const page of pages.values()) {
          if (page.state !== "ready") continue;
          const other = page.backdrop.trees?.();
          if (other) sources.push(other);
        }
        field = joinedTrees(sources);
        planted = generation;
      }
      return field;
    },
    tiles,
    land: land.result(),
    extent: [l, r, n, f],
    reach: Math.max(-l, r) + Math.max(-n, f) + GROUND_Y + top,
  };
}

