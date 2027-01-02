// Paints a street or building scene: chooses the detailed robots, the visible spans of each model and the weather
// order, hands them to the three.js renderer as one SceneFrame, and reports whether an idle robot
// is on screen. Without WebGL the shared software painter draws the same scene on a 2D canvas.
import {
  FlatLayer, prepareStreetTexture, guest, idleTime, landmarkState, largeFloorFaces, meshVertices, libraryPeople, libraryWaiting, loadedPeople, motionTick, requestLibrary, roomFigures, splitFigures, somebodyNear, unstaged, visibleSpans, type BackdropFocus, drawTrafficOpacity, bodyBuildBudget, robotBodyFrame, robotDetailBudget, qualityProfile, sceneRenderer, terrainGroundFloats, vehicleFrame,
  type BuildingSection, type GpuMemory, type AirSlot, type Atmosphere, type BodyBatch, type BodyInstance, type DistrictDraw, type Figure, type DotDraw, type HorizonDraw, type LandmarkGlbDraw, type LayerDraw, type SceneFrame, type SceneLighting, type Span, type TileStats, type DistrictScene, type MeshLayer, type OpenWindows, type Overlay, type SceneMesh, type TrafficItem, type WarmHints,
} from "../three/index.ts";
import type { Point, Vec3, SceneCamera, MoonLight, SkyLight, SunLight } from "../layout/index.ts";
import { frameWork, renderLook, type Steps } from "../../core/index.ts";
import { atmosphereOrder, bakeBones, packRig, trafficVisible } from "../layout/index.ts";
import { citySoftwarePainter } from "./city-software-painter.ts";
import { backdropPainter } from "./backdrop-painter.ts";
import { cullBaseSpans, intersectSpans, skylineReach, subtractSpans } from "./base-cull.ts";
import { waterFrame } from "./water-frame.ts";
export type { DistrictScene, DistrictTitle, MeshLayer, Overlay, SceneMesh, TrafficItem } from "../three/index.ts";
export interface PaintInput {
  again?: () => void;
  openingTiles?: import("../three/index.ts").OpeningTileMode | undefined;
  camera: SceneCamera;
  ratio: number;
  mesh: SceneMesh;
  overlay?: Overlay;
  focus?: BackdropFocus | null | undefined;
  sections?: readonly BuildingSection[] | undefined;
  ghostSpans?: readonly Span[] | undefined;
  traffic?: readonly TrafficItem[];
  dots?: DotDraw | null | undefined;
  lighting?: unknown;
  atmosphere?: unknown;
  selected?: string | null | undefined;
  motion?: unknown;
  districts?: DistrictScene | null | undefined;
  // Windows standing open this frame (the facade shader leaves their panes out).
  openWindows?: OpenWindows | null | undefined;
  // Figures of the scene mesh left out this frame: the glass of a home's window standing open.
  shut?: ReadonlySet<string> | undefined;
  // Lazily loaded authored landmark GLBs and any coarse base-mesh spans they replace once ready.
  landmarkModels?: readonly LandmarkGlbDraw[] | undefined;
  // Where the library people are worn: world units a metre, and the crowd too small for bodies (library/crowd.ts).
  people?: { readonly unit: number; readonly romans?: boolean; readonly far: readonly Figure[] } | undefined;
  replacedSpans?: readonly Span[] | undefined;
  // Keys of the backdrop tile spans those landmark GLBs replace.
  replacedKeys?: readonly number[] | undefined;
  // Models that stand where those spans were; the version is another one for each model.
  standIns?: readonly { readonly mesh: SceneMesh; readonly version: number; /** Corners left out at the start of the model. */ readonly first?: number; readonly shadeless?: boolean }[] | undefined;
  /** A hole in the ground with no building open over it. */
  groundCut?: Overlay["groundCut"];
  /** What draws itself (carved-stone.ts). */
  own?: SceneFrame["own"];
}
export interface ScenePainter {
  // Draws and returns whether an idle (breathing or working) robot is on screen.
  canRefreshTraffic?: (() => boolean) | undefined;
  moveCamera?(view: SceneCamera, steady?: boolean): boolean;
  paint(input: PaintInput, trafficOnly?: boolean): boolean;
  surfaceAt(view: SceneCamera, x: number, y: number): Vec3 | null;
  prepare(width: number, height: number, ratio: number): void;
  // Compiles the programs the paints draw with; settles once they are linked (nothing to wait for without WebGL).
  warm(hints?: WarmHints): Promise<void> | void;
  // First uses a small batch of warmed programs, drawing nothing; true once all are ready.
  use(): boolean;
  // Derives a model's vertex array and puts it on the GPU ahead of the first paint that draws it; draws nothing.
  load(mesh: SceneMesh): void;
  // Stages a large furnished floor across draws before its first visible frame.
  prepareFloor(mesh: SceneMesh): boolean;
  // Uploads the ancient material tile and/or far horizon buffers ahead of the first paint.
  warmAncient?(): void;
  uploadHorizon?(horizon: HorizonDraw): void;
  // The backdrop's tiles: those held, and those in view still to build or its night light still to upload (draw again
  // while any are).
  tiles(): TileStats | null;
  memory(): GpuMemory | null;
  // People the last paint drew as their authored characters; none without WebGL.
  characters(): number;
  // Whether a lazily loaded authored landmark GLB is ready on the GPU.
  landmarkReady?(id: string): boolean;
  // What each body posed at home was drawn doing in the last paint, by body id.
  posed(): ReadonlyMap<string, PosedBody>;
  // The top of the head of somebody the last paint drew from the people library; undefined for everybody else.
  crown(id: string): Point | undefined;
  dispose(): void;
}
interface BodySection { hidden: ReadonlySet<string>; parts: TrafficItem[] }
interface BodyFrame { base?: BodySection; layers: Map<MeshLayer, BodySection>; traffic?: TrafficItem[]; idleVisible: boolean; pending: boolean;
  acts: Map<string, PosedBody> }
/** A body drawn doing something at home: the act, its height on screen in CSS pixels, its place in the scene and the
 *  way it faces there (x, z). */
export interface PosedBody { act: string; pixels: number; at: readonly number[]; facing: readonly number[] }
interface WeatherSlot extends AirSlot { extent: number }
interface Software { surfaceAt: ScenePainter["surfaceAt"]; draw(...args: unknown[]): boolean; replace(mesh: SceneMesh): void; dispose(): void }
const bodyFrame: (camera: SceneCamera, mesh: SceneMesh, overlay: Overlay | undefined, traffic: readonly TrafficItem[] | undefined,
  limit: number, selected: string | null | undefined, motion: unknown, budget: number) => BodyFrame = robotBodyFrame;
const spansOf: (figures: SceneMesh["figures"], hidden: ReadonlySet<string>, first: number, end: number) => (readonly number[])[] = visibleSpans;
const onScreen: (item: TrafficItem, camera: SceneCamera) => boolean = trafficVisible;
const neutral: SceneLighting = { gain: [1, 1, 1], glow: 0 };
function isSunLight(value: unknown): value is SunLight {
  return !!value && typeof value === "object" && "direction" in value && "shadowDirection" in value && "color" in value && "ambient" in value;
}
function isMoonLight(value: unknown): value is MoonLight {
  return !!value && typeof value === "object" && "direction" in value && "visible" in value && "illuminated" in value;
}
function isSkyLight(value: unknown): value is SkyLight {
  return !!value && typeof value === "object" && "key" in value && "setup" in value && "tones" in value;
}
function lightingOf(value: unknown): SceneLighting {
  if (!value || typeof value !== "object" || !("gain" in value) || !("glow" in value)) return neutral;
  const { gain, glow } = value;
  if (!Array.isArray(gain) || typeof glow !== "number") return neutral;
  const sun = "sun" in value && isSunLight(value.sun) ? value.sun : undefined;
  const moon = "moon" in value && isMoonLight(value.moon) ? value.moon : undefined;
  const day = "day" in value && typeof value.day === "number" ? value.day : undefined;
  const minute = "minute" in value && typeof value.minute === "number" ? value.minute : undefined;
  const sky = "sky" in value && isSkyLight(value.sky) ? value.sky : undefined;
  return { gain: [Number(gain[0]), Number(gain[1]), Number(gain[2])], glow, ...(sun && { sun }), ...(moon && { moon }),
    ...(day !== undefined && { day }), ...(minute !== undefined && { minute }), ...(sky && { sky }) };
}
// Combine backdrop tile stats with renderer upload state; a synchronous upload clears asyncOnly even when backdrop work is async.
export function mergeUploadTileStats(stats: TileStats | null, uploading: boolean, uploadingAsyncOnly: boolean): TileStats | null {
  if (!stats || !uploading) return stats;
  const asyncOnly = (stats.pending === 0 || !!stats.asyncOnly) && uploadingAsyncOnly;
  return { ...stats, pending: stats.pending + 1, asyncOnly };
}

export function scenePainter(canvas: HTMLCanvasElement): ScenePainter {
  const renderer = sceneRenderer(canvas);
  if (!renderer) return softwarePainter(canvas);
  const order: { prepare(source: unknown, camera: SceneCamera): { slots: WeatherSlot[]; batches: Atmosphere["batches"]; sky: Atmosphere["sky"] };
    clear(): void } = atmosphereOrder();
  const floats = new WeakMap<SceneMesh, Float32Array>(), extents = new WeakMap<SceneMesh, number>(), skins = new WeakMap<SceneMesh, Float32Array>();
  let redraw: PaintInput["again"];
  const backdrop = backdropPainter(canvas, () => redraw?.()), home = new FlatLayer();
  let posed: ReadonlyMap<string, PosedBody> = new Map(), crown: ScenePainter["crown"] = () => undefined;
  const vertices = (mesh: SceneMesh): Float32Array => {
    let array = floats.get(mesh);
    if (!array) {
      // Derive untouched meshes directly in upload format. Already edited vertices keep their changes.
      mesh.deriveVertices(Infinity, true);
      floats.set(mesh, (array = mesh.packedVertices ?? new Float32Array(mesh.vertices)));
    }
    return array;
  };
  // A skinned model's bones, baked once from its rest vertices.
  const bones = (mesh: SceneMesh): Float32Array | undefined => {
    const skin = mesh.skin;
    if (!skin) return undefined;
    if (skin.buffer) return skin.buffer;
    let baked = skins.get(mesh);
    if (!baked) skins.set(mesh, (baked = bakeBones(vertices(mesh), skin.rest, skin.measures, skin.bone)));
    return baked;
  };
  const extent = (mesh: SceneMesh): number => {
    let size = extents.get(mesh);
    if (size === undefined) {
      size = 1;
      for (const face of mesh.faces) for (const point of face.points) {
        const d = Math.abs(point[0] ?? 0) + Math.abs(point[1] ?? 0) + Math.abs(point[2] ?? 0);
        if (d > size) size = d;
      }
      if (mesh.backdrop) size = Math.max(size, mesh.backdrop.reach);
      extents.set(mesh, size);
    }
    return size;
  };
  // The bodies on screen as the renderer draws them, one plain object each: a crowd's look parts are thousands a frame.
  const instances = (items: readonly TrafficItem[] | undefined, camera: SceneCamera): BodyInstance[] => {
    const out: BodyInstance[] = [];
    for (const item of items ?? []) {
      if (!onScreen(item, camera)) continue;
      const { mesh } = item, rig = item.rig && packRig(item.rig);
      const character = item.character && !item.character.character.startsWith("library:") ? item.character : undefined;
      out.push({ shape: vertices(mesh), at: item.at, scale: item.scale, turn: item.turn, step: item.step, ink: item.ink, roomLight: item.roomLight,
        deformation: rig?.deformation ?? item.deformation ?? null, gait: rig?.gait ?? mesh.gait, palette: item.palette, normals: mesh.normals,
        frame: mesh.idleFrame, bones: mesh.skin && bones(mesh), pose: item.pose, surface: mesh.surfaceData, triangleIndices: mesh.triangleIndices,
        cabin: item.cabin, character });
    }
    return out;
  };
  const trafficBatches = (traffic: readonly TrafficItem[] | undefined, camera: SceneCamera): BodyBatch[] => {
    const batches: BodyBatch[] = [];
    drawTrafficOpacity(traffic, (items, alpha) => batches.push({ alpha, bodies: instances(items, camera) }));
    return batches;
  };
  const spans = (mesh: SceneMesh, hidden: ReadonlySet<string> | null | undefined, first: number, end: number): Span[] =>
    end <= first ? [] : hidden?.size && mesh.figures?.size
      ? spansOf(mesh.figures, hidden, first, end).map(([from = 0, to = 0]): Span => [from, to]) : [[first, end]];
  return {
    paint({ again, camera: c, ratio, mesh, overlay: opened, focus, sections, ghostSpans, traffic, dots, lighting, atmosphere, selected, motion, districts, openWindows, shut, landmarkModels, replacedSpans, replacedKeys, standIns, own, groundCut: openGround, people, openingTiles }, trafficOnly = false) {
      if (!trafficOnly) redraw = again;
      if (c.perspective) c.perspective.skyline = renderLook() === "detailed" ? skylineReach(mesh, c.perspective) : undefined;
      // The display tier sets how much weather and how many full robot bodies draw; looks only.
      const quality = qualityProfile();
      const weather = order.prepare(quality.weather ? atmosphere : null, c);
      // A full house is thousands of bodies. Keep full detail on the ones nearest the camera.
      const crowdCap = (traffic?.length ?? 0) > 1500 ? 48 : Infinity, ghosted = backdrop.hidden();
      // A figure at the window of a building drawn as a ghost (last frame's) would float in it.
      const standing = ghosted.size ? traffic?.filter((item) => item.standsOn === undefined || !ghosted.has(item.standsOn)) : traffic;
      const lit = lightingOf(lighting);
      const visitors = guest.now; guest.now = undefined;
      const city = mesh.backdrop?.trafficCity, eye = c.perspective?.eye;
      const road = standing && city && eye && renderLook() === "detailed" ? renderer.cars?.drive(standing, city, c) : undefined;
      const all = vehicleFrame(unstaged(road ?? standing, visitors?.staged), c, lit, mesh.backdrop?.plates), loaded = people && loadedPeople(!!people.romans);
      const pilot = !!(opened?.flat?.residents && (opened.flat.near || opened.flat.preload));
      const split = people && libraryPeople(canvas, people.romans) && splitFigures(all, people.unit, mesh.looks, eye, lit.glow, loaded?.dress, pilot && loaded ? loaded.data.persons : undefined, opened?.flat?.pyjamas, loaded?.data.persons);
      if (pilot && !loaded && opened?.flat) { opened.flat.pending = true; if (people) requestLibrary(people.romans); }
      const rooms = split && roomFigures(opened, mesh.looks, loaded?.dress, pilot, loaded?.data.persons), overlay = rooms ? rooms.overlay : opened;
      if (rooms) split.figures.push(...rooms.figures, ...people!.far);
      if (visitors && split) visitors.figures.push(...split.figures);
      const fleet = split ? split.rest as TrafficItem[] : all, cap = Math.min(crowdCap, robotDetailBudget.instanced, quality.detailedRobots);
      const baseLooks = mesh.looks, roster = split?.home, seconds = idleTime(motion, motionTick(motion)) ?? 0;
      if (roster?.size && baseLooks) mesh.looks = Object.assign((id: string) => baseLooks(id), baseLooks, {
        character: (id: string) => baseLooks.character?.(id) ?? (roster.has(id) ? "library:" + id : undefined),
      });
      const bodies = frameWork("bodies", ms => {
        try { return bodyFrame(c, mesh, overlay, fleet, cap, selected, motion, Math.min(ms, bodyBuildBudget)); }
        finally { if (baseLooks === undefined) delete mesh.looks; else mesh.looks = baseLooks; }
      });
      const crowd = loaded ? { library: loaded, figures: visitors?.figures ?? split?.figures ?? [], seconds } : visitors && { ...visitors, seconds };
      if (trafficOnly) {
        renderer.refreshTraffic?.({ view: c, traffic: trafficBatches(bodies.traffic, c), dots, ...(crowd && { people: crowd }) });
        return false;
      }
      const flat = home.prepare(overlay?.flat, fleet, bodies, seconds, roster, loaded?.data.joints);
      posed = bodies.acts;
      let far = extent(mesh);
      for (const layer of overlay?.layers ?? []) far = Math.max(far, extent(layer.mesh));
      for (const slot of weather.slots) far = Math.max(far, slot.extent);
      // Size the depth range from the meshes actually drawn, so a body draws the same however it was detailed.
      for (const body of bodies.traffic ?? [])
        far = Math.max(far, body.at.reduce((sum, n) => sum + Math.abs(n), 0) + 2 * (body.mesh.radius ?? 0) * body.scale);
      const count = meshVertices(mesh).length / 6, ownHidden = bodies.base?.hidden ?? overlay?.hidden;
      const baseHidden = shut?.size ? ownHidden?.size ? new Set([...ownHidden, ...shut]) : shut : ownHidden;
      const fadedSpans = ghostSpans ?? overlay?.ghostSpans;
      const sectionSpans = (sections ?? []).filter(({ building }) => building.span);
      const figures = sectionSpans.length ? [...mesh.figures.values()].flat() : [];
      const cuts = sectionSpans.flatMap(({ building, height }) =>
        subtractSpans([building.span!], figures).map(span => ({ span, height })));
      const shadowSun = quality.shadows !== "none" && lit.sun && lit.sun.shadowStrength > .01 ? lit.sun.shadowDirection : undefined;
      let base: LayerDraw | null = null;
      if (!overlay?.replaceAll) {
        const holes: Span[] = cuts.map(cut => cut.span);
        if (overlay && (overlay.end ?? count) > (overlay.first ?? 0)) holes.push([overlay.first ?? 0, overlay.end ?? count]);
        if (fadedSpans?.length) holes.push(...fadedSpans);
        if (replacedSpans?.length) holes.push(...replacedSpans);
        const rawSpans = spans(mesh, baseHidden, 0, count);
        const culled = cullBaseSpans(mesh, c, count, shadowSun);
        const kept = subtractSpans(intersectSpans(rawSpans, culled.visible), holes);
        const shadowSpans = culled.shadow.length ? subtractSpans(intersectSpans(rawSpans, culled.shadow), holes) : undefined;
        base = {
          vertices: meshVertices(mesh), spans: kept, ...(shadowSpans?.length && { shadowSpans }),
          alpha: 1, bodies: instances(bodies.base?.parts, c),
        };
      }
      const moving = trafficBatches(bodies.traffic, c);
      if (flat && home.outgoing.length) moving.push({
        alpha: 1, bodies: instances(home.outgoing, c), fade: flat.fade.far.value });
      const layers: LayerDraw[] = [];
      if (!overlay?.replaceAll) for (const { span, height } of cuts)
        layers.push({ vertices: meshVertices(mesh), spans: spans(mesh, baseHidden, ...span), alpha: 1, bodies: [], cutHeight: height });
      if (!overlay?.replaceAll) for (const { mesh: model, version, first = 0, shadeless } of standIns ?? [])
        layers.push({ vertices: vertices(model), spans: [[first, model.vertexCount]], alpha: 1, bodies: [], version, ...(shadeless && { shadeless }) });
      for (const part of overlay?.layers ?? []) {
        const { mesh: model, alpha, first = 0, end = model.vertexCount } = part;
        if (alpha <= 0 || end <= first) continue;
        const detail = bodies.layers.get(part), hidden = detail?.hidden ?? part.hidden ?? overlay?.hidden;
        const kept = spans(model, home.visible(hidden, part.indoor), first, end);
        if (flat && part.indoor && overlay?.flat && (flat.fade.near.value || overlay.flat.preload)) {
          flat.dining.add(vertices(model), model.figures, overlay.flat);
          if (flat.fade.active) {
            const outgoing = subtractSpans(spans(model, home.visible(hidden, true, true), first, end), kept);
            if (outgoing.length) layers.push({ vertices: vertices(model), alpha, spans: outgoing, indoor: true,
              fade: flat.fade.far.value, bodies: [] });
          }
        }
        layers.push({ vertices: vertices(model), alpha, spans: kept,
          bodies: instances(detail?.parts, c), ...(part.indoor && { indoor: true }) });
      }
      if (!overlay?.replaceAll && fadedSpans?.length) {
        const valid = fadedSpans.filter(([a, b]) => b > a);
        if (valid.length) layers.push({ vertices: meshVertices(mesh), alpha: 0.16, spans: valid, bodies: [] });
      }
      const titled: DistrictDraw | null = districts && (districts.highlight || districts.titles.length) ? {
        highlight: districts.highlight && { wash: vertices(districts.highlight.wash), line: vertices(districts.highlight.line),
          alpha: districts.highlight.alpha },
        titles: districts.titles.map((title) => ({ letters: vertices(title.mesh), matrix: title.matrix, alpha: title.alpha,
          accent: title === districts.highlight?.title ? vertices(title.accent) : null })),
      } : null;
      const hole = overlay?.groundCut ?? openGround, groundCut = hole
        ? { cavity: vertices(hole.cavity), ...(hole.cap?.vertices.length && { cap: vertices(hole.cap) }), ...(hole.pool && { pool: hole.pool }) }
        : null;
      const frame: SceneFrame = {
        view: c, reach: Math.max(far, districts?.extent ?? 0) + 2, ratio, lighting: lit,
        backdrop: backdrop.frame(mesh.backdrop ?? null, c, !overlay?.replaceAll, overlay?.id,
          focus === undefined ? overlay?.focus : focus, sections, lit.day, lit.glow, shadowSun, replacedKeys, motionTick(motion), openingTiles),
        ...(groundCut && { groundCut }), base, districts: titled,
        flat, traffic: moving, ...(dots && dots.count > 0 && { dots }), layers,
        atmosphere: weather.sky || weather.slots.some((slot) => slot.solid || slot.transparent) ? weather : null,
        water: waterFrame(traffic, motion, c),
        ...(landmarkModels?.length && { landmarkModels }), ...(own && { own }),
        ...(crowd && { people: crowd }),
      };
      if (frame.backdrop && openWindows) frame.backdrop.openWindows = openWindows;
      const worn = split && frame.people;
      crown = (id) => {
        const f = worn && split.figures.find((figure) => figure.id === id);
        return f && worn.library.crown(f, worn.library.data, worn.seconds, c);
      };
      renderer.paint(frame);
      if (home.pending) again?.();
      // A sealed hall can contain a whole delegation behind the entrance, and an old city seen from high over it shows no
      // bodies: both fetch theirs on approach.
      if (people && !loaded && (!frame.backdrop?.venue && !people.romans || opened || somebodyNear(all, c, people))) requestLibrary(people.romans);
      const landmarksPending = !!landmarkModels?.some((m) => !renderer.landmarkReady?.(m.id) && landmarkState(m.id) !== "failed");
      // Bodies or landmark GLBs still waiting to finish loading ask for another frame.
      return bodies.idleVisible || bodies.pending || landmarksPending || !!frame.people?.moving || !!people && libraryWaiting();
    },
    canRefreshTraffic: renderer.canRefreshTraffic,
    ...(renderer.moveCamera && { moveCamera(view: SceneCamera, steady = false) { if (!steady) backdrop.pauseTrees(); return renderer.moveCamera!(view, steady); } }),
    surfaceAt: renderer.surfaceAt,
    prepare: renderer.prepare,
    warm: renderer.warm,
    use: renderer.use,
    load: (mesh) => {
      renderer.upload(meshVertices(mesh));
      extent(mesh);
    },
    prepareFloor(mesh) {
      if (mesh.faces.length < largeFloorFaces) return true;
      if (!floats.has(mesh)) vertices(mesh); else if (!extents.has(mesh)) extent(mesh); else return renderer.uploadFloor(vertices(mesh));
      return false;
    },
    warmAncient: renderer.warmAncient,
    uploadHorizon: (horizon) => {
      if (horizon.vertices.length >= terrainGroundFloats * 3) renderer.upload(horizon.vertices, true);
      if (horizon.structures && horizon.structures.length >= 18) renderer.upload(horizon.structures);
    },
    // A night light, shadow pass, or async atlas still going up counts as backdrop work in view.
    tiles: () => mergeUploadTileStats(backdrop.stats(), renderer.uploading(), !!renderer.uploadingAsyncOnly?.()),
    memory: renderer.memory,
    characters: renderer.characters,
    ...(renderer.landmarkReady && { landmarkReady: renderer.landmarkReady }),
    posed: () => posed,
    crown: (id) => crown(id),
    dispose() {
      backdrop.clear();
      home.dispose();
      order.clear();
      renderer.dispose();
    },
  };
}

// Upload the finished scene while the graphics programs link. The street mount owns the painter
// from the start of layout and disposes it if the mount is abandoned.
export function* loadSceneInSteps(painter: ScenePainter, warm: Promise<void> | void, mesh: SceneMesh, floor?: SceneMesh): Steps<void> {
  while (!mesh.deriveVertices(750, true)) yield;
  if (mesh.backdrop?.streetSurface && renderLook() === "current") yield* prepareStreetTexture();
  yield warm;
  while (!painter.use()) yield;
  yield;
  painter.load(mesh);
  if (mesh.backdrop?.ancientMaterial) {
    yield;
    painter.warmAncient?.();
  }
  const horizon = mesh.backdrop?.horizon?.();
  if (horizon) {
    yield;
    painter.uploadHorizon?.(horizon);
  }
  if (floor) while (!painter.prepareFloor(floor)) yield Promise.resolve();
  yield Promise.resolve();
}

function softwarePainter(canvas: HTMLCanvasElement): ScenePainter {
  let painter: Software | undefined, mesh: SceneMesh | undefined;
  return {
    paint(input) {
      if (!painter) painter = citySoftwarePainter(canvas, input.mesh);
      else if (mesh !== input.mesh) painter.replace(input.mesh);
      mesh = input.mesh;
      const { camera, ratio, overlay, traffic, dots, lighting, atmosphere, selected, motion, districts } = input;
      const width = Math.round(camera.w * ratio), height = Math.round(camera.h * ratio);
      if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
      return painter.draw(camera, ratio, overlay, traffic, lighting, atmosphere, districts, selected, motion, dots, input.sections);
    },
    surfaceAt: (view, x, y) => painter?.surfaceAt(view, x, y) ?? null,
    prepare: () => {},
    warm: () => {},
    use: () => true,
    load: () => {},
    prepareFloor: () => true,
    tiles: () => null,
    memory: () => null,
    characters: () => 0,
    posed: () => new Map(),
    crown: () => undefined,
    dispose: () => painter?.dispose(),
  };
}
