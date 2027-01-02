// The real map around a scene, frame by frame: the backdrop's tiles in view (map-tiles.ts), each drawn around the
// buildings left out of it, which are the one the cutaway opens and those standing in front of its open floor. Those
// in front come back as ghosts, drawn faint after the scene with their contours. A new backdrop hands every tile of
// the old one back so the renderer frees it. A backdrop that draws its trees as instances gives the trees in view
// (tree-field.ts), leaving out those its buildings' spans would hide, on the day of the year the frame shows. They are
// planted once its tiles in view are built, and count as pending until then. A house with a photo front stands in two
// tiles, as built and as photographed: the built one draws until the picture is on the graphics card.
import { chosenLook, frameWork, qualityChoice, renderLook } from "../../core/index.ts";
import type { AxisView, Vec3 } from "../layout/index.ts";
import type { BuildingSection, Backdrop, BackdropFocus, BackdropDraw, Span, TileDraw } from "../three/index.ts";
import { automaticPhone, zoomDetail, zoomVertices, isSoftwareWebGl, MapTiles, pickTrees, treeAssetsPending, type MapTile, type OpeningTileMode, type TileStats, type TreeFrame, type TreeSource } from "../three/index.ts";

// The day of the year a frame shows when it names none: mid-April, the climate's default (DEFAULT_CLIMATE_DAY + 1).
const DEFAULT_DAY = 106;
// Milliseconds a tile takes to crossfade into a finer or coarser one as the zoom changes. A fade moves a small step
// per drawn frame, so software rendering, with many seconds a frame, swaps at once instead.
const LOD_FADE = 250;

export interface BackdropPainter {
  // What a frame draws of `backdrop` (`shown` false when the cutaway covers the whole view) on a day of the year.
  frame(backdrop: Backdrop | null, view: AxisView, shown: boolean, opened?: string | null, focus?: BackdropFocus | null, sections?: readonly BuildingSection[],
    day?: number, glow?: number, sun?: Vec3, replaced?: readonly number[], tick?: number, opening?: OpeningTileMode): BackdropDraw | null;
  stats(): TileStats | null;
  pauseTrees(): void;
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

// The buildings whose photo walls draw this frame, and those in view whose picture is not there (yet).
function photoHouses(tiles: readonly MapTile[], ready: ReadonlySet<string>): { shown: Set<number>; waiting: Set<number> } {
  const shown = new Set<number>(), waiting = new Set<number>();
  for (const tile of tiles) for (const { zone, spans } of tile.photoFacades)
    for (const building of spans.keys()) (ready.has(zone) ? shown : waiting).add(building);
  return { shown, waiting };
}

// These options belong to the map. Only the changing layers need fresh values on each draw.
const fixedFields = [
  "hasTerrain", "sunken", "streetSurface", "trafficCity", "facadeMode", "ancientMaterial",
  "paintings", "amsterdamSurface", "plates", "houseColors", "shopFronts", "roofPhotos",
] as const satisfies readonly (keyof Backdrop & keyof BackdropDraw)[];

export function backdropPainter(canvas?: EventTarget, redraw?: () => void): BackdropPainter {
  let fixed: Pick<BackdropDraw, typeof fixedFields[number]> = {};
  let source: Backdrop | null | undefined = null, tiles: MapTiles | null = null, shown = false, reportOpening = false;
  // Uploaded tiles have given up their arrays. Rebuild them through the normal source change on the next frame.
  const restore = (): void => { source = undefined; redraw?.(); };
  canvas?.addEventListener("webglcontextrestored", restore);
  // Photo fronts take the place of built walls, so a city that has them builds other tiles for the Detailed look.
  let photos = false, photoReady = new Set<string>();
  let ghostKey = "", lines: Float32Array | null = null, askedKey = "", asked: readonly number[] = [], left: ReadonlySet<number> = new Set();
  const released: MapTile[] = [];
  let idle: number | undefined;
  let previous: AxisView | undefined, previousTick: number | undefined, still = 0;
  // The backdrop whose trees wait for its tiles in view to be built, so they never hold the first meshes back.
  let trees: TreeSource | null = null, picked: TreeFrame | null = null, plant: Backdrop | null = null;
  let refining: Backdrop | null = null, settle = false;
  // A partial yard has nothing to display. Work between paints, then request one complete frame.
  let planting: number | undefined, plantingDay: number | undefined;
  const pauseTrees = () => {
    if (planting !== undefined) cancelAnimationFrame(planting);
    planting = undefined;
  };
  const prepare = () => {
    planting = undefined;
    if (!plant?.prepareTrees) return;
    const step = plant.prepareTrees;
    // The clock may advance between callbacks even with the camera at rest.
    // Share up to 4 ms of the opening budget until the normal still slice applies.
    const work = ++still >= 3 ? "stillTiles" : plantingDay === undefined ? "tiles" : "firstFrame";
    if (frameWork(work, ms => step(work === "firstFrame" ? Math.min(ms, 4) : ms, plantingDay))) redraw?.();
    else planting = requestAnimationFrame(prepare);
  };
  return {
    pauseTrees,
    frame(backdrop, view, show, opened, focus, sections, day = DEFAULT_DAY, glow = 0, sun, replaced = [], tick, opening) {
      reportOpening ||= !!opening;
      if (!show) pauseTrees();
      settle = false;
      const withPhotos = !!backdrop?.photoFacades && renderLook() === "detailed";
      if (source !== backdrop || photos !== withPhotos) {
        pauseTrees();
        previous = undefined;
        const refines = Boolean(source && tiles && backdrop?.refines === tiles.source && photos === withPhotos);
        photos = withPhotos;
        if (refines) {
          plant = backdrop?.trees ? backdrop : null;
          refining = backdrop ?? null;
          tiles!.refine(backdrop!.tiles);
        } else {
          photoReady = new Set();
          trees = picked = null;
          plant = backdrop?.trees ? backdrop : null;
          refining = null;
          if (tiles) released.push(...tiles.clear());
          tiles = backdrop && new MapTiles(backdrop.tiles, { fade: isSoftwareWebGl() ? 0 : LOD_FADE, drainIdle: isSoftwareWebGl() });
        }
        fixed = {};
        if (backdrop) for (const key of fixedFields) {
          const value = backdrop[key];
          if (value) Object.assign(fixed, { [key]: value });
        }
        source = backdrop;
        ghostKey = askedKey = "";
        lines = null;
      }
      shown = show;
      const stream = tiles, district = !stream || zoomDetail(stream, view) >= 1;
      // While the opening map is unfinished, a live tick must not shrink a
      // stationary phone's tile slice. A camera move restores the normal limit.
      still = show && view === previous && (tick === previousTick || !!stream?.pending) ? still + 1 : 0;
      previous = view;
      previousTick = tick;
      const settling = still >= 3 && automaticPhone() && qualityChoice() === "auto" && (globalThis.navigator?.maxTouchPoints ?? 0) > 0;
      const drawn = stream && show
        ? frameWork(opening === "prioritize" || (stream.finishingHouses && settling && !opening) ? "openingTiles" : settling ? "stillTiles" : "tiles",
          ms => stream.frame(view, ms, sun, district, zoomVertices(), !chosenLook(), opening))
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
      const hidden = new Set([...inside, ...ghosts, ...replaced]); left = hidden;
      const draws: TileDraw[] = [], faint: TileDraw[] = [];
      const cuts = new Map<number, number>();
      for (const { building, height } of sections ?? []) if (typeof building.key === "number") {
        for (const part of building.whole?.parts ?? [{ key: building.key, floor: building.floor }]) {
          hidden.add(part.key);
          if (height >= part.floor) cuts.set(part.key, height);
        }
      }
      const { shown: photographed, waiting } = photoHouses(drawn.tiles, photoReady);
      const withoutBuilt = photographed.size ? new Set([...hidden, ...photographed]) : hidden;
      const withoutWaiting = waiting.size ? new Set([...hidden, ...waiting]) : hidden;
      const leftOut = (tile: MapTile): ReadonlySet<number> => tile.photoFacades.length ? withoutWaiting : tile.mergedBlock ? hidden : withoutBuilt;
      for (const tile of drawn.tiles) {
        const fade = drawn.fades?.get(tile), out = leftOut(tile);
        if (!out.size || !tile.spans) {
          draws.push({ tile, flats: [], facades: [], ...(fade !== undefined && { fade }) });
          continue;
        }
        // Cut open or before an open floor, a photographed house shows as built: its built self stands in the house tile.
        if (tile.photoFacades.length) {
          draws.push({ tile, ...spansIn(tile, out), ...(fade !== undefined && { fade }) });
          continue;
        }
        const sections: NonNullable<TileDraw["sections"]> = [];
        for (const [id, height] of cuts) {
          const span = tile.spans.get(id);
          if (span) sections.push({ height, span });
        }
        draws.push({ tile, ...spansIn(tile, out), sections, ...(fade !== undefined && { fade }) });
        const ghost = spansIn(tile, ghosts);
        if (ghost.flats.length || ghost.facades.length) faint.push({ tile, ...ghost });
      }
      if (tiles?.pending) pauseTrees();
      if (planting === undefined && ((plant === backdrop && tiles && !tiles.pending) || (!plant && backdrop.tiles.generation && backdrop.trees))) {
        const step = backdrop.prepareTrees;
        plantingDay = plant && step && automaticPhone() && qualityChoice() === "auto" && (globalThis.navigator?.maxTouchPoints ?? 0) > 0 ? day : undefined;
        if (!plant || !step || frameWork(settling ? "stillTiles" : "tiles", ms => step(ms, plantingDay))) {
          trees = backdrop.trees?.() ?? null;
          plant = null;
        } else if (redraw && typeof requestAnimationFrame === "function") {
          planting = requestAnimationFrame(prepare);
        }
      }
      if (!plant && refining === backdrop && tiles && !tiles.pending) {
        refining = null;
        if (backdrop.onRefined) {
          backdrop.onRefined();
          settle = true;
        }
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
      const photoFacades = district ? backdrop.photoFacades?.() : undefined;
      return {
        ...fixed,
        ...(drawn.shadowTiles && { shadowTiles: drawn.shadowTiles.map(tile => ({ tile, ...spansIn(tile, leftOut(tile)) })) }),
        tiles: draws, released: gone, ghosts: faint.length || lines ? { tiles: faint, lines } : null,
        light: backdrop.light?.(glow > .01 ? view : undefined) ?? null,
        ...(backdrop.horizon && { horizon: backdrop.horizon() }),
        ...(backdrop.venue && { venue: { ...backdrop.venue, opened: opened ?? null } }),
        ...(photoFacades && { photoFacades, photoReady }),
        groundPatch: backdrop.groundPatch?.(),
        ...(hidden.size && { hidden }),
        ...(picked && { trees: picked }),
      };
    },
    // A frame that hid the backdrop leaves nothing to build.
    hidden: () => left,
    stats: () => {
      if (!tiles) return null;
      const base = tiles.stats();
      if (!shown) return { ...base, pending: 0 };
      const waiting = planting !== undefined;
      const sync = base.pending + ((!waiting && (plant || refining)) || settle || picked?.fading ? 1 : 0);
      const asyncTrees = waiting || !!(picked && treeAssetsPending());
      return { ...base, pending: sync + (asyncTrees ? 1 : 0),
        ...(reportOpening && { treesPending: !!plant || !!picked?.fading || asyncTrees }),
        ...(sync === 0 && asyncTrees && { asyncOnly: true }) };
    },
    clear() {
      pauseTrees();
      canvas?.removeEventListener("webglcontextrestored", restore);
      if (idle !== undefined) { cancelIdleCallback(idle); idle = undefined; }
      previous = undefined;
      tiles?.clear();
      fixed = {};
      tiles = source = trees = picked = plant = refining = null;
      settle = false;
    },
  };
}
