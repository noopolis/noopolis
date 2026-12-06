// Canvas painting helpers for the real-city minimap: sliced base-map bake and cheap per-frame overlay.
import type { MinimapPalette } from "../../../../ui/index.ts";
import type { SceneCamera } from "../../../shared/layout/scene-camera.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { cameraViewQuad, type MinimapProjection } from "../layout/street-minimap-geometry.ts";
import type { DrawnStreetScene } from "../three/street-drawing.ts";

export const MINIMAP_W = 188;
export const MINIMAP_H = 140;
export const MINIMAP_SCALE = 2;

const WATER_BATCH = 80;
const WAY_BATCH = 260;

function tracePoly(ctx: CanvasRenderingContext2D, points: readonly (readonly [number, number])[], proj: MinimapProjection): void {
  const first = points[0];
  if (!first || points.length < 2) return;
  const [sx, sy] = proj.point(first[0], first[1]);
  ctx.moveTo(sx, sy);
  for (let i = 1; i < points.length; i++) {
    const pt = points[i];
    if (!pt) continue;
    const [x, y] = proj.point(pt[0], pt[1]);
    ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/** Paints the static city base map (outline, districts, water, streets) in short generator steps. */
export function* bakeMinimapSteps(
  canvas: HTMLCanvasElement,
  map: CityMap,
  city: DrawnStreetScene,
  proj: MinimapProjection,
  tones: MinimapPalette,
): Generator<void, void, void> {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(MINIMAP_SCALE, 0, 0, MINIMAP_SCALE, 0, 0);
  ctx.fillStyle = tones.bg;
  ctx.fillRect(0, 0, MINIMAP_W, MINIMAP_H);

  // City outline fill.
  ctx.fillStyle = tones.land;
  if (map.outline.length >= 3) {
    ctx.beginPath();
    tracePoly(ctx, map.outline, proj);
    ctx.fill();
  } else {
    const [l, r, n, f] = map.bounds;
    const [x0, y0] = proj.point(l, n);
    const [x1, y1] = proj.point(r, f);
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  }
  yield;

  // Districts.
  let districtIndex = 0;
  for (const footprint of city.districtFootprints?.values() ?? []) {
    ctx.beginPath();
    for (const loop of footprint.loops) tracePoly(ctx, loop as [number, number][], proj);
    ctx.fillStyle = tones.districts[districtIndex % tones.districts.length]!;
    ctx.fill("evenodd");
    ctx.strokeStyle = tones.districtStroke;
    ctx.lineWidth = 0.8;
    ctx.stroke();
    districtIndex++;
  }
  yield;

  // Water polygons in batches.
  ctx.fillStyle = tones.water;
  ctx.strokeStyle = tones.waterStroke;
  ctx.lineWidth = 0.5;
  for (let i = 0; i < map.water.length; i += WATER_BATCH) {
    ctx.beginPath();
    const end = Math.min(map.water.length, i + WATER_BATCH);
    for (let j = i; j < end; j++) {
      for (const ring of map.water[j] ?? []) tracePoly(ctx, ring, proj);
    }
    ctx.fill("evenodd");
    ctx.stroke();
    yield;
  }

  // Secondary streets, then main streets on top.
  const drawWays = function* (kind: "street" | "main", stroke: string, width: number): Generator<void, void, void> {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    let count = 0;
    ctx.beginPath();
    for (const way of map.ways) {
      if (way.kind !== kind || way.points.length < 2) continue;
      const first = way.points[0]!;
      const [sx, sy] = proj.point(first[0], first[1]);
      ctx.moveTo(sx, sy);
      for (let k = 1; k < way.points.length; k++) {
        const pt = way.points[k]!;
        const [x, y] = proj.point(pt[0], pt[1]);
        ctx.lineTo(x, y);
      }
      if (++count % WAY_BATCH === 0) {
        ctx.stroke();
        ctx.beginPath();
        yield;
      }
    }
    ctx.stroke();
  };
  yield* drawWays("street", tones.street, 0.55);
  yield;
  yield* drawWays("main", tones.mainStreet, 1.1);
  yield;

  // Crisp city outline stroke.
  if (map.outline.length >= 3) {
    ctx.beginPath();
    tracePoly(ctx, map.outline, proj);
    ctx.strokeStyle = tones.outline;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

/** Redraws only the dynamic camera viewport quad and followed agent marker onto the overlay canvas. */
export function paintMinimapOverlay(
  canvas: HTMLCanvasElement,
  proj: MinimapProjection,
  tones: MinimapPalette,
  camera: SceneCamera,
  followed: readonly number[] | null | undefined,
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(MINIMAP_SCALE, 0, 0, MINIMAP_SCALE, 0, 0);
  ctx.clearRect(0, 0, MINIMAP_W, MINIMAP_H);

  const quad = cameraViewQuad(camera).map(([x, z]) => proj.point(x, z));
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [x, y] of quad) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  ctx.fillStyle = tones.viewFill;
  ctx.strokeStyle = tones.viewStroke;
  ctx.lineWidth = 1.5;
  ctx.lineJoin = "round";
  if (maxX - minX < 10 && maxY - minY < 10) {
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    ctx.fillRect(cx - 5, cy - 5, 10, 10);
    ctx.strokeRect(cx - 5, cy - 5, 10, 10);
  } else {
    ctx.beginPath();
    const first = quad[0];
    if (first) {
      ctx.moveTo(first[0], first[1]);
      for (let i = 1; i < quad.length; i++) ctx.lineTo(quad[i]![0], quad[i]![1]);
      ctx.closePath();
    }
    ctx.fill();
    ctx.stroke();
  }

  if (followed && followed.length >= 3) {
    const [fx, fy] = proj.point(followed[0] ?? 0, followed[2] ?? 0);
    ctx.beginPath();
    ctx.arc(fx, fy, 6.2, 0, Math.PI * 2);
    ctx.fillStyle = tones.agentHalo;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(fx, fy, 3.6, 0, Math.PI * 2);
    ctx.fillStyle = tones.agentRing;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(fx, fy, 2.6, 0, Math.PI * 2);
    ctx.fillStyle = tones.agentDot;
    ctx.fill();
  }
}
