// The real map around a scene, frame by frame: the backdrop's tiles in view (map-tiles.ts), each drawn around the
// buildings left out of it, which are the one the cutaway opens and those standing in front of its open floor. Those
// in front come back as ghosts, drawn faint after the scene with their contours. A new backdrop hands every tile of
// the old one back so the renderer frees it. A backdrop that draws its trees as instances gives the trees in view
// (tree-field.ts), leaving out those its buildings' spans would hide, on the day of the year the frame shows. They are
// planted once its tiles in view are built, and count as pending until then.
import { frameWork, renderLook } from "../../core/index.ts";
import type { AxisView, Vec3 } from "../layout/index.ts";
import type { BuildingSection, Backdrop, BackdropFocus, BackdropDraw, Span, TileDraw } from "../three/index.ts";
import { isSoftwareWebGl, MapTiles, pickTrees, treeAssetsPending, type MapTile, type TileStats, type TreeFrame, type TreeSource } from "../three/index.ts";

// The day of the year a frame shows when it names none: mid-April, the climate's default (DEFAULT_CLIMATE_DAY + 1).
const DEFAULT_DAY = 106;
// Milliseconds a tile takes to crossfade into a finer or coarser one as the zoom changes.
const LOD_FADE = 250;

export interface BackdropPainter {
  // What a frame draws of `backdrop` (`shown` false when the cutaway covers the whole view) on a day of the year.
  frame(backdrop: Backdrop | null, view: AxisView, shown: boolean, opened?: string | null, focus?: BackdropFocus | null, sections?: readonly BuildingSection[],
    day?: number, glow?: number, sun?: Vec3): BackdropDraw | null;
  stats(): TileStats | null;
  // The buildings the last frame left out of the solid city: the opened one and those drawn as ghosts.
  hidden(): ReadonlySet<number>;
  clear(): void;
}

// A tile's spans of some buildings, in order.
function spansIn(tile: MapTile, buildings: ReadonlySet<number>): { flats: Span[]; facades: Span[] } {
  const flats: Span[] = [], facades: Span[] = [];
  for (const building of buildings) {
    const span = tile.spans?.get(building);
    if (!span) continue;
    if (span[1] > span[0]) flats.push([span[0], span[1]]);
    if (span[3] > span[2]) facades.push([span[2], span[3]]);
  }
  const order = (a: Span, b: Span): number => a[0] - b[0];
  return { flats: flats.sort(order), facades: facades.sort(order) };
}

export function backdropPainter(): BackdropPainter {
  let source: Backdrop | null = null, tiles: MapTiles | null = null, shown = false;
  // Photo fronts take the place of built walls, so a city that has them builds other tiles for the Detailed look.
  let photos = false;
  let ghostKey = "", lines: Float32Array | null = null, askedKey = "", asked: readonly number[] = [], left: ReadonlySet<number> = new Set();
  const released: MapTile[] = [];
  let idle: number | undefined;
  // The backdrop whose trees wait for its tiles in view to be built, so they never hold the first meshes back.
  let trees: TreeSource | null = null, picked: TreeFrame | null = null, plant: Backdrop | null = null;
  return {
    frame(backdrop, view, show, opened, focus, sections, day = DEFAULT_DAY, glow = 0, sun) {
      const withPhotos = !!backdrop?.photoFacades && renderLook() === "detailed";
      if (source !== backdrop || photos !== withPhotos) {
        photos = withPhotos;
        trees = picked = null;
        plant = backdrop?.trees ? backdrop : null;
        if (tiles) released.push(...tiles.clear());
        source = backdrop;
        tiles = backdrop && new MapTiles(backdrop.tiles, { fade: LOD_FADE, drainIdle: isSoftwareWebGl() });
        ghostKey = askedKey = "";
        lines = null;
      }
      shown = show;
      const stream = tiles, drawn = stream && show
        ? frameWork("tiles", ms => stream.frame(view, isSoftwareWebGl() ? 250 : ms, sun))
        : null, gone = [...released, ...drawn?.released ?? []];
      if (idle !== undefined) { cancelIdleCallback(idle); idle = undefined; }
      if (show && stream?.pending && typeof requestIdleCallback === "function") {
        idle = requestIdleCallback(deadline => {
          idle = undefined;
          const until = performance.now() + Math.min(6, deadline.timeRemaining() - 2);
          stream.resumeBuild(() => performance.now() >= until);
        });
      }
      released.length = 0;
      if (!drawn || !backdrop) return gone.length ? { tiles: [], released: gone, ghosts: null } : null;
      const inside = opened ? backdrop.buildingsOf(opened) : [];
      // Panning moves no building in front of another: ask again only when the turn, zoom, open floor or focused agent moves.
      const agentKey = focus?.agent ? [Math.round(focus.agent[0] * 2), Math.round(focus.agent[1] * 2), Math.round(focus.agent[2] * 2)] : [];
      const regionKey = focus?.regions?.length ? focus.regions.flatMap((r) => [Math.round(r.floor * 10), ...r.ring.flat().map((n) => Math.round(n * 10))]) : [];
      const ask = focus && backdrop.ghosts ? [...view.right, ...view.down, view.scale, focus.floor, ...focus.ring.flat(), ...regionKey, ...agentKey, ...inside].join(",") : "";
      if (ask !== askedKey) {
        askedKey = ask;
        asked = focus && backdrop.ghosts ? backdrop.ghosts(focus, view, inside) : [];
      }
      const ghosts = new Set(asked);
      const hidden = new Set([...inside, ...ghosts]); left = hidden;
      const draws: TileDraw[] = [], faint: TileDraw[] = [];
      const cuts = new Map<number, number>();
      for (const { building, height } of sections ?? []) if (typeof building.key === "number") {
        for (const part of building.whole?.parts ?? [{ key: building.key, floor: building.floor }]) {
          hidden.add(part.key);
          if (height >= part.floor) cuts.set(part.key, height);
        }
      }
      for (const tile of drawn.tiles) {
        const fade = drawn.fades?.get(tile);
        if (!hidden.size || !tile.spans) {
          draws.push({ tile, flats: [], facades: [], ...(fade !== undefined && { fade }) });
          continue;
        }
        const sections: NonNullable<TileDraw["sections"]> = [];
        for (const [id, height] of cuts) {
          const span = tile.spans.get(id);
          if (span) sections.push({ height, span });
        }
        draws.push({ tile, ...spansIn(tile, hidden), sections, ...(fade !== undefined && { fade }) });
        const ghost = spansIn(tile, ghosts);
        if (ghost.flats.length || ghost.facades.length) faint.push({ tile, ...ghost });
      }
      if ((plant === backdrop && tiles && !tiles.pending) || (!plant && backdrop.tiles.generation && backdrop.trees)) {
        trees = backdrop.trees?.() ?? null;
        plant = null;
      }
      if (trees) {
        // A tree's span in the tiles is keyed -(index + 1).
        const hiddenTrees = new Set<number>();
        for (const id of hidden) if (id < 0) hiddenTrees.add(-id - 1);
        picked = pickTrees(trees, view, hiddenTrees, day, picked);
      }
      const key = [...ghosts].join(",");
      if (key !== ghostKey) {
        ghostKey = key;
        lines = ghosts.size && backdrop.ghostLines ? backdrop.ghostLines([...ghosts]) : null;
      }
      const photoFacades = backdrop.photoFacades?.();
      return {
        ...(drawn.shadowTiles && { shadowTiles: drawn.shadowTiles.map(tile => ({ tile, ...spansIn(tile, hidden) })) }),
        tiles: draws, released: gone, ghosts: faint.length || lines ? { tiles: faint, lines } : null,
        light: backdrop.light?.(glow > .01 ? view : undefined) ?? null,
        ...(backdrop.hasTerrain && { hasTerrain: true }),
        ...(backdrop.sunken && { sunken: backdrop.sunken }),
        ...(backdrop.streetSurface && { streetSurface: backdrop.streetSurface }),
        ...(backdrop.facadeMode && { facadeMode: backdrop.facadeMode }),
        ...(backdrop.ancientMaterial && { ancientMaterial: backdrop.ancientMaterial }),
        ...(backdrop.horizon && { horizon: backdrop.horizon() }),
        ...(backdrop.paintings && { paintings: backdrop.paintings }),
        ...(backdrop.amsterdamSurface && { amsterdamSurface: true }),
        ...(photoFacades && { photoFacades }),
        ...(hidden.size && { hidden }),
        ...(picked && { trees: picked }),
      };
    },
    // A frame that hid the backdrop leaves nothing to build.
    hidden: () => left,
    stats: () => tiles && (shown ? { ...tiles.stats(), pending: tiles.stats().pending + (plant || (picked && (picked.fading || treeAssetsPending())) ? 1 : 0) } : { ...tiles.stats(), pending: 0 }),
    clear() {
      if (idle !== undefined) { cancelIdleCallback(idle); idle = undefined; }
      tiles?.clear();
      tiles = source = trees = picked = plant = null;
    },
  };
}
