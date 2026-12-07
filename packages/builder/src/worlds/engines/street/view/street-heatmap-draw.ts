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

/** Draws the Activity heatmap layer: smooth radial density glows at homes, workplaces, squares, and venues. */
export function drawActivityLayer(
  ctx: CanvasRenderingContext2D,
  activity: ActivityLoadSnapshot,
  camera: SceneCamera,
  palette: TrafficHeatmapPalette,
  zoomScale: number,
  alpha: number,
): void {
  const unitPx = Math.max(0.8, camera.scale * 0.85);
  for (const pt of activity.points) {
    const p = camera.project(pt.at);
    const r = Math.max(18 * zoomScale, Math.min(92 * zoomScale, pt.radius * unitPx * (0.75 + pt.intensity * 0.9)));
    if (p.x < -r || p.x > camera.w + r || p.y < -r || p.y > camera.h + r) continue;
    const coreColor = pt.intensity >= 0.7 ? palette.peopleHigh
      : pt.intensity >= 0.38 ? palette.peopleMid
      : palette.peopleLow;
    const midColor = pt.intensity >= 0.7 ? palette.peopleGlowHigh
      : pt.intensity >= 0.38 ? palette.peopleGlowMid
      : palette.peopleGlowLow;
    const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
    grad.addColorStop(0, coreColor);
    grad.addColorStop(0.42, midColor);
    grad.addColorStop(1, "transparent");

    ctx.save();
    ctx.globalAlpha = alpha * (0.36 + pt.intensity * 0.44);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
