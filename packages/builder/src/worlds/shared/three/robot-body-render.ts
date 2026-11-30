// @ts-nocheck
import { detailedRobotParts } from "./robot-body.ts";
import { robotBodyMotion } from "../layout/robot-body-motion.ts";

// CSS pixels. The camera already accounts for zoom and keeps device pixel ratio separate.
const detailHeight = 24;
export const robotDetailBudget = Object.freeze({ instanced: Infinity, plain: 16, software: 4 });

function inSection(mesh, id, layer) {
  if (!layer || (layer.first === undefined && layer.end === undefined)) return true;
  const first = layer.first ?? 0, end = layer.end ?? Infinity;
  return mesh.figures?.get(id)?.some(([a, b]) => a < end && b > first);
}

function priority(a, b) {
  return b.selected - a.selected || b.pixels - a.pixels || a.distance - b.distance ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

function bodyParts({ body, item, idle, id, at, scale }, tick) {
  const heading = body.heading ?? item.heading;
  const turn = body.heading === undefined && item.turn ? item.turn : [Math.cos(heading), Math.sin(heading)];
  const step = body.posture === "standing" ? item.step || 0 : 0;
  const ink = body.ink ?? item.ink;
  const motion = idle && Number.isFinite(tick) ? robotBodyMotion(id, body.posture, tick) : null;
  const gaze = motion?.headYaw ? [Math.cos(heading + motion.headYaw), Math.sin(heading + motion.headYaw)] : turn;
  return detailedRobotParts(body.hardware, body.posture).map((mesh, i) =>
    ({ mesh, id, at, scale, turn: i ? gaze : turn, step, ink, deformation: motion?.deformation }));
}

// Choose across moving agents and all visible floor sections before asking for any body geometry.
// The baked figure remains the distant shape and the pick target. Only its draw spans are replaced.
export function robotBodyFrame(camera, mesh, overlay, traffic, limit, selectedId, motion) {
  const candidates = [], layers = new Map();
  let base, moving, idleVisible = false;
  function consider(body, item, layer) {
    const scale = body.scale ?? item.scale, unit = camera.scale * scale;
    const pixels = unit * 1.2;
    if (pixels < detailHeight) return;
    const at = body.at ?? item.at, p = camera.project(at);
    const sleeping = body.posture === "sleeping";
    const height = (sleeping ? .5 : 1.44) * unit * camera.down[1], centerY = p.y + height / 2;
    const rx = (sleeping ? .92 : .62) * unit, ry = Math.abs(height) / 2 + rx * Math.hypot(camera.down[0], camera.down[2]);
    if (p.x + rx < 0 || p.x - rx > camera.w || centerY + ry < 0 || centerY - ry > camera.h) return;
    const id = body.id ?? item.driver ?? item.id;
    const idle = Boolean(layer || body.idle || sleeping);
    candidates.push({ body, item, layer, id, at, scale, pixels, idle, selected: id === selectedId,
      distance: (p.x - camera.w / 2) ** 2 + (centerY - camera.h / 2) ** 2 });
  }
  for (const item of traffic || []) if (item.body && item.alpha !== 0) consider(item.body, item, null);
  function considerFurnishings(part, layer) {
    if (!part.robotBodies?.length) return;
    const hidden = layer?.hidden ?? overlay?.hidden;
    for (const body of part.robotBodies) {
      if (hidden?.has(body.id) || !inSection(part, body.id, layer)) continue;
      if (!layer && overlay && part.figures.get(body.id)?.every(([a, b]) => a >= overlay.first && b <= overlay.end)) continue;
      consider(body, body, layer || part);
    }
  }
  if (!overlay?.replaceAll) considerFurnishings(mesh);
  for (const layer of overlay?.layers || []) if (layer.alpha > 0) considerFurnishings(layer.mesh, layer);
  if (candidates.length > limit) {
    candidates.sort(priority);
    candidates.length = limit;
  }
  for (const candidate of candidates) {
    const { item, body, layer } = candidate, parts = bodyParts(candidate, motion?.reducedMotion ? undefined : motion?.tick);
    idleVisible ||= candidate.idle;
    if (!layer) {
      moving ??= new Map();
      if (body.carrierMesh) parts.unshift({ ...item, mesh: body.carrierMesh });
      if (item.alpha !== undefined) for (const part of parts) part.alpha = item.alpha;
      moving.set(item, parts);
    } else {
      let section = layers.get(layer);
      if (!section) {
        section = { hidden: new Set(layer.hidden ?? overlay?.hidden), parts: [] };
        layers.set(layer, section);
        if (layer === mesh) {
          base = section;
          base.ids = new Set();
        }
      }
      section.hidden.add(candidate.id);
      if (section === base) base.ids.add(candidate.id);
      section.parts.push(...parts);
    }
  }
  if (!moving) return { base, layers, traffic, idleVisible };
  const expanded = [];
  for (const item of traffic) {
    const parts = moving.get(item);
    if (parts) expanded.push(...parts);
    else expanded.push(item);
  }
  return { base, layers, traffic: expanded, idleVisible };
}

// Floor transitions can fade a moving agent. Opaque traffic needs only its normal batch.
export function drawTrafficOpacity(traffic, draw) {
  if (!traffic?.length) return;
  if (!traffic.some(item => item.alpha < 1)) {
    draw(traffic, 1);
    return;
  }
  const batches = new Map();
  for (const item of traffic) {
    const alpha = item.alpha ?? 1;
    if (alpha <= 0) continue;
    let batch = batches.get(alpha);
    if (!batch) batches.set(alpha, batch = []);
    batch.push(item);
  }
  if (batches.has(1)) draw(batches.get(1), 1);
  for (const [alpha, batch] of batches) if (alpha !== 1) draw(batch, alpha);
}
