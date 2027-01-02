// The map can move its distant traffic between two complete placements. Match by
// identity, never by buffer order: people join and leave the picture independently.
import { DOT_INSTANCE_FLOATS } from "../../../shared/layout/index.ts";
import { sameWalk, walkBetween } from "./street-lane-motion.ts";
import type { DrawnTraffic } from "./street-walkers.ts";

export function trafficSample(frame: DrawnTraffic): DrawnTraffic {
  const { dots } = frame;
  // The walker pass writes into the same scratch array as it works on the next picture.
  return dots ? { ...frame, dots: { ...dots, data: dots.data.slice(0, dots.count * DOT_INSTANCE_FLOATS),
    ids: dots.ids?.slice(0, dots.count) } } : frame;
}

// Do not animate an arrival from the opposite end of the map, or redraw subpixel noise.
function visible(x: number, y: number, z: number, scale: number): boolean {
  const square = (x*x + y*y + z*z) * scale * scale;
  return square > .0025 && square < 24*24;
}

export function trafficBlend(from: DrawnTraffic, to: DrawnTraffic, scale: number): ((progress: number) => DrawnTraffic) | undefined {
  const updates: ((left: number) => void)[] = [];
  const previous = new Map(from.items.map(item => [item.id, item]));
  const items = to.items.map(item => {
    const old = previous.get(item.id);
    if (!old || item.mode === "walk" || item.body || old.underground || old.mode !== item.mode || old.model !== item.model || item.riders?.length || item.underground) return item;
    const x = item.at[0]!, y = item.at[1]!, z = item.at[2]!;
    const dx = old.at[0]! - x, dy = old.at[1]! - y, dz = old.at[2]! - z;
    if (!visible(dx,dy,dz,scale)) return item;
    const at: [number,number,number] = [x,y,z];
    updates.push(left => { at[0] = x + dx*left; at[1] = y + dy*left; at[2] = z + dz*left; });
    return { ...item, at };
  });
  const walks = new Map(to.dots?.walks);
  const result = trafficSample({ ...to, items, dots: to.dots && { ...to.dots, walks } });
  const src = from.dots, dst = to.dots, out = result.dots;
  if (src?.ids && dst?.ids && out) {
    const slots = new Map(src.ids.map((id,i) => [id, i * DOT_INSTANCE_FLOATS]));
    const moved: number[] = [];
    for (let i=0; i<dst.count; i++) {
      const id = dst.ids[i]!, a = slots.get(id), b = i * DOT_INSTANCE_FLOATS;
      if (a === undefined) continue;
      const dx = src.data[a]! - dst.data[b]!, dy = src.data[a+1]! - dst.data[b+1]!, dz = src.data[a+2]! - dst.data[b+2]!;
      if (src.cars?.has(id) && dst.cars?.has(id)) {
        if (visible(dx,dy,dz,scale)) moved.push(b,dx,dy,dz);
        continue;
      }
      const start = src.walks?.get(id), end = dst.walks?.get(id);
      if (!start || !end || !sameWalk(start, end, Math.hypot(dx, dy, dz))) continue;
      if ((dx*dx + dy*dy + dz*dz) * scale * scale <= .0025) continue;
      const at = { ...end };
      walks.set(id, at);
      updates.push(left => {
        walkBetween(at, start, end, left, out.data, b);
        out.data[b + 1] = dst.data[b + 1]! + dy * left;
      });
    }
    if (moved.length) updates.push(left => {
      for (let i=0; i<moved.length; i+=4) {
        const b = moved[i]!;
        out.data[b] = dst.data[b]! + moved[i+1]! * left;
        out.data[b+1] = dst.data[b+1]! + moved[i+2]! * left;
        out.data[b+2] = dst.data[b+2]! + moved[i+3]! * left;
      }
    });
  }
  if (!updates.length) return;
  return progress => {
    for (const change of updates) change(1-progress);
    return result;
  };
}
