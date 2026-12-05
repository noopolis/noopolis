import { at } from "./array-at.ts";
import { airBatches } from "./city-atmosphere-batches.ts";
import type { AirCenter, AtmosphereBatch, AtmosphereFrame, AtmosphereSlot, AtmosphereSource, SlotName } from "./city-atmosphere-types.ts";
import type { WeatherStream } from "./city-weather-geometry.ts";
import type { AxisView } from "./scene-camera.ts";
import { solidAlpha } from "./scene-light.ts";

// A stream contains world XYZ, straight RGB and alpha. Split index batches at a
// multiple of both primitive sizes so even WebGL 1 can address a large stream.
const indexPage = 65532;
export { solidAlpha };

export interface AtmosphereOrder {
  prepare(source: AtmosphereSource | null | undefined, cam: AxisView): AtmosphereFrame;
  clear(): void;
}

const names: readonly SlotName[] = ["ground", "lamps", "clouds", "rain"];

export function atmosphereOrder(): AtmosphereOrder {
  const slots: AtmosphereSlot[] = names.map((name, i) => ({
    name, air: i >= 2, step: name === "rain" ? 2 : 3, version: 0, count: 0,
    extent: 0, transparent: false, solid: false, indices: new Uint16Array(0), centers: [], centerCount: 0, used: 0,
  }));
  let previous: AxisView | null | undefined, batches: AtmosphereBatch[] = [];
  const frame: AtmosphereFrame = { slots, batches, sky: null };
  const ordered: AirCenter[] = [];
  let bin = airBatches();

  function update(slot: AtmosphereSlot, source?: WeatherStream): boolean {
    const count = source?.count || 0, closed = !!source?.closed;
    if (slot.source === source && slot.data === source?.data && slot.revision === source?.revision && slot.count === count && !!slot.closed === closed) return false;
    Object.assign(slot, { source, data: source?.data, revision: source?.revision, count, closed, extent: 0, solid: false, transparent: false });
    slot.version++;
    let centerCount = 0;
    const d = slot.data;
    for (let start = 0; d && start < count; start += slot.step) {
      let x = 0, y = 0, z = 0, lo = 1, hi = 0;
      for (let k = start * 7, end = (start + slot.step) * 7; k < end; k += 7) {
        x += at(d, k); y += at(d, k+1); z += at(d, k+2);
        slot.extent = Math.max(slot.extent, Math.abs(at(d, k)) + Math.abs(at(d, k+1)) + Math.abs(at(d, k+2)));
        lo = Math.min(lo, at(d, k+6)); hi = Math.max(hi, at(d, k+6));
      }
      slot.solid ||= hi >= solidAlpha;
      if (lo >= solidAlpha || hi <= 0) continue;
      slot.transparent = true;
      if (slot.air) {
        const center = (slot.centers[centerCount++] ??= { slot, start, x: 0, y: 0, z: 0, depth: 0, nx: NaN, ny: NaN, nz: NaN });
        center.start = start; center.x = x/slot.step; center.y = y/slot.step; center.z = z/slot.step;
        if (closed && slot.step === 3) {
          const k = start*7;
          const ax = at(d, k+7)-at(d, k), ay = at(d, k+8)-at(d, k+1), az = at(d, k+9)-at(d, k+2);
          const bx = at(d, k+14)-at(d, k), by = at(d, k+15)-at(d, k+1), bz = at(d, k+16)-at(d, k+2);
          center.nx = ay*bz-az*by; center.ny = az*bx-ax*bz; center.nz = ax*by-ay*bx;
        }
      }
    }
    slot.centerCount = centerCount;
    return true;
  }

  function prepare(source: AtmosphereSource | null | undefined, cam: AxisView): AtmosphereFrame {
    const axis = cam.front;
    const changedView = !previous || previous.ox !== cam.ox || previous.oy !== cam.oy || previous.scale !== cam.scale
      || previous.w !== cam.w || previous.h !== cam.h
      || (["right", "down", "front"] as const).some(k => cam[k].some((n, i) => previous?.[k][i] !== n));
    if (changedView) previous = { ...cam, right: [...cam.right], down: [...cam.down], front: [...axis] };
    let sort = changedView;
    for (const slot of slots) if (update(slot, source?.[slot.name]) && slot.air) sort = true;
    if (sort) {
      ordered.length = 0; batches = [];
      for (const slot of slots) {
        if (!slot.air) continue;
        slot.used = 0;
        if (slot.indices.length < slot.count) slot.indices = new Uint16Array(slot.count);
        for (let i = 0; i < slot.centerCount; i++) {
          const primitive = slot.centers[i];
          if (!primitive) continue;
          if (slot.closed && primitive.nx*axis[0] + primitive.ny*axis[1] + primitive.nz*axis[2] <= 0) continue;
          primitive.depth = primitive.x * axis[0] + primitive.y * axis[1] + primitive.z * axis[2];
          ordered.push(primitive);
        }
      }
      ordered.sort((a, b) => a.depth - b.depth);
      let batch: AtmosphereBatch | undefined;
      for (const group of bin(ordered, cam)) for (const { slot, start } of group || []) {
        const base = Math.floor(start / indexPage) * indexPage;
        if (batch?.slot !== slot || batch.base !== base) {
          batch = { slot, base, index: slot.used, count: 0 };
          batches.push(batch);
        }
        for (let i = 0; i < slot.step; i++) slot.indices[slot.used++] = start - base + i;
        batch.count += slot.step;
      }
    }
    frame.batches = batches;
    frame.sky = source?.sky ?? null;
    return frame;
  }

  return { prepare, clear() {
    for (const slot of slots) { update(slot); slot.centers.length = 0; slot.indices = new Uint16Array(0); }
    ordered.length = batches.length = 0; bin = airBatches(); previous = null; frame.sky = null;
  } };
}
