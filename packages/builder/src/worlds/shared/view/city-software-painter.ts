import {
  trafficPoint, trafficVisible, neutralLight, type CityLight, atmosphereSoftware, districtBackdrop, type Rect, at, DOT_INSTANCE_FLOATS, unpackRgb,
} from "../layout/index.ts";
import type { AtmosphereSource, SceneCamera, Vec3 } from "../layout/index.ts";
import { bodyBuildBudget, drawTrafficOpacity, robotBodyFrame, robotDetailBudget } from "../three/index.ts";
import { sectionFaces } from "./section-faces.ts";
import type { BuildingSection, DotDraw, MeshLayer, Overlay, SceneMesh, TrafficItem } from "../three/index.ts";
import {
  join, sameFigures, toneTables, type BodyFrame, type Buffers, type PaintDistricts, type PaintedFace, type PaintItem, type PaintMotion,
  type PaintOverlay, type ToneTables,
} from "./city-software-support.ts";
import type { PixelImage } from "./city-software-support.ts";

export type { PixelImage };

// The same adapters the scene painter makes for the shared robot code.
const bodyFrame: (camera: SceneCamera, mesh: SceneMesh, overlay: Overlay | undefined, traffic: readonly TrafficItem[] | undefined,
  limit: number, selected: string | null | undefined, motion: unknown, budget: number) => BodyFrame = robotBodyFrame;
const byOpacity: (traffic: readonly TrafficItem[] | undefined, draw: (items: TrafficItem[], alpha: number) => void) => void = drawTrafficOpacity;

export interface SoftwarePainter {
  draw(cam: SceneCamera, ratio: number, overlay?: PaintOverlay | null, traffic?: readonly TrafficItem[] | null, lighting?: CityLight,
    atmosphere?: AtmosphereSource | null, districts?: PaintDistricts | null, selectedId?: string | null, motion?: PaintMotion | null,
    dots?: DotDraw | null, sections?: readonly BuildingSection[]): boolean;
  surfaceAt(view: SceneCamera, x: number, y: number): Vec3 | null;
  replace(next: SceneMesh): void;
  dispose(): void;
}

// What the painter reads of a canvas and its 2D context.
export interface SoftwareContext {
  createImageData(width: number, height: number): PixelImage;
  putImageData(image: PixelImage, x: number, y: number, left: number, top: number, width: number, height: number): void;
}
export interface SoftwareCanvas { width: number; height: number; getContext(type: "2d"): SoftwareContext | null }

export function citySoftwarePainter(canvas: SoftwareCanvas, mesh: SceneMesh): SoftwarePainter {
  const ctx = canvas.getContext("2d"), weather = atmosphereSoftware(), districtBase = districtBackdrop();
  let previousTraffic = false, previousCuts = "";
  let buffers: Buffers | null = null;
  let previous: SceneCamera | null | undefined, previousOverlay: PaintOverlay | null | undefined, previousRatio: number | undefined;
  let painted: Rect | null | undefined;
  let previousLight: CityLight | undefined, tables: ToneTables | undefined, previousTick: number | undefined;
  let previousTitles: PaintDistricts["titles"] | null, previousFigures: ReadonlySet<string> | null | undefined, previousBodies: ReadonlySet<string> | null | undefined;
  function restore(b: Buffers, rect: Rect, width: number) {
    for (let y = rect.top; y < rect.bottom; y++) {
      const start = y * width + rect.left, end = y * width + rect.right;
      b.image.data.set(b.basePixels.subarray(4 * start, 4 * end), 4 * start);
      b.depth.set(b.baseDepth.subarray(start, end), start);
      b.emission.set(b.baseEmission.subarray(start, end), start);
    }
  }
  function draw(cam: SceneCamera, ratio: number, overlay?: PaintOverlay | null, traffic?: readonly TrafficItem[] | null,
    lighting: CityLight = neutralLight, atmosphere?: AtmosphereSource | null, districts?: PaintDistricts | null,
    selectedId?: string | null, motion?: PaintMotion | null, dots?: DotDraw | null, sections?: readonly BuildingSection[]): boolean {
    const w = canvas.width, h = canvas.height;
    if (!w || !h) return false;
    if (!ctx) throw new Error("The software painter needs a 2D canvas.");
    if (!buffers || buffers.image.width !== w || buffers.image.height !== h) {
      const image = ctx.createImageData(w, h);
      const basePixels = new Uint8ClampedArray(w * h * 4), baseDepth = new Float32Array(w * h);
      const baseEmission = new Uint8Array(w * h);
      const depth = new Float32Array(w * h), emission = new Uint8Array(w * h);
      buffers = { image, depth, basePixels, baseDepth, emission, baseEmission, lit: null,
        surfaces: [{ base: basePixels, live: image.data, channels: 4, blank: n => new Uint8ClampedArray(n) },
          { base: baseDepth, live: depth, channels: 1, blank: n => new Float32Array(n) },
          { base: baseEmission, live: emission, channels: 1, blank: n => new Uint8Array(n) }] };
      previous = null;
    }
    const buf = buffers, { image, depth, basePixels, baseDepth, emission, baseEmission } = buf;
    const bodies = bodyFrame(cam, mesh, overlay ?? undefined, traffic ?? undefined, robotDetailBudget.software, selectedId, motion, bodyBuildBudget);
    const baseHidden = !overlay?.replaceAll && mesh.figures?.size ? bodies.base?.hidden ?? overlay?.hidden : null;
    const baseTick = bodies.base && !motion?.reducedMotion ? motion?.tick : undefined;
    function paintFace(face: PaintedFace, alpha = 1, backdrop?: Uint8ClampedArray | null, item?: PaintItem | null, behindEmission?: Uint8Array | null) {
      const pts = face.points.map((point) => {
        const p = item && "project" in item ? item.project(point) : cam.project(item ? trafficPoint(point, item) : point);
        return { x: p.x * ratio, y: p.y * ratio, z: p.depth };
      });
      const a = pts[0];
      if (!a) return;
      const ink = item && face.tint ? face.slot && item.palette ? unpackRgb(item.palette[face.slot - 1] ?? 0) : item.ink : undefined;
      const rgb = ink ? ink.map(v => Math.round(v * (face.tint ?? 0) * 255)) : face.paint.rgb.map(v => Math.round(v * 255));
      for (let i = 1; i + 1 < pts.length; i++) {
        const b = pts[i], c = pts[i + 1];
        if (!b || !c) continue;
        const det = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
        if (!Number.isFinite(det) || Math.abs(det) < 0.00001) continue;
        const l = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x))),
          r = Math.min(w - 1, Math.ceil(Math.max(a.x, b.x, c.x)));
        const top = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y))),
          bottom = Math.min(h - 1, Math.ceil(Math.max(a.y, b.y, c.y)));
        for (let y = top; y <= bottom; y++)
          for (let x = l; x <= r; x++) {
            const u = ((b.y - c.y) * (x + 0.5 - c.x) + (c.x - b.x) * (y + 0.5 - c.y)) / det;
            const v = ((c.y - a.y) * (x + 0.5 - c.x) + (a.x - c.x) * (y + 0.5 - c.y)) / det;
            if (u < 0 || v < 0 || u + v > 1) continue;
            // A perspective camera makes reciprocal eye depth linear across a projected triangle.
            const z = cam.perspective ? 1 / (u / a.z + v / b.z + (1 - u - v) / c.z) : u * a.z + v * b.z + (1 - u - v) * c.z;
            const j = y * w + x;
            if (z < at(depth, j)) continue;
            depth[j] = z;
            const light = face.paint.emissive ? 255 : 0;
            const k = j * 4;
            if (backdrop) {
              const behind = ((1 - alpha) * at(backdrop, k + 3)) / 255,
                out = alpha + behind;
              for (let n = 0; n < 3; n++) image.data[k + n] = (at(rgb, n) * alpha + at(backdrop, k + n) * behind) / out;
              image.data[k + 3] = 255 * out;
              emission[j] = Math.round((light * alpha + at(behindEmission ?? emission, j) * behind) / out);
            } else {
              emission[j] = light;
              image.data[k] = at(rgb, 0);
              image.data[k + 1] = at(rgb, 1);
              image.data[k + 2] = at(rgb, 2);
              image.data[k + 3] = 255;
            }
          }
      }
    }
    function paintBody(item: TrafficItem, alpha = 1, backdrop?: Uint8ClampedArray | null, behindEmission?: Uint8Array | null) {
      for (const face of item.mesh.faces) paintFace(face, alpha, backdrop, item, behindEmission);
    }
    const titles = districts?.titles, boundary = districts?.highlight || null;
    const prev = previous;
    const cuts = new Map((sections ?? []).flatMap(({ building, height }) => typeof building.key === "string" ? [[building.key, height] as const] : []));
    const cutKey = [...cuts].join("|");
    const sameStreet = Boolean(cutKey === previousCuts && (titles === previousTitles || !titles?.length && !previousTitles?.length) &&
      previousRatio === ratio && prev && prev.scale === cam.scale &&
      prev.ox === cam.ox && prev.oy === cam.oy &&
      cam.right.every((v, i) => v === prev.right[i]) && cam.down.every((v, i) => v === prev.down[i]) &&
      previousOverlay?.id === overlay?.id && previousOverlay?.replaceAll === overlay?.replaceAll &&
      (previousOverlay?.staticBackdrop || null) === (overlay?.staticBackdrop || null) &&
      sameFigures(previousFigures, baseHidden) && sameFigures(previousBodies, bodies.base?.ids));
    previousCuts = cutKey;
    const preview = overlay?.streetScenery ? overlay.preview : null;
    const priorPreview = previousOverlay?.streetScenery ? previousOverlay.preview : null;
    const full = !sameStreet || (overlay && !overlay.streetScenery) || (previousOverlay && !previousOverlay.streetScenery);
    const sky = weather.prepare(atmosphere, cam, ratio, w, h, sameStreet);
    const hasDots = Boolean(dots && dots.count > 0);
    if (!full && !traffic?.length && !hasDots && !previousTraffic && !sky.changed && lighting === previousLight &&
      preview === priorPreview && boundary === districtBase.current && previousTick === baseTick) return bodies.idleVisible || bodies.pending;
    if (!sameStreet) {
      image.data.fill(0);
      depth.fill(-Infinity);
      emission.fill(0);
      if (!overlay?.replaceAll) {
        for (const face of mesh.faces) if ((!overlay || overlay.streetScenery || face.owner !== overlay.id) &&
          (!face.figure || !baseHidden?.has(face.figure))) {
          const height = face.owner && !face.figure ? cuts.get(face.owner) : undefined;
          if (height === undefined) paintFace(face);
          else for (const part of sectionFaces(face, height)) paintFace(part);
        }
      }
      for (const face of overlay?.staticBackdrop?.faces || []) paintFace(face);
      for (const label of titles || []) for (const face of label.mesh.faces) paintFace(face,1,null,label);
      basePixels.set(image.data);
      baseDepth.set(depth);
      baseEmission.set(emission);
      districtBase.reset();
    } else if (full) {
      image.data.set(basePixels);
      depth.set(baseDepth);
      emission.set(baseEmission);
    } else if (painted) restore(buf, painted, w);
    let dirty = painted;
    if (boundary !== districtBase.current) {
      const changes=districtBase.update(boundary,cam,ratio,w,h,buf.surfaces,() => {
        if (!boundary) return;
        for (const f of boundary.wash.faces) paintFace(f,boundary.alpha,basePixels,undefined,baseEmission);
        for (const f of boundary.line.faces) paintFace(f);
        if (boundary.title) for (const f of boundary.title.accent.faces) paintFace(f,1,null,boundary.title);
      });
      for (const rect of changes) dirty=join(dirty,rect);
    }
    painted = null;
    function drawBodies(items: TrafficItem[], alpha: number) {
      const backdrop = alpha < 1 ? image.data.slice() : null;
      const behindEmission = backdrop && emission.slice();
      for (const item of items) {
        if (!trafficVisible(item, cam)) continue;
        const spot = cam.project(item.at), r = cam.scale * (item.mesh.radius ?? NaN) * item.scale;
        const rect = { left: Math.max(0, Math.floor((spot.x - r) * ratio) - 1),
          top: Math.max(0, Math.floor((spot.y - r) * ratio) - 1),
          right: Math.min(w, Math.ceil((spot.x + r) * ratio) + 1),
          bottom: Math.min(h, Math.ceil((spot.y + r) * ratio) + 1) };
        painted = join(painted, rect);
        paintBody(item, alpha, backdrop, behindEmission);
      }
    }
    if (bodies.base) drawBodies(bodies.base.parts, 1);
    byOpacity(bodies.traffic, drawBodies);
    if (dots && dots.count > 0) {
      const d = dots.data;
      for (let i = 0; i < dots.count; i++) {
        const o = i * DOT_INSTANCE_FLOATS;
        const p = cam.project([d[o] ?? 0, d[o + 1] ?? 0, d[o + 2] ?? 0]);
        const cx = p.x * ratio, cy = p.y * ratio, rad = Math.max(1, ((d[o + 3] ?? 3) * 0.5) * ratio);
        const l = Math.max(0, Math.floor(cx - rad)), r = Math.min(w - 1, Math.ceil(cx + rad));
        const top = Math.max(0, Math.floor(cy - rad)), bottom = Math.min(h - 1, Math.ceil(cy + rad));
        if (l > r || top > bottom) continue;
        painted = join(painted, { left: l, top, right: r + 1, bottom: bottom + 1 });
        const alpha = d[o + 7] ?? 1;
        const cr = Math.round((d[o + 4] ?? 1) * 255), cg = Math.round((d[o + 5] ?? 1) * 255), cb = Math.round((d[o + 6] ?? 1) * 255);
        for (let y = top; y <= bottom; y++)
          for (let x = l; x <= r; x++) {
            const j = y * w + x;
            if (p.depth + 0.45 < at(depth, j)) continue;
            const k = j * 4;
            image.data[k] = Math.round(cr * alpha + at(image.data, k) * (1 - alpha));
            image.data[k + 1] = Math.round(cg * alpha + at(image.data, k + 1) * (1 - alpha));
            image.data[k + 2] = Math.round(cb * alpha + at(image.data, k + 2) * (1 - alpha));
            image.data[k + 3] = 255;
          }
      }
    }
    if (preview) {
      const p = cam.project(preview.center), e = preview.extent;
      const reach = (axis: readonly number[]) => (Math.abs(at(axis, 0))*at(e, 0) + Math.abs(at(axis, 1))*at(e, 1) + Math.abs(at(axis, 2))*at(e, 2)) * cam.scale;
      const rx = reach(cam.right), ry = reach(cam.down);
      const rect = { left: Math.max(0, Math.floor((p.x-rx)*ratio)-1), top: Math.max(0, Math.floor((p.y-ry)*ratio)-1),
        right: Math.min(w, Math.ceil((p.x+rx)*ratio)+1), bottom: Math.min(h, Math.ceil((p.y+ry)*ratio)+1) };
      if (rect.left < rect.right && rect.top < rect.bottom) {
        painted = join(painted, rect);
        for (const face of preview.mesh.faces) paintFace(face, preview.alpha, basePixels, undefined, baseEmission);
      }
    }
    const layers: readonly MeshLayer[] = overlay?.streetScenery ? [] : overlay?.layers || [];
    for (const layer of layers) {
      if (layer.alpha <= 0) continue;
      const backdrop = layer.alpha < 1 ? image.data.slice() : null;
      const behindEmission = backdrop && emission.slice();
      const detail = bodies.layers.get(layer);
      const hidden = detail?.hidden ?? layer.hidden ?? overlay?.hidden;
      for (let i = layer.faceStart ?? 0; i < (layer.faceEnd ?? layer.mesh.faces.length); i++) {
        const face = layer.mesh.faces[i];
        if (face && (!face.figure || !hidden?.has(face.figure))) paintFace(face, layer.alpha, backdrop, undefined, behindEmission);
      }
      for (const item of detail?.parts || []) paintBody(item, layer.alpha, backdrop, behindEmission);
    }
    painted = join(painted, sky.rect);
    const rect = full || lighting !== previousLight ? { left: 0, top: 0, right: w, bottom: h } : join(dirty, painted);
    if (rect) {
      let output = image;
      if (lighting.glow || lighting.gain.some(channel => channel !== 1)) {
        const lit = buf.lit ??= ctx.createImageData(w, h);
        if (lighting !== previousLight || !tables) tables = toneTables(lighting);
        const tone = tables;
        const src = image.data, dest = lit.data;
        for (let y = rect.top; y < rect.bottom; y++) {
          const end = y * w + rect.right;
          for (let p = y * w + rect.left; p < end; p++) {
            const k = p * 4, coverage = at(emission, p), table = tone[coverage === 255 ? 1 : 0];
            dest[k] = at(table[0], at(src, k)); dest[k + 1] = at(table[1], at(src, k + 1));
            dest[k + 2] = at(table[2], at(src, k + 2)); dest[k + 3] = at(src, k + 3);
            if (coverage > 0 && coverage < 255) for (const i of [0, 1, 2] as const)
              dest[k + i] = at(dest, k + i) + (at(tone[1][i], at(src, k + i)) - at(dest, k + i)) * coverage / 255;
          }
        }
        output = lit;
      }
      if (sky.rect) weather.draw(output.data, depth, w, h);
      ctx.putImageData(output, 0, 0, rect.left, rect.top, rect.right - rect.left, rect.bottom - rect.top);
    }
    previousTraffic = Boolean(traffic?.length) || hasDots;
    previousLight = lighting;
    previous = cam;
    previousOverlay = overlay;
    previousFigures = baseHidden;
    previousBodies = bodies.base?.ids;
    previousTick = baseTick;
    previousTitles = titles;
    previousRatio = ratio;
    return bodies.idleVisible || bodies.pending;
  }
  return {
    draw,
    surfaceAt(view, x, y) {
      if (!buffers || !previousRatio) return null;
      const col = Math.floor(x * previousRatio), row = Math.floor(y * previousRatio);
      if (col < 0 || col >= canvas.width || row < 0 || row >= canvas.height) return null;
      const depth = buffers.depth[row * canvas.width + col];
      if (depth === undefined || !Number.isFinite(depth)) return null;
      const eye = view.perspective, scale = eye ? -depth / eye.focal : 1 / view.scale;
      // paintFace samples the centre of each drawing-buffer pixel.
      const u = ((col + .5) / previousRatio - view.ox) * scale, v = ((row + .5) / previousRatio - view.oy) * scale;
      const axis = (i: 0 | 1 | 2) => (eye?.eye[i] ?? 0) + u * view.right[i] + v * view.down[i] + depth * view.front[i];
      return [axis(0), axis(1), axis(2)];
    },
    replace(next) {
      mesh = next;
      previous = null;
    },
    dispose() { weather.dispose(); districtBase.reset(); previousTitles = previousFigures = previousBodies = null;
      buffers = previous = previousOverlay = null; },
  };
}
