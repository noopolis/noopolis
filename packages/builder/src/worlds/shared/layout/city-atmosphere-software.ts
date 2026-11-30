// @ts-nocheck
import { atmosphereOrder, solidAlpha } from "./city-atmosphere-order.ts";

const clamp = (x, limit) => Math.max(0, Math.min(limit, x));
const topLeft = (ax, ay, bx, by) => by < ay || (by === ay && bx > ax);

export function atmosphereSoftware() {
  const order = atmosphereOrder(), projected = new Map();
  let active;
  function prepare(source, cam, ratio, w, h, sameCamera) {
    active = order.prepare(source, cam);
    let left = w, top = h, right = 0, bottom = 0, changed = false;
    for (const slot of active.slots) {
      let p = projected.get(slot);
      if (!p) projected.set(slot, p = { points: new Float32Array(0) });
      if (!sameCamera || p.version !== slot.version) {
        changed = true; p.version = slot.version; p.rect = null;
        if (!slot.solid && !slot.transparent) continue;
        const d = slot.data;
        if (p.points.length < slot.count * 3) p.points = new Float32Array(slot.count * 3);
        let l = w, t = h, r = 0, b = 0;
        for (let i = 0; i < slot.count; i++) {
          const k = i * 7, x = d[k], y = d[k+1], z = d[k+2];
          const along = axis => x * axis[0] + y * axis[1] + z * axis[2];
          const sx = (cam.ox + along(cam.right) * cam.scale) * ratio;
          const sy = (cam.oy + along(cam.down) * cam.scale) * ratio;
          p.points[3*i] = sx; p.points[3*i+1] = sy; p.points[3*i+2] = along(cam.front);
          l = Math.min(l, sx); r = Math.max(r, sx); t = Math.min(t, sy); b = Math.max(b, sy);
        }
        l = clamp(Math.floor(l) - 1, w); r = clamp(Math.ceil(r) + 1, w);
        t = clamp(Math.floor(t) - 1, h); b = clamp(Math.ceil(b) + 1, h);
        if (r > l && b > t) p.rect = { left: l, top: t, right: r, bottom: b };
      }
      if (!p.rect) continue;
      left = Math.min(left, p.rect.left); right = Math.max(right, p.rect.right);
      top = Math.min(top, p.rect.top); bottom = Math.max(bottom, p.rect.bottom);
    }
    return { changed, rect: right > left && bottom > top ? { left, top, right, bottom } : null };
  }

  function draw(rgba, depth, w, h) {
    let pos, data, opaque, closed;
    function primitive(slot, first) {
      if (slot.step === 2) line(first);
      else triangle(first);
    }
    function bind(slot) {
      const p = projected.get(slot);
      if (!p?.rect) return false;
      pos = p.points; data = slot.data; closed = slot.closed;
      return true;
    }
    function pixel(j, z, a, b, c, u, v, t) {
      if (z < depth[j]) return;
      const alpha = u * data[a+6] + v * data[b+6] + t * data[c+6];
      if (opaque ? alpha < solidAlpha : alpha <= 0 || alpha >= solidAlpha) return;
      const k = 4 * j, covered = opaque ? 1 : alpha;
      const behind = (1-covered) * rgba[k+3] / 255, out = covered + behind;
      for (let i = 0; i < 3; i++) {
        const channel = (u*data[a+3+i] + v*data[b+3+i] + t*data[c+3+i]) * 255;
        rgba[k+i] = (channel * covered + rgba[k+i] * behind) / out;
      }
      rgba[k+3] = out * 255;
      if (opaque) depth[j] = z;
    }
    function triangle(i) {
      const a = i*3, b = a+3, c = b+3;
      const ax = pos[a], ay = pos[a+1], bx = pos[b], by = pos[b+1], cx = pos[c], cy = pos[c+1];
      const det = (by-cy)*(ax-cx)+(cx-bx)*(ay-cy);
      if (Math.abs(det) < 1e-6 || (closed && det >= 0)) return;
      const l = clamp(Math.ceil(Math.min(ax,bx,cx)-.5), w), r = clamp(Math.floor(Math.max(ax,bx,cx)-.5)+1, w);
      const top = clamp(Math.ceil(Math.min(ay,by,cy)-.5), h), bottom = clamp(Math.floor(Math.max(ay,by,cy)-.5)+1, h);
      const include = (x,y,xx,yy) => det > 0 ? topLeft(x,y,xx,yy) : topLeft(xx,yy,x,y);
      const edgeA = include(bx,by,cx,cy), edgeB = include(cx,cy,ax,ay), edgeC = include(ax,ay,bx,by);
      const ia = 7*i, ib = ia+7, ic = ia+14;
      for (let y = top; y < bottom; y++) for (let x = l; x < r; x++) {
        const u = ((by-cy)*(x+.5-cx)+(cx-bx)*(y+.5-cy)) / det;
        const v = ((cy-ay)*(x+.5-cx)+(ax-cx)*(y+.5-cy)) / det;
        const t = 1-u-v;
        if (u < 0 || v < 0 || t < 0 || (u === 0 && !edgeA) || (v === 0 && !edgeB) || (t === 0 && !edgeC)) continue;
        pixel(y*w+x, u*pos[a+2]+v*pos[b+2]+t*pos[c+2], ia,ib,ic,u,v,t);
      }
    }
    function line(i) {
      const a = i*3, b = a+3, x = pos[a], y = pos[a+1], dx = pos[b]-x, dy = pos[b+1]-y;
      let lo = 0, hi = 1;
      // Clip before stepping so orbiting past the end of a streak is bounded by the viewport.
      for (const [start, delta, limit] of [[x,dx,w], [y,dy,h]]) {
        if (!delta) { if (start < 0 || start >= limit) return; continue; }
        const a = -start/delta, b = (limit-start)/delta;
        lo = Math.max(lo, Math.min(a,b)); hi = Math.min(hi, Math.max(a,b));
      }
      if (hi < lo) return;
      const steps = Math.max(1, Math.ceil((hi-lo)*Math.max(Math.abs(dx),Math.abs(dy))));
      let previous = -1;
      for (let n = 0; n <= steps; n++) {
        const t = lo+(hi-lo)*n/steps, xx = Math.floor(x+dx*t), yy = Math.floor(y+dy*t);
        if (xx < 0 || xx >= w || yy < 0 || yy >= h) continue;
        const j = yy*w+xx;
        if (j !== previous) pixel(j, pos[a+2]+(pos[b+2]-pos[a+2])*t, i*7,i*7+7,i*7,1-t,t,0);
        previous = j;
      }
    }
    opaque = true;
    for (const slot of active.slots) if (slot.solid && bind(slot))
      for (let i = 0; i < slot.count; i += slot.step) primitive(slot,i);
    opaque = false;
    for (const slot of active.slots) if (!slot.air && slot.transparent && bind(slot))
      for (let i = 0; i < slot.count; i += slot.step) primitive(slot,i);
    for (const { slot, base, index, count } of active.batches) if (bind(slot))
      for (let i = index; i < index+count; i += slot.step) primitive(slot, base+slot.indices[i]);
  }
  return { prepare, draw, dispose() { order.clear(); projected.clear(); active = null; } };
}
