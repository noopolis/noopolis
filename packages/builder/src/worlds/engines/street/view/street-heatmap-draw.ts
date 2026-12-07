// 2D canvas drawing helpers for the street heatmap overlay (Traffic ribbons, Transit lines/stops, Activity density).
import type { TrafficHeatmapPalette } from "../../../../ui/index.ts";
import type { SceneCamera } from "../../../shared/layout/scene-camera.ts";
import type { ActivityLoadSnapshot, TransitLoadSnapshot } from "../layout/street-heatmap-layers.ts";
import type { Point3 } from "../layout/street-path-types.ts";

export interface PolylineScratch {
  px: Float32Array;
  py: Float32Array;
  ox: Float32Array;
  oy: Float32Array;
}

export function createPolylineScratch(initial = 64): PolylineScratch {
  return {
    px: new Float32Array(initial),
    py: new Float32Array(initial),
    ox: new Float32Array(initial),
    oy: new Float32Array(initial),
  };
}

export function projectOffsetPolyline(
  pts: readonly Point3[],
  camera: SceneCamera,
  offsetPx: number,
  scratch: PolylineScratch,
): number {
  const n = pts.length;
  if (n > scratch.px.length) {
    let nextCap = scratch.px.length;
    while (nextCap < n) nextCap *= 2;
    scratch.px = new Float32Array(nextCap);
    scratch.py = new Float32Array(nextCap);
    scratch.ox = new Float32Array(nextCap);
    scratch.oy = new Float32Array(nextCap);
  }
  const { px, py, ox, oy } = scratch;
  for (let i = 0; i < n; i++) {
    const p = camera.project(pts[i]!);
    px[i] = p.x;
    py[i] = p.y;
  }
  if (offsetPx === 0) {
    for (let i = 0; i < n; i++) {
      ox[i] = px[i]!;
      oy[i] = py[i]!;
    }
    return n;
  }
  for (let i = 0; i < n; i++) {
    const pi = i > 0 ? i - 1 : 0;
    const ni = i + 1 < n ? i + 1 : n - 1;
    const dx = px[ni]! - px[pi]!;
    const dy = py[ni]! - py[pi]!;
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) {
      ox[i] = px[i]!;
      oy[i] = py[i]!;
    } else {
      ox[i] = px[i]! + (-dy / len) * offsetPx;
      oy[i] = py[i]! + (dx / len) * offsetPx;
    }
  }
  return n;
}

export function tracePath(ctx: CanvasRenderingContext2D, ox: Float32Array, oy: Float32Array, count: number): void {
  if (count < 2) return;
  ctx.beginPath();
  ctx.moveTo(ox[0]!, oy[0]!);
  for (let i = 1; i < count; i++) ctx.lineTo(ox[i]!, oy[i]!);
  ctx.stroke();
}

function transitLineStroke(ratio: number, palette: TrafficHeatmapPalette): { core: string; glow: string } {
  if (ratio >= 0.78) return { core: palette.vehiclesHigh, glow: palette.vehiclesGlow };
  if (ratio >= 0.36) return { core: palette.vehiclesMid, glow: palette.vehiclesGlow };
  return { core: palette.vehiclesLow, glow: palette.vehiclesGlow };
}

/** Draws the Transit heatmap layer: transit lines weighted by rider load, active pulses, and weighted stop rings. */
export function drawTransitLayer(
  ctx: CanvasRenderingContext2D,
  transit: TransitLoadSnapshot,
  camera: SceneCamera,
  palette: TrafficHeatmapPalette,
  zoomScale: number,
  alpha: number,
  dashOffset: number,
  scratch: PolylineScratch,
): void {
  const hasLines = transit.lines.length > 0;
  if (hasLines) {
    for (const item of transit.lines) {
      const active = item.riders > 0 || item.vehicles > 0;
      const ratio = item.loadRatio;
      const style = transitLineStroke(ratio, palette);
      const coreW = (active ? 3.2 + Math.min(5.2, ratio * 4.4) : 2.0) * zoomScale;
      const baseAlpha = active ? alpha : alpha * 0.44;
      for (const poly of item.line.polylines) {
        const count = projectOffsetPolyline(poly, camera, 0, scratch);
        if (count < 2) continue;

        ctx.globalAlpha = baseAlpha * (active ? 0.5 : 0.22);
        ctx.strokeStyle = style.glow;
        ctx.lineWidth = coreW * 2.5;
        tracePath(ctx, scratch.ox, scratch.oy, count);

        ctx.globalAlpha = baseAlpha * (active ? 0.94 : 0.62);
        ctx.strokeStyle = style.core;
        ctx.lineWidth = coreW;
        tracePath(ctx, scratch.ox, scratch.oy, count);

        if (active) {
          ctx.save();
          ctx.globalAlpha = alpha * 0.9;
          ctx.strokeStyle = palette.transitPulse;
          ctx.lineWidth = Math.max(1.6, coreW * 0.44);
          ctx.setLineDash([10, 12]);
          ctx.lineDashOffset = dashOffset;
          tracePath(ctx, scratch.ox, scratch.oy, count);
          ctx.restore();
        }
      }
    }
  } else {
    for (const item of transit.corridors) {
      const style = transitLineStroke(item.vehicleRatio, palette);
      const coreW = (3.0 + Math.min(4.8, item.vehicleRatio * 4.0)) * zoomScale;
      for (const poly of item.corridor.polylines) {
        const count = projectOffsetPolyline(poly, camera, 0, scratch);
        if (count < 2) continue;
        ctx.globalAlpha = alpha * 0.48;
        ctx.strokeStyle = style.glow;
        ctx.lineWidth = coreW * 2.4;
        tracePath(ctx, scratch.ox, scratch.oy, count);
        ctx.globalAlpha = alpha * 0.92;
        ctx.strokeStyle = style.core;
        ctx.lineWidth = coreW;
        tracePath(ctx, scratch.ox, scratch.oy, count);
      }
    }
  }

  for (const item of transit.stops) {
    const p = camera.project(item.stop.at);
    if (p.x < -30 || p.x > camera.w + 30 || p.y < -30 || p.y > camera.h + 30) continue;
    const ratio = item.loadRatio;
    const r = (item.stop.hub ? 5.2 : 3.6) * zoomScale + Math.min(7.5, ratio * 6.5) * zoomScale;
    const hot = ratio >= 0.65;
    ctx.save();
    ctx.globalAlpha = alpha * (item.load > 0 ? 0.88 : 0.52);
    ctx.fillStyle = hot ? palette.peopleGlowHigh : palette.transitStopFill;
    ctx.strokeStyle = hot ? palette.hotspotHigh : palette.transitStopRing;
    ctx.lineWidth = (item.stop.hub ? 2.2 : 1.6) * Math.min(1.4, zoomScale);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

const FIELD_SCALE = 4;
const activityFieldCache = new WeakMap<CanvasRenderingContext2D, { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }>();
const paletteLutCache = new WeakMap<TrafficHeatmapPalette, Uint8ClampedArray>();

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, "");
  if (clean.length === 6) {
    return [
      parseInt(clean.slice(0, 2), 16) || 0,
      parseInt(clean.slice(2, 4), 16) || 0,
      parseInt(clean.slice(4, 6), 16) || 0,
    ];
  }
  return [230, 180, 108];
}

function lerp(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

function getActivityLut(palette: TrafficHeatmapPalette): Uint8ClampedArray {
  const cached = paletteLutCache.get(palette);
  if (cached) return cached;
  const low = parseHexRgb(palette.peopleLow);
  const mid = parseHexRgb(palette.peopleMid);
  const high = parseHexRgb(palette.peopleHigh);
  const peak: [number, number, number] = [255, 244, 214];
  const lut = new Uint8ClampedArray(256 * 4);
  for (let i = 0; i < 256; i++) {
    const o = i * 4;
    if (i < 12) continue;
    const t = (i - 12) / 243;
    let r: number, g: number, b: number, a: number;
    if (t < 0.34) {
      const k = t / 0.34;
      r = low[0]; g = low[1]; b = low[2];
      a = lerp(42, 152, k);
    } else if (t < 0.68) {
      const k = (t - 0.34) / 0.34;
      r = lerp(low[0], mid[0], k);
      g = lerp(low[1], mid[1], k);
      b = lerp(low[2], mid[2], k);
      a = lerp(152, 206, k);
    } else if (t < 0.9) {
      const k = (t - 0.68) / 0.22;
      r = lerp(mid[0], high[0], k);
      g = lerp(mid[1], high[1], k);
      b = lerp(mid[2], high[2], k);
      a = lerp(206, 232, k);
    } else {
      const k = (t - 0.9) / 0.1;
      r = lerp(high[0], peak[0], k);
      g = lerp(high[1], peak[1], k);
      b = lerp(high[2], peak[2], k);
      a = lerp(232, 245, k);
    }
    lut[o] = r;
    lut[o + 1] = g;
    lut[o + 2] = b;
    lut[o + 3] = a;
  }
  paletteLutCache.set(palette, lut);
  return lut;
}

/** Draws the Activity heatmap layer as a continuous, colorized density field across places, squares, and busy streets. */
export function drawActivityLayer(
  ctx: CanvasRenderingContext2D,
  activity: ActivityLoadSnapshot,
  camera: SceneCamera,
  palette: TrafficHeatmapPalette,
  zoomScale: number,
  alpha: number,
): void {
  if (!activity.points.length) return;
  let field = activityFieldCache.get(ctx);
  if (!field) {
    const canvas = document.createElement("canvas");
    const fieldCtx = canvas.getContext("2d", { willReadFrequently: true });
    if (!fieldCtx) return;
    field = { canvas, ctx: fieldCtx };
    activityFieldCache.set(ctx, field);
  }
  const fw = Math.max(1, Math.ceil(camera.w / FIELD_SCALE));
  const fh = Math.max(1, Math.ceil(camera.h / FIELD_SCALE));
  if (field.canvas.width !== fw || field.canvas.height !== fh) {
    field.canvas.width = fw;
    field.canvas.height = fh;
  }

  const fctx = field.ctx;
  fctx.setTransform(1, 0, 0, 1, 0, 0);
  fctx.clearRect(0, 0, fw, fh);

  const unitPx = Math.max(1.2, camera.scale * 1.15);
  for (const pt of activity.points) {
    const p = camera.project(pt.at);
    const cssR = Math.max(38 * zoomScale, Math.min(115 * zoomScale, (28 + pt.radius * unitPx) * (0.72 + pt.intensity * 0.78)));
    if (p.x < -cssR || p.x > camera.w + cssR || p.y < -cssR || p.y > camera.h + cssR) continue;
    const fx = p.x / FIELD_SCALE;
    const fy = p.y / FIELD_SCALE;
    const fr = Math.max(6, cssR / FIELD_SCALE);
    const weight = Math.min(0.88, 0.24 + pt.intensity * 0.56);
    const grad = fctx.createRadialGradient(fx, fy, 0, fx, fy, fr);
    grad.addColorStop(0, palette.peopleHigh);
    grad.addColorStop(0.55, palette.peopleGlowHigh);
    grad.addColorStop(1, "transparent");
    fctx.globalAlpha = weight;
    fctx.fillStyle = grad;
    fctx.beginPath();
    fctx.arc(fx, fy, fr, 0, Math.PI * 2);
    fctx.fill();
  }

  const img = fctx.getImageData(0, 0, fw, fh);
  const data = img.data;
  const lut = getActivityLut(palette);
  for (let i = 0; i < data.length; i += 4) {
    const density = data[i + 3] ?? 0;
    if (density < 12) {
      data[i + 3] = 0;
      continue;
    }
    const o = density * 4;
    data[i] = lut[o]!;
    data[i + 1] = lut[o + 1]!;
    data[i + 2] = lut[o + 2]!;
    data[i + 3] = lut[o + 3]!;
  }
  fctx.putImageData(img, 0, 0);

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.globalAlpha = alpha * 0.92;
  ctx.drawImage(field.canvas, 0, 0, camera.w, camera.h);
  ctx.restore();
}
