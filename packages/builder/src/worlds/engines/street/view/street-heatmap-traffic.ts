// The Traffic layer of the street heatmap: people ribbons on one side of each corridor, vehicles on the other,
// a dashed pulse where transit runs, and dashed rings on congestion hotspots.
import type { TrafficHeatmapPalette } from "../../../../ui/index.ts";
import type { SceneCamera } from "../../../shared/layout/index.ts";
import type { TrafficFilter } from "../../../shared/view/index.ts";
import type { TrafficLoadSnapshot } from "../layout/street-traffic-loads.ts";
import { projectOffsetPolyline, tracePath, type PolylineScratch } from "./street-heatmap-draw.ts";

const RIBBON_OFFSET_PX = 5.0;

function peopleStroke(ratio: number, palette: TrafficHeatmapPalette): { core: string; glow: string } {
  if (ratio >= 0.72) return { core: palette.peopleHigh, glow: palette.peopleGlowHigh };
  if (ratio >= 0.36) return { core: palette.peopleMid, glow: palette.peopleGlowMid };
  return { core: palette.peopleLow, glow: palette.peopleGlowLow };
}

function vehicleStroke(ratio: number, palette: TrafficHeatmapPalette): { core: string; glow: string } {
  if (ratio >= 0.85) return { core: palette.vehiclesHigh, glow: palette.vehiclesGlow };
  if (ratio >= 0.48) return { core: palette.vehiclesMid, glow: palette.vehiclesGlow };
  return { core: palette.vehiclesLow, glow: palette.vehiclesGlow };
}

export function drawTrafficLayer(
  ctx: CanvasRenderingContext2D,
  load: TrafficLoadSnapshot,
  camera: SceneCamera,
  palette: TrafficHeatmapPalette,
  zoomScale: number,
  alpha: number,
  filter: TrafficFilter,
  dashOffset: number,
  scratch: PolylineScratch,
): void {
  const peopleAlpha = alpha * (filter === "vehicles" ? 0.1 : 1);
  const vehAlpha = alpha * (filter === "people" ? 0.1 : 1);
  const offset = RIBBON_OFFSET_PX * zoomScale;

  if (peopleAlpha > 0.02) {
    for (const item of load.corridors) {
      if (item.people <= 0) continue;
      const style = peopleStroke(item.peopleRatio, palette);
      const coreW = (3.4 + Math.min(5.2, item.peopleRatio * 4.8)) * zoomScale;
      for (const poly of item.corridor.polylines) {
        const count = projectOffsetPolyline(poly, camera, offset, scratch);
        if (count < 2) continue;
        ctx.globalAlpha = peopleAlpha * 0.52;
        ctx.strokeStyle = style.glow;
        ctx.lineWidth = coreW * 2.6;
        tracePath(ctx, scratch.ox, scratch.oy, count);

        ctx.globalAlpha = peopleAlpha * 0.96;
        ctx.strokeStyle = style.core;
        ctx.lineWidth = coreW;
        tracePath(ctx, scratch.ox, scratch.oy, count);
      }
    }
  }

  if (vehAlpha > 0.02) {
    for (const item of load.corridors) {
      if (item.vehicles <= 0 && !item.transitActive) continue;
      const style = vehicleStroke(item.vehicleRatio, palette);
      const coreW = (3.4 + Math.min(4.8, item.vehicleRatio * 4.2)) * zoomScale;
      for (const poly of item.corridor.polylines) {
        const count = projectOffsetPolyline(poly, camera, -offset, scratch);
        if (count < 2) continue;
        ctx.globalAlpha = vehAlpha * 0.52;
        ctx.strokeStyle = style.glow;
        ctx.lineWidth = coreW * 2.6;
        tracePath(ctx, scratch.ox, scratch.oy, count);

        ctx.globalAlpha = vehAlpha * 0.96;
        ctx.strokeStyle = style.core;
        ctx.lineWidth = coreW;
        tracePath(ctx, scratch.ox, scratch.oy, count);

        if (item.transitActive) {
          ctx.save();
          ctx.globalAlpha = vehAlpha * 0.94;
          ctx.strokeStyle = palette.transitPulse;
          ctx.lineWidth = Math.max(1.8, coreW * 0.48);
          ctx.setLineDash([10, 12]);
          ctx.lineDashOffset = dashOffset;
          tracePath(ctx, scratch.ox, scratch.oy, count);
          ctx.restore();
        }
      }
    }
  }

  for (const h of load.hotspots) {
    const p = camera.project(h.at);
    if (p.x < -30 || p.x > camera.w + 30 || p.y < -30 || p.y > camera.h + 30) continue;
    const r = (13 + Math.min(12, h.loadPct * 0.12)) * zoomScale;
    ctx.save();
    ctx.globalAlpha = alpha * 0.9;
    ctx.strokeStyle = h.loadPct >= 75 || h.delayed >= 2 ? palette.hotspotHigh : palette.hotspotMid;
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}
