// Keep the bounds and opaque wall quads before a tile's arrays leave for the
// GPU. Work from actual triangles: party walls, pitched roofs, openings and
// landmarks often make the footprint a poor proxy for what writes depth.
import type { MapTile } from "./map-tile.ts";
import { Occlusion, type Bounds3 } from "./occlusion.ts";
import type { SceneFrame, Span, TileDraw } from "./scene-frame.ts";

interface Part extends Bounds3 { from: number; to: number }
interface Batch { whole: Bounds3; parts: Part[]; retry: number }
interface TileBounds {
  flat: Batch | null;
  wall: Batch | null;
  ground: Bounds3 | null;
  quads: Float32Array;
  useful: Uint8Array;
  seen: number;
}

function bounds(data: Float32Array, step: number, from: number, to: number): Bounds3 {
  let a = Infinity, b = Infinity, c = Infinity, d = -Infinity, e = -Infinity, f = -Infinity;
  for (let i = from * step; i < to * step; i += step) {
    const x = data[i]!, y = data[i + 1]!, z = data[i + 2]!;
    a = Math.min(a,x); b = Math.min(b,y); c = Math.min(c,z);
    d = Math.max(d,x); e = Math.max(e,y); f = Math.max(f,z);
  }
  return { x: (a+d)/2, y: (b+e)/2, z: (c+f)/2, dx: (d-a)/2, dy: (e-b)/2, dz: (f-c)/2 };
}

function batch(data: Float32Array | null, stride: number, tile: MapTile): Batch | null {
  if (!data?.length) return null;
  const count = data.length / stride, parts: Part[] = [];
  let from = 0;
  function split(to: number): void {
    while (from < to) {
      const end = Math.min(from + 1536, to);
      parts.push({ from, to: end, ...bounds(data!, stride, from, end) });
      from = end;
    }
  }
  // Prefer existing building boundaries, also split large detailed models.
  if (tile.spans) for (const span of tile.spans.values()) {
    const end = span[stride === 6 ? 1 : 3];
    if (end - from >= 384) split(end);
  }
  split(count);
  return { whole: parts.length === 1 ? parts[0]! : bounds(data, stride, 0, count), parts, retry: 0 };
}

function opaqueWalls(data: Float32Array | null): Float32Array {
  const walls: number[] = [];
  if (data) for (let i = 0; i + 60 <= data.length; i += 30) {
    // Two triangles ABC, ACD. Vertical ends AD and BC must both
    // point up. Red windows can discard fragments after dark (bit 6).
    const x = data[i]!, z = data[i+2]!, u = data[i+10]!, v = data[i+12]!;
    const bottom = data[i+1]!, top = data[i+51]!, low = data[i+11]!, high = data[i+21]!;
    if (top <= bottom || high <= low || (x-u)**2 + (z-v)**2 < 2 || Math.max(top-bottom, high-low) < 1) continue;
    if (x !== data[i+50] || z !== data[i+52] || u !== data[i+20] || v !== data[i+22]
      || x !== data[i+30] || bottom !== data[i+31] || z !== data[i+32]
      || u !== data[i+40] || high !== data[i+41] || v !== data[i+42]) continue;
    if ((data[i+29]! | data[i+59]!) & 64) continue;
    walls.push(x,z,bottom,top,u,v,low,high);
    i += 30;
  }
  return Float32Array.from(walls);
}

export class TileOcclusion {
  private readonly held = new WeakMap<MapTile, TileBounds>();
  private readonly buffer = new Occlusion();
  active: Occlusion | null = null;
  private enabled = false;
  private frame = 0;

  capture(tile: MapTile, data: NonNullable<ReturnType<MapTile["take"]>>): void {
    const quads = opaqueWalls(data.facades);
    this.held.set(tile, {
      flat: batch(data.flats, 6, tile), wall: batch(data.facades, 10, tile),
      ground: data.ground && bounds(data.ground, tile.groundFloats, 0, tile.ground),
      quads, useful: new Uint8Array(quads.length / 8), seen: -1,
    });
  }

  begin(frame: SceneFrame, disabled: boolean): void {
    this.active = null;
    this.enabled = !disabled;
    const { view, backdrop } = frame;
    if (!backdrop || disabled || (!view.perspective && (view.scale < 3 || view.front[1] > .45))) return;
    const buffer = this.active = this.buffer;
    buffer.begin(view, frame.reach);
    const open = backdrop.openWindows;
    const x = open?.origin[0] ?? 0, z = open?.origin[1] ?? 0, width = open ? open.cell * open.size : 0;
    const frameId = ++this.frame;
    let remaining = 2400;
    for (const { tile, fade, facades, sections } of backdrop.tiles) {
      if ((fade ?? 1) < 1 || facades.length || sections?.length) continue;
      const held = this.held.get(tile);
      if (!held?.wall || !held.quads.length || buffer.hidden(held.wall.whole)) continue;
      // Bound the work on a dense skyline. Farther walls are optional:
      // leaving out an occluder can only increase the visible set.
      const q = held.quads, eye = view.perspective?.eye;
      // Temporal coherence is only a hint about which walls to *try*.
      // Reproject every contributor and probe one eighth of the rest.
      // A missed candidate can cost extra draws but cannot hide a pixel.
      const fresh = held.seen !== frameId - 1;
      held.seen = frameId;
      for (let i = 0; i < q.length; i += 8) {
        if (eye && ((q[i]! - eye[0]!) ** 2 + (q[i+1]! - eye[2]!) ** 2 > 80 ** 2)) continue;
        if (remaining-- === 0) return;
        const id = i >> 3;
        if (!fresh && !held.useful[id] && (id & 7) !== (frameId & 7)) continue;
        // The facade shader discards open panes. A segment can cross
        // the window grid even when both ends are outside it.
        if (open && Math.min(q[i]!,q[i+4]!) <= x+width+.01 && Math.max(q[i]!,q[i+4]!) >= x-.01
          && Math.min(q[i+1]!,q[i+5]!) <= z+width+.01 && Math.max(q[i+1]!,q[i+5]!) >= z-.01) continue;
        buffer.wall(q, i);
        held.useful[id] = +buffer.contributed;
      }
    }
  }

  casterBounds(tile: MapTile, kind: "flat" | "wall"): Bounds3 | undefined {
    return this.enabled ? this.held.get(tile)?.[kind]?.whole : undefined;
  }

  groundHidden(tile: MapTile, lift: number): boolean {
    const b = this.active && this.held.get(tile)?.ground;
    return !!b && this.buffer.box(b.x,b.y,b.z,b.dx,b.dy + Math.abs(lift),b.dz);
  }

  // Additional holes for the colour pass only. Trim ends freely, but keep
  // small interior gaps to avoid trading a few triangles for a draw call.
  holes(draw: TileDraw, kind: "flat" | "wall", original: readonly Span[]): readonly Span[] {
    const b = this.active && this.held.get(draw.tile)?.[kind];
    if (!b) return original;
    const count = kind === "flat" ? draw.tile.flats : draw.tile.facades;
    if (this.buffer.hidden(b.whole)) return [[0,count]];
    // A tile with no profitable holes stays whole for a few frames.
    // Always retest a previously hidden range before dropping it.
    if (b.parts.length < 2 || b.retry > this.frame) return original;
    let from = 0, result: Span[] | undefined;
    for (const part of b.parts) {
      if (this.buffer.hidden(part)) continue;
      if (part.from > from && (!from || part.from - from >= 3072)) (result ??= []).push([from,part.from]);
      from = part.to;
    }
    if (from < count) (result ??= []).push([from,count]);
    if (!result) {
      b.retry = this.frame + 4 + ((draw.tile.column + draw.tile.row) & 3);
      return original;
    }
    return original.length ? result.concat(original).sort((a,b) => a[0]-b[0]) : result;
  }
}
