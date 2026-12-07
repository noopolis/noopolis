// Traffic Heatmap 2A overlay + 2C 0.6s coarse-to-full crossfade renderer for the street world engine.
// Draws parallel people/vehicle ribbons, transit pulses, and delay hotspots on a dedicated 2D canvas
// aligned 1:1 with SceneCamera.project(), staying strictly under the 50 ms frame budget at 60x.
import { readTheme, trafficHeatmapTones, type TrafficHeatmapPalette } from "../../../../ui/index.ts";
import type { NormalizedLiveFrame } from "../../../contract/live-frame.ts";
import type { SceneCamera } from "../../../shared/layout/scene-camera.ts";
import type { TrafficFilter } from "../../../shared/view/map-layers-picker.ts";
import type { Point3, StreetNetwork } from "../layout/street-path-types.ts";
import {
  aggregateTrafficLoads,
  createTrafficCorridorIndex,
  createTrafficSmoothState,
  type TrafficCorridorIndex,
  type TrafficLoadSnapshot,
  type TrafficSmoothState,
  type TrafficVehicleSample,
  type TrafficWalkerSample,
} from "../layout/street-traffic-loads.ts";
import { createTrafficHeatmapChrome } from "./street-traffic-chrome.ts";

const CROSSFADE_MS = 600;
const RIBBON_OFFSET_PX = 5.0;

export interface TrafficHeatmapUi {
  showTraffic?: boolean | undefined;
  trafficFilter?: TrafficFilter | undefined;
}

export interface StreetTrafficHeatmap {
  readonly active: boolean;
  observe(frame: NormalizedLiveFrame | null | undefined, walkers: readonly TrafficWalkerSample[], vehicles: readonly TrafficVehicleSample[]): void;
  draw(camera: SceneCamera, pixelRatio: number): void;
  syncUi(): void;
  dispose(): void;
}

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

interface PolylineScratch {
  px: Float32Array;
  py: Float32Array;
  ox: Float32Array;
  oy: Float32Array;
}

function createPolylineScratch(initial = 64): PolylineScratch {
  return {
    px: new Float32Array(initial),
    py: new Float32Array(initial),
    ox: new Float32Array(initial),
    oy: new Float32Array(initial),
  };
}

function projectOffsetPolyline(pts: readonly Point3[], camera: SceneCamera, offsetPx: number, scratch: PolylineScratch): number {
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

function tracePath(ctx: CanvasRenderingContext2D, ox: Float32Array, oy: Float32Array, count: number): void {
  if (count < 2) return;
  ctx.beginPath();
  ctx.moveTo(ox[0]!, oy[0]!);
  for (let i = 1; i < count; i++) ctx.lineTo(ox[i]!, oy[i]!);
  ctx.stroke();
}

export function createStreetTrafficHeatmap(
  canvas: HTMLCanvasElement,
  network: StreetNetwork | undefined,
  ui: TrafficHeatmapUi,
  onUiChange: () => void,
): StreetTrafficHeatmap {
  const space = canvas.parentElement!;
  const pane = space.parentElement!;
  const abort = new AbortController(), { signal } = abort;

  const overlayCanvas = document.createElement("canvas");
  overlayCanvas.className = "traffic-heatmap-canvas";
  overlayCanvas.setAttribute("aria-hidden", "true");
  overlayCanvas.hidden = true;
  const nodesLayer = space.querySelector(".orbit-nodes");
  if (nodesLayer) space.insertBefore(overlayCanvas, nodesLayer);
  else space.append(overlayCanvas);

  const chrome = createTrafficHeatmapChrome(space, pane, signal, (filter) => {
    ui.trafficFilter = filter;
    chrome.syncFilter(filter);
    onUiChange();
    dirty = true;
    repaint();
  });

  let index: TrafficCorridorIndex | null = null;
  let smooth: TrafficSmoothState | null = null;
  let latestLoad: TrafficLoadSnapshot | null = null;
  let lastCamera: SceneCamera | undefined;
  let lastRatio = 1;
  let lastRenderTick = 0;
  let jumpPhase: "full" | "coarse" | "handoff" = "full";
  let handoffStart = 0;
  let animRaf = 0;
  let dirty = true;
  let lastCameraSig = "";
  let lastTheme = "";
  let disposed = false;
  const scratch = createPolylineScratch();

  function ensureIndex(): TrafficCorridorIndex {
    if (!index) {
      index = createTrafficCorridorIndex(network);
      smooth = createTrafficSmoothState(index.corridors.length);
    }
    return index;
  }

  function currentAlpha(now: number): number {
    if (jumpPhase === "coarse") return 1;
    if (jumpPhase === "handoff") {
      const elapsed = now - handoffStart;
      if (elapsed >= CROSSFADE_MS) {
        jumpPhase = "full";
        delete pane.dataset["trafficJump"];
        chrome.setCoarseState(null, "full");
        return ui.showTraffic ? 0.94 : 0;
      }
      const t = elapsed / CROSSFADE_MS;
      const eased = 1 - (1 - t) * (1 - t);
      return ui.showTraffic ? 1 - eased * 0.06 : 1 - eased;
    }
    return ui.showTraffic ? 0.94 : 0;
  }

  function scheduleHandoffLoop(): void {
    if (animRaf || disposed || jumpPhase !== "handoff") return;
    const step = (now: number): void => {
      animRaf = 0;
      if (disposed) return;
      dirty = true;
      repaint(now);
      if (jumpPhase === "handoff") animRaf = requestAnimationFrame(step);
    };
    animRaf = requestAnimationFrame(step);
  }

  function repaint(now = performance.now()): void {
    const theme = readTheme() === "light" ? "light" : "dark";
    if (!dirty && jumpPhase !== "handoff" && theme === lastTheme) return;
    dirty = false;
    lastTheme = theme;
    const t0 = performance.now();
    const alpha = currentAlpha(now);
    const visible = alpha > 0.01 && !!lastCamera;
    overlayCanvas.hidden = !visible;
    chrome.setLegendVisible(!!ui.showTraffic || jumpPhase !== "full");
    if (!visible || !lastCamera) {
      chrome.hideHotspots();
      return;
    }
    const camera = lastCamera;
    const width = Math.max(1, Math.round(camera.w * lastRatio));
    const height = Math.max(1, Math.round(camera.h * lastRatio));
    if (overlayCanvas.width !== width || overlayCanvas.height !== height) {
      overlayCanvas.width = width;
      overlayCanvas.height = height;
    }
    const ctx = overlayCanvas.getContext("2d");
    if (!ctx) return;

    ctx.save();
    ctx.setTransform(lastRatio, 0, 0, lastRatio, 0, 0);
    ctx.clearRect(0, 0, camera.w, camera.h);

    const load = latestLoad;
    if (!load) { ctx.restore(); chrome.hideHotspots(); return; }

    const palette = trafficHeatmapTones[theme];
    const filter: TrafficFilter = ui.trafficFilter ?? "all";
    const peopleAlpha = alpha * (filter === "vehicles" ? 0.1 : 1);
    const vehAlpha = alpha * (filter === "people" ? 0.1 : 1);
    const zoomScale = Math.max(0.65, Math.min(1.8, Math.sqrt(Math.max(0.4, camera.scale / 2.2))));
    const offset = RIBBON_OFFSET_PX * zoomScale;
    const dashOffset = -((lastRenderTick * 4) % 44);

    ctx.lineCap = "round";
    ctx.lineJoin = "round";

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

    ctx.restore();
    chrome.paintHotspots(load.hotspots, camera, alpha);
    pane.dataset["trafficDrawMs"] = (performance.now() - t0).toFixed(2);
  }

  chrome.syncFilter(ui.trafficFilter ?? "all");

  return {
    get active() {
      return !!ui.showTraffic || jumpPhase !== "full";
    },
    observe(frame, walkers, vehicles) {
      const isCoarse = Boolean(frame?.seeking || frame?.fidelity === "coarse");
      if (isCoarse) {
        jumpPhase = "coarse";
        pane.dataset["trafficJump"] = "coarse";
        chrome.setCoarseState(frame, "coarse");
        dirty = true;
      } else if (jumpPhase === "coarse") {
        jumpPhase = "handoff";
        handoffStart = performance.now();
        pane.dataset["trafficJump"] = "handoff";
        chrome.setCoarseState(frame, "handoff");
        dirty = true;
        scheduleHandoffLoop();
      }

      if (!ui.showTraffic && jumpPhase === "full") {
        pane.dataset["trafficCorridors"] = "0";
        return;
      }

      lastRenderTick = frame?.renderTick ?? frame?.tick ?? lastRenderTick;
      const idx = ensureIndex();
      latestLoad = aggregateTrafficLoads(
        idx,
        { flows: frame?.flows, crowd: frame?.crowd, walkers, vehicles },
        smooth ?? undefined,
      );
      dirty = true;
      pane.dataset["trafficCorridors"] = String(latestLoad.corridors.length);
      chrome.setTotals(latestLoad);
    },
    draw(camera, pixelRatio) {
      const sig = `${camera.w},${camera.h},${camera.scale.toFixed(4)},${camera.ox.toFixed(2)},${camera.oy.toFixed(2)},${camera.right[0].toFixed(4)},${camera.right[2].toFixed(4)},${camera.down[1].toFixed(4)},${pixelRatio}`;
      if (sig !== lastCameraSig) {
        lastCameraSig = sig;
        dirty = true;
      }
      lastCamera = camera;
      lastRatio = pixelRatio;
      repaint();
    },
    syncUi() {
      chrome.syncFilter(ui.trafficFilter ?? "all");
      dirty = true;
      if (jumpPhase === "handoff") scheduleHandoffLoop();
      repaint();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(animRaf);
      abort.abort();
      delete pane.dataset["trafficJump"];
      delete pane.dataset["trafficCorridors"];
      delete pane.dataset["trafficDrawMs"];
      overlayCanvas.remove();
      chrome.dispose();
    },
  };
}
