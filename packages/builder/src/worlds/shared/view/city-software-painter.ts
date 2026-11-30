// @ts-nocheck
import { trafficPoint, trafficVisible } from "../layout/traffic-render.ts";
import { neutralLight, lamplight } from "../layout/city-lighting.ts";
import { atmosphereSoftware } from "../layout/city-atmosphere-software.ts";
import { districtBackdrop } from "../layout/city-district-backdrop.ts";
import { drawTrafficOpacity, robotBodyFrame, robotDetailBudget } from "../three/robot-body-render.ts";

export function citySoftwarePainter(canvas, mesh) {
  const ctx = canvas.getContext("2d"), weather = atmosphereSoftware(), districtBase = districtBackdrop();
  let previousTraffic = false;
  let image, depth, basePixels, baseDepth, previous, previousOverlay, previousRatio, painted;
  let emission, baseEmission, lit, previousLight, tables, previousTitles, previousFigures, previousBodies, previousTick, surfaces;
  function restore(rect) {
    for (let y = rect.top; y < rect.bottom; y++) {
      const start = y * canvas.width + rect.left, end = y * canvas.width + rect.right;
      image.data.set(basePixels.subarray(4 * start, 4 * end), 4 * start);
      depth.set(baseDepth.subarray(start, end), start);
      emission.set(baseEmission.subarray(start, end), start);
    }
  }
  function draw(cam, ratio, overlay, traffic, lighting = neutralLight, atmosphere, districts, selectedId, motion) {
    const w = canvas.width, h = canvas.height;
    if (!w || !h) return false;
    if (!image || image.width !== w || image.height !== h) {
      image = ctx.createImageData(w, h);
      depth = new Float32Array(w * h);
      basePixels = new Uint8ClampedArray(w * h * 4);
      baseDepth = new Float32Array(w * h);
      emission = new Uint8Array(w * h);
      baseEmission = new Uint8Array(w * h);
      surfaces = [{base:basePixels,live:image.data,channels:4},{base:baseDepth,live:depth,channels:1},
        {base:baseEmission,live:emission,channels:1}];
      lit = null;
      previous = null;
    }
    const bodies = robotBodyFrame(cam, mesh, overlay, traffic, robotDetailBudget.software, selectedId, motion);
    const baseHidden = !overlay?.replaceAll && mesh.figures?.size ? bodies.base?.hidden ?? overlay?.hidden : null;
    const baseTick = bodies.base && !motion?.reducedMotion ? motion?.tick : undefined;
    function paintFace(face, alpha = 1, backdrop, item, behindEmission) {
      const pts = face.points.map((point) => {
        const p = item?.project ? item.project(point) : cam.project(item ? trafficPoint(point, item) : point);
        return { x: p.x * ratio, y: p.y * ratio, z: p.depth };
      });
      const a = pts[0],
        rgb = item && face.tint ? item.ink.map(v => Math.round(v * face.tint * 255)) : face.paint.rgb.map(v => Math.round(v * 255));
      for (let i = 1; i + 1 < pts.length; i++) {
        const b = pts[i],
          c = pts[i + 1],
          det = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
        if (Math.abs(det) < 0.00001) continue;
        const l = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x))),
          r = Math.min(w - 1, Math.ceil(Math.max(a.x, b.x, c.x)));
        const top = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y))),
          bottom = Math.min(h - 1, Math.ceil(Math.max(a.y, b.y, c.y)));
        for (let y = top; y <= bottom; y++)
          for (let x = l; x <= r; x++) {
            const u = ((b.y - c.y) * (x + 0.5 - c.x) + (c.x - b.x) * (y + 0.5 - c.y)) / det;
            const v = ((c.y - a.y) * (x + 0.5 - c.x) + (a.x - c.x) * (y + 0.5 - c.y)) / det;
            if (u < 0 || v < 0 || u + v > 1) continue;
            const z = u * a.z + v * b.z + (1 - u - v) * c.z,
              j = y * w + x;
            if (z < depth[j]) continue;
            depth[j] = z;
            const light = face.paint.emissive ? 255 : 0;
            const k = j * 4;
            if (backdrop) {
              const behind = ((1 - alpha) * backdrop[k + 3]) / 255,
                out = alpha + behind;
              for (let n = 0; n < 3; n++) image.data[k + n] = (rgb[n] * alpha + backdrop[k + n] * behind) / out;
              image.data[k + 3] = 255 * out;
              emission[j] = Math.round((light * alpha + behindEmission[j] * behind) / out);
            } else {
              emission[j] = light;
              image.data[k] = rgb[0];
              image.data[k + 1] = rgb[1];
              image.data[k + 2] = rgb[2];
              image.data[k + 3] = 255;
            }
          }
      }
    }
    function paintBody(item, alpha = 1, backdrop, behindEmission) {
      for (const face of item.mesh.faces) paintFace(face, alpha, backdrop, item, behindEmission);
    }
    const titles = districts?.titles, boundary = districts?.highlight || null;
    const sameStreet = (titles === previousTitles || !titles?.length && !previousTitles?.length) &&
      previousRatio === ratio && previous && previous.scale === cam.scale &&
      previous.ox === cam.ox && previous.oy === cam.oy &&
      cam.right.every((v, i) => v === previous.right[i]) && cam.down.every((v, i) => v === previous.down[i]) &&
      previousOverlay?.id === overlay?.id && previousOverlay?.replaceAll === overlay?.replaceAll &&
      (previousOverlay?.staticBackdrop || null) === (overlay?.staticBackdrop || null) &&
      sameFigures(previousFigures, baseHidden) && sameFigures(previousBodies, bodies.base?.ids);
    const preview = overlay?.streetScenery ? overlay.preview : null;
    const priorPreview = previousOverlay?.streetScenery ? previousOverlay.preview : null;
    const full = !sameStreet || (overlay && !overlay.streetScenery) || (previousOverlay && !previousOverlay.streetScenery);
    const sky = weather.prepare(atmosphere, cam, ratio, w, h, sameStreet);
    if (!full && !traffic?.length && !previousTraffic && !sky.changed && lighting === previousLight &&
      preview === priorPreview && boundary === districtBase.current && previousTick === baseTick) return bodies.idleVisible;
    if (!sameStreet) {
      image.data.fill(0);
      depth.fill(-Infinity);
      emission.fill(0);
      if (!overlay?.replaceAll) {
        for (const face of mesh.faces) if ((!overlay || overlay.streetScenery || face.owner !== overlay.id) &&
          (!face.figure || !baseHidden?.has(face.figure))) paintFace(face);
      }
      for (const face of overlay?.staticBackdrop?.faces || []) paintFace(face);
      for (const label of titles || []) for (const face of label.mesh.faces) paintFace(face,1,null,label);
      basePixels.set(image.data);
      baseDepth.set(depth);
      baseEmission.set(emission);
      districtBase.reset();
    } else if (full) {
      image.data.set(basePixels);
      depth.set(baseDepth);
      emission.set(baseEmission);
    } else if (painted) restore(painted);
    let dirty = painted;
    if (boundary !== districtBase.current) {
      const changes=districtBase.update(boundary,cam,ratio,w,h,surfaces,() => {
        for (const f of boundary.wash.faces) paintFace(f,boundary.alpha,basePixels,undefined,baseEmission);
        for (const f of boundary.line.faces) paintFace(f);
        if (boundary.title) for (const f of boundary.title.accent.faces) paintFace(f,1,null,boundary.title);
      });
      for (const rect of changes) dirty=join(dirty,rect);
    }
    painted = null;
    function drawBodies(items, alpha) {
      const backdrop = alpha < 1 ? image.data.slice() : null;
      const behindEmission = backdrop && emission.slice();
      for (const item of items) {
        if (!trafficVisible(item, cam)) continue;
        const at = cam.project(item.at), r = cam.scale * item.mesh.radius * item.scale;
        const rect = { left: Math.max(0, Math.floor((at.x - r) * ratio) - 1),
          top: Math.max(0, Math.floor((at.y - r) * ratio) - 1),
          right: Math.min(w, Math.ceil((at.x + r) * ratio) + 1),
          bottom: Math.min(h, Math.ceil((at.y + r) * ratio) + 1) };
        painted = join(painted, rect);
        paintBody(item, alpha, backdrop, behindEmission);
      }
    }
    if (bodies.base) drawBodies(bodies.base.parts, 1);
    drawTrafficOpacity(bodies.traffic, drawBodies);
    if (preview) {
      const p = cam.project(preview.center), e = preview.extent;
      const reach = axis => (Math.abs(axis[0])*e[0] + Math.abs(axis[1])*e[1] + Math.abs(axis[2])*e[2]) * cam.scale;
      const rx = reach(cam.right), ry = reach(cam.down);
      const rect = { left: Math.max(0, Math.floor((p.x-rx)*ratio)-1), top: Math.max(0, Math.floor((p.y-ry)*ratio)-1),
        right: Math.min(w, Math.ceil((p.x+rx)*ratio)+1), bottom: Math.min(h, Math.ceil((p.y+ry)*ratio)+1) };
      if (rect.left < rect.right && rect.top < rect.bottom) {
        painted = join(painted, rect);
        for (const face of preview.mesh.faces) paintFace(face, preview.alpha, basePixels, undefined, baseEmission);
      }
    }
    for (const layer of overlay?.streetScenery ? [] : overlay?.layers || []) {
      if (layer.alpha <= 0) continue;
      const backdrop = layer.alpha < 1 ? image.data.slice() : null;
      const behindEmission = backdrop && emission.slice();
      const detail = bodies.layers.get(layer);
      const hidden = detail?.hidden ?? layer.hidden ?? overlay.hidden;
      for (let i = layer.faceStart ?? 0; i < (layer.faceEnd ?? layer.mesh.faces.length); i++) {
        const face = layer.mesh.faces[i];
        if (!face.figure || !hidden?.has(face.figure)) paintFace(face, layer.alpha, backdrop, undefined, behindEmission);
      }
      for (const item of detail?.parts || []) paintBody(item, layer.alpha, backdrop, behindEmission);
    }
    painted = join(painted, sky.rect);
    const rect = full || lighting !== previousLight ? { left: 0, top: 0, right: w, bottom: h } : join(dirty, painted);
    if (rect) {
      let output = image;
      if (lighting.glow || lighting.gain.some(channel => channel !== 1)) {
        lit ??= ctx.createImageData(w, h);
        if (lighting !== previousLight) tables = toneTables(lighting);
        const src = image.data, dest = lit.data;
        for (let y = rect.top; y < rect.bottom; y++) {
          const end = y * w + rect.right;
          for (let p = y * w + rect.left; p < end; p++) {
            const k = p * 4, coverage = emission[p], table = tables[coverage === 255 ? 1 : 0];
            dest[k] = table[0][src[k]]; dest[k + 1] = table[1][src[k + 1]];
            dest[k + 2] = table[2][src[k + 2]]; dest[k + 3] = src[k + 3];
            if (coverage > 0 && coverage < 255) for (let i = 0; i < 3; i++)
              dest[k + i] += (tables[1][i][src[k + i]] - dest[k + i]) * coverage / 255;
          }
        }
        output = lit;
      }
      if (sky.rect) weather.draw(output.data, depth, w, h);
      ctx.putImageData(output, 0, 0, rect.left, rect.top, rect.right - rect.left, rect.bottom - rect.top);
    }
    previousTraffic = Boolean(traffic?.length);
    previousLight = lighting;
    previous = cam;
    previousOverlay = overlay;
    previousFigures = baseHidden;
    previousBodies = bodies.base?.ids;
    previousTick = baseTick;
    previousTitles = titles;
    previousRatio = ratio;
    return bodies.idleVisible;
  }
  return {
    draw,
    replace(next) {
      mesh = next;
      previous = null;
    },
    dispose() { weather.dispose(); districtBase.reset(); surfaces = previousTitles = previousFigures = previousBodies = null;
      image = depth = basePixels = baseDepth = emission = baseEmission = lit = previous = previousOverlay = null; },
  };
}

function sameFigures(a, b) {
  if (a === b) return true;
  if ((a?.size || 0) !== (b?.size || 0)) return false;
  for (const id of a || []) if (!b?.has(id)) return false;
  return true;
}

function toneTables({ gain, glow }) {
  return [0, glow].map(strength => gain.map((channel, i) => Uint8ClampedArray.from({ length: 256 },
    (_, value) => value * channel * (1 - strength) + 255 * lamplight[i] * strength)));
}

function join(a, b) {
  if (!a || !b) return a || b;
  return { left: Math.min(a.left, b.left), top: Math.min(a.top, b.top),
    right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) };
}
