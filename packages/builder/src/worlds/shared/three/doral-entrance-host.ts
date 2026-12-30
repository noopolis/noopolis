// Zero-cost lazy host for DoralEntranceLayer inside SceneRenderer: never imports GLTFLoader,
// KTX2Loader, EXRLoader, or MeshoptDecoder unless a Doral frame is actually painted.
import type { WebGLRenderer } from "three";
import type { AxisView } from "./axis-camera.ts";
import type { BackdropDraw, CarHolder, LayerDraw, SceneLighting, Span, TileDraw } from "./scene-frame.ts";
import type { DoralEntranceLayer } from "./doral-entrance-layer.ts";
import type { DoralAerialLayer } from "./doral-aerial-layer.ts";
import type { StreetCarPlacement } from "./street-car-catalog.ts";

function mergeSpans(existing: readonly Span[], added: readonly Span[]): Span[] {
  if (!added.length) return [...existing];
  const all = [...existing, ...added].sort((a, b) => a[0] - b[0]);
  const out: Span[] = [];
  for (const [s, e] of all) {
    if (e <= s) continue;
    const prev = out[out.length - 1];
    if (prev && s <= prev[1]) out[out.length - 1] = [prev[0], Math.max(prev[1], e)];
    else out.push([s, e]);
  }
  return out;
}

function withoutSpans(spans: readonly Span[], holes: readonly Span[]): Span[] {
  return holes.reduce<Span[]>((left, [from, to]) => left.flatMap(([a, b]): Span[] =>
    to <= a || from >= b ? [[a, b]] : [[a, Math.max(a, from)], [Math.min(b, to), b]]).filter(([a, b]) => b > a), [...spans]);
}

const ENTRANCE_X = -151.5;
const ENTRANCE_Y = 0.334;
const ENTRANCE_Z = -13.5;

/** True when the camera is zoomed into or looking at the Doral Main Entrance (not whole-resort overview or cutaway). */
function entranceInView(view: AxisView, opened?: string | null): boolean {
  if (opened) return false;
  if (view.perspective) {
    const e = view.perspective.eye;
    return Math.hypot(((e[0] ?? 0) - ENTRANCE_X) * 2.4, ((e[2] ?? 0) - ENTRANCE_Z) * 2.4) < 340;
  }
  const spanM = (view.w / Math.max(view.scale, 0.01)) * 2.4;
  if (spanM > 360) return false;
  const sx = view.ox + (ENTRANCE_X * view.right[0] + ENTRANCE_Y * view.right[1] + ENTRANCE_Z * view.right[2]) * view.scale;
  const sy = view.oy + (ENTRANCE_X * view.down[0] + ENTRANCE_Y * view.down[1] + ENTRANCE_Z * view.down[2]) * view.scale;
  const padPx = (75 / 2.4) * view.scale;
  return sx >= -padPx && sx <= view.w + padPx && sy >= -padPx && sy <= view.h + padPx;
}

/** True from 22 m up, and in any overview: there the measured trees and cars of the whole site are wanted at once. */
function aerialInView(view: AxisView): boolean {
  return !view.perspective || (view.perspective.eye[1] ?? 0) * 2.4 >= 22;
}

/** At the front drive the porch blocks the far grounds. A turn towards the pool needs them again. */
export function groundsInView(view: AxisView): boolean {
  if (!view.perspective) return view.w / Math.max(.01, view.scale) * 2.4 < 900;
  if (aerialInView(view)) return true;
  const [x = 0, y = 0, z = 0] = view.perspective.eye;
  return y * 2.4 > 7 || x < ENTRANCE_X - 9 || x > ENTRANCE_X + 16
    || Math.abs(z - ENTRANCE_Z) > 5 || view.front[0] < .86 || view.w > 1.9 * view.perspective.focal;
}

export class DoralSceneHost {
  private readonly renderer: WebGLRenderer;
  private layer: DoralEntranceLayer | null = null;
  private aerial: DoralAerialLayer | null = null;
  private loading = false;
  private loadingAerial = false;
  private failed: Promise<unknown> | undefined;
  private failedAerial: Promise<unknown> | undefined;
  private disposed = false;
  private readyDirty = false;
  /** The eye stands in a closed hall that is drawn: nothing outside it is. */
  indoors = false;

  constructor(renderer: WebGLRenderer) {
    this.renderer = renderer;
  }

  private ensure(view: AxisView): void {
    if (this.layer || this.loading || this.disposed) return;
    const request = import("./doral-entrance-layer.ts");
    if (request === this.failed) return;
    this.loading = true;
    const minPx = Math.min(view.w, view.h);
    void request
      .then(({ DoralEntranceLayer: Layer }) => {
        this.failed = undefined;
        if (this.disposed) return;
        this.layer = new Layer(this.renderer, minPx);
        this.readyDirty = true;
      })
      .catch((err) => {
        this.failed = request;
        console.warn("Doral 3D scene module did not load:", err);
      })
      .finally(() => {
        this.loading = false;
      });
  }

  private ensureAerial(phone: boolean): void {
    if (this.aerial || this.loadingAerial || this.disposed) return;
    const request = import("./doral-aerial-layer.ts");
    if (request === this.failedAerial) return;
    this.loadingAerial = true;
    void request
      .then(({ DoralAerialLayer: Aerial }) => {
        this.failedAerial = undefined;
        if (this.disposed) return;
        this.aerial = new Aerial(this.renderer, phone);
        this.readyDirty = true;
      })
      .catch((err) => {
        this.failedAerial = request;
        console.warn("Doral aerial layer did not load:", err);
      })
      .finally(() => {
        this.loadingAerial = false;
      });
  }

  /** Masks out procedural backdrop buildings/fountain spans whose high-res 3D GLBs are now active. */
  maskTiles(draws: readonly TileDraw[], active: boolean | undefined, view: AxisView, opened?: string | null, court?: ReadonlySet<number>): readonly TileDraw[] {
    if (!active || opened) return draws;
    const hidden = new Set([...court ?? [], ...(entranceInView(view) && this.layer ? this.layer.hiddenIds() : []), ...this.aerial?.hiddenIds(view) ?? []]);
    if (!hidden.size) return draws;
    let changed = false;
    const masked = draws.map((draw) => {
      const spans = draw.tile.spans;
      if (!spans) return draw;
      const addFlats: Span[] = [];
      const addFacades: Span[] = [];
      for (const id of hidden) {
        const span = spans.get(id);
        if (!span) continue;
        if (span[1] > span[0]) addFlats.push([span[0], span[1]]);
        if (span[3] > span[2]) addFacades.push([span[2], span[3]]);
      }
      if (!addFlats.length && !addFacades.length) return draw;
      changed = true;
      return {
        ...draw,
        flats: mergeSpans(draw.flats, addFlats),
        facades: mergeSpans(draw.facades, addFacades),
      };
    });
    return changed ? masked : draws;
  }

  /** Takes the plain shells of the venues out of the scene's own mesh where a finished model or the air picture stands for them. */
  maskVenues(base: LayerDraw, backdrop: BackdropDraw | null, view: AxisView, court?: ReadonlySet<number>): LayerDraw {
    const spans = backdrop?.venue?.spans;
    if (!spans || backdrop.venue?.opened) return base;
    const high = this.aerial?.hiddenIds(view);
    const near = entranceInView(view) ? this.layer?.hiddenIds() : undefined;
    const holes: Span[] = [];
    for (const [id, span] of spans) if (high?.has(id) || near?.has(id) || court?.has(id)) holes.push(span);
    return holes.length ? { ...base, spans: withoutSpans(base.spans, holes),
      ...(base.shadowSpans && { shadowSpans: withoutSpans(base.shadowSpans, holes) }) } : base;
  }

  renderSky(active: boolean | undefined, view: AxisView, reach: number, lighting: SceneLighting, opened?: string | null, wet = 0): void {
    if (!active || this.disposed || this.indoors || !entranceInView(view, opened)) return;
    this.ensure(view);
    this.layer?.renderSky(view, reach, lighting, opened, wet);
  }

  render(active: boolean | undefined, view: AxisView, reach: number, lighting: SceneLighting, clock: number, opened?: string | null, wet = 0, finishedCars?: ReadonlySet<StreetCarPlacement>): void {
    if (!active || this.disposed || this.indoors) return;
    // A first visit away from the gate may cull some of its parts. Do not wait for those to load the pool.
    // Before the eye arrives, a fitted city map draws its own distant buildings.
    if (!opened && (this.aerial || groundsInView(view))) {
      this.ensureAerial(view.w < 640);
      this.aerial?.render(view, reach, lighting, opened, finishedCars, clock);
    }
    // From 60 m up the air picture shows the entrance itself.
    if (!entranceInView(view, opened) || this.aerial?.hiddenIds(view).size) return;
    this.ensure(view);
    if (this.layer && this.aerial) {
      this.layer.sitePalms.set(this.aerial.nearPalms(view));
      this.aerial.showPalms(this.layer.sitePalms.standing);
    }
    this.layer?.render(view, reach, lighting, clock, opened, wet);
  }

  /** `tiles` and, on the ground at Doral, its parked cars near the eye: all that holds finished street cars. */
  carHolders(tiles: readonly TileDraw[], onGround: boolean): readonly CarHolder[] {
    const cars = onGround && !this.indoors ? this.aerial?.nearCars() ?? [] : [];
    return cars.length ? [...tiles, { tile: { cars } }] : tiles;
  }

  /** A query for progress must never consume the last repaint of a paused visit. */
  pending(): boolean {
    return this.loading || this.loadingAerial || this.readyDirty || !!this.layer?.pending() || !!this.aerial?.pending();
  }

  begin(): void {
    this.readyDirty = false;
    this.layer?.begin();
    this.aerial?.begin();
  }

  dispose(): void {
    this.disposed = true;
    this.layer?.dispose();
    this.layer = null;
    this.aerial?.dispose();
    this.aerial = null;
  }
}
