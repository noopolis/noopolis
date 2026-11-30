import { at } from "./array-at.ts";
import type { AirCenter } from "./city-atmosphere-types.ts";
import type { AxisView } from "./scene-camera.ts";

// A tile records the most recent blend pass covering it. Disjoint streaks
// can share a draw; overlapping shapes keep their original back-to-front order.
export function airBatches(): (primitives: readonly AirCenter[], cam: AxisView) => (AirCenter[] | undefined)[] {
  const bins: (AirCenter[] | undefined)[] = [];
  let tiles = new Uint32Array(0);
  return (primitives, cam) => {
    const cols = Math.max(1, Math.min(64, Math.ceil(cam.w / 18)));
    const rows = Math.max(1, Math.min(64, Math.ceil(cam.h / 18)));
    if (tiles.length < cols*rows) tiles = new Uint32Array(cols*rows);
    else tiles.fill(0, 0, cols*rows);
    for (const bin of bins) if (bin) bin.length = 0;
    const tileX = cols / cam.w, tileY = rows / cam.h;
    for (const p of primitives) {
      const { slot, start } = p, d = slot.data;
      if (!d) continue;
      let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
      for (let i = start*7, end = (start+slot.step)*7; i < end; i += 7) {
        const x = at(d, i), y = at(d, i+1), z = at(d, i+2);
        const sx = cam.ox + (x*cam.right[0] + y*cam.right[1] + z*cam.right[2])*cam.scale;
        const sy = cam.oy + (x*cam.down[0] + y*cam.down[1] + z*cam.down[2])*cam.scale;
        l = Math.min(l, sx); r = Math.max(r, sx); t = Math.min(t, sy); b = Math.max(b, sy);
      }
      l = Math.max(0, Math.floor((l-1)*tileX)); r = Math.min(cols-1, Math.floor((r+1)*tileX));
      t = Math.max(0, Math.floor((t-1)*tileY)); b = Math.min(rows-1, Math.floor((b+1)*tileY));
      if (l > r || t > b) continue;
      let pass = 0;
      for (let y = t; y <= b; y++) for (let i = y*cols+l, end = y*cols+r; i <= end; i++) pass = Math.max(pass, at(tiles, i));
      if (pass % 2 !== (slot.step === 2 ? 1 : 0)) pass++;
      (bins[pass] ??= []).push(p);
      for (let y = t; y <= b; y++) tiles.fill(pass, y*cols+l, y*cols+r+1);
    }
    return bins;
  };
}
