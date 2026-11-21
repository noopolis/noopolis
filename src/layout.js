import { descendants } from "./model.js";

export const TILE = { w: 142, h: 126, portrait: 78 };
const groupWidth = 340,
  gutter = 128,
  header = 56,
  row = 148,
  pad = 12;
const columnX = (i) => pad + (i % 2) * 162;
const rowY = (i) => header + Math.floor(i / 2) * row;
const range = (v, low, high) => Math.max(low, Math.min(high, v));

export function buildScene(s, focus = s.id) {
  const allowed = focus === s.id ? null : descendants(s, focus);
  const groups = s.teams.filter((t) => !allowed || allowed.has(t.id));
  const primary = new Map(s.people.map((p) => [p.id, p.teamIds.find((id) => !allowed || allowed.has(id))]));
  const loose = s.people.filter((p) => !p.teamIds.length);
  const entries = groups.map((t) => ({ node: t, id: t.id }));
  if (!allowed && loose.length) entries.push({ node: null, id: s.id });
  const columns = entries.length > 4 ? 3 : Math.min(2, Math.max(1, entries.length));
  const heights = Array(columns).fill(0);
  const byId = new Map(),
    frames = [],
    actors = [],
    shared = [],
    edges = [];
  const memberships = new Map();
  for (const { node, id } of entries) {
    const nested = node ? groups.filter((g) => g.parentId === id).length : 0;
    const people = node ? s.people.filter((p) => p.teamIds.includes(id)) : loose;
    const own = people.filter((p) => !node || primary.get(p.id) === id);
    const guests = people.filter((p) => node && primary.get(p.id) !== id);
    const leadIndex = own.findIndex((p) => p.id === node?.leadId);
    if (leadIndex === 0 && own.length > 1) [own[0], own[1]] = [own[1], own[0]];
    const col = heights.indexOf(Math.min(...heights)),
      rows = Math.ceil(people.length / 2);
    const h = Math.max(108, rows ? header + (rows - 1) * row + TILE.h + 14 : 108);
    const frame = {
      id,
      node,
      w: groupWidth,
      h: h + (nested && people.length ? 26 : 0),
      nested,
      x: node?.position?.x ?? col * (groupWidth + gutter),
      y: node?.position?.y ?? heights[col],
      count: people.length + nested,
    };
    heights[col] += frame.h + 58;
    frames.push(frame);
    byId.set(id, frame);
    own.forEach((p, i) => {
      const pos = !node || p.teamIds[0] === id ? p.position : null;
      const tile = { id: p.id, node: p, group: frame, x: pos?.x ?? columnX(i), y: pos?.y ?? rowY(i), w: TILE.w, h: TILE.h };
      actors.push(tile);
      byId.set(p.id, tile);
    });
    guests.forEach((p, i) => {
      const index = i + own.length;
      const tile = {
        id: p.id,
        node: p,
        group: frame,
        x: columnX(index) + 5,
        y: rowY(index) + 26,
        w: TILE.w - 10,
        h: 64,
        shared: true,
      };
      shared.push(tile);
      memberships.set(id + "/" + p.id, tile);
    });
  }
  for (const rel of s.relations) {
    if (byId.has(rel.from) && byId.has(rel.to)) edges.push({ a: byId.get(rel.from), b: byId.get(rel.to), rel });
  }
  for (const t of groups) {
    if (t.parentId && byId.has(t.parentId)) edges.push({ a: byId.get(t.parentId), b: byId.get(t.id), kind: "parent" });
  }
  for (const p of s.people) {
    const a = byId.get(p.id);
    if (!a) continue;
    for (const id of p.teamIds) {
      const b = memberships.get(id + "/" + p.id);
      if (b) edges.push({ a, b, kind: "shared" });
    }
  }
  for (const tile of actors) {
    if (tile.group.node && (tile.x + tile.w < 0 || tile.x > tile.group.w || tile.y + tile.h < 0 || tile.y > tile.group.h))
      edges.push({ a: tile.group, b: tile, kind: "parent" });
  }
  return { frames, actors, shared, byId, edges };
}
export function absolute(box) {
  return { x: box.x + (box.group?.x || 0), y: box.y + (box.group?.y || 0) };
}
export function bounds(scene) {
  const all = [...scene.frames, ...scene.actors, ...scene.shared];
  if (!all.length) return { x: 0, y: 0, w: 480, h: 250 };
  const left = Math.min(...all.map((v) => absolute(v).x));
  const top = Math.min(...all.map((v) => absolute(v).y));
  return {
    x: left,
    y: top,
    w: Math.max(...all.map((v) => absolute(v).x + v.w)) - left,
    h: Math.max(...all.map((v) => absolute(v).y + v.h)) - top,
  };
}
export function port(box, side) {
  const { x, y } = absolute(box);
  if (box.group) {
    const edge = box.shared ? box.w : TILE.portrait;
    return {
      x: x + box.w / 2 + (side === "out" ? edge / 2 : -edge / 2),
      y: y + (box.shared ? box.h / 2 : TILE.portrait / 2),
    };
  }
  return { x: side === "out" ? x + box.w : x, y: y + 23 };
}
export function curve(edge) {
  let a = port(edge.a, "out"),
    b = port(edge.b, "in");
  const pa = absolute(edge.a),
    pb = absolute(edge.b);
  let vertical = false;
  if ((!edge.a.group && !edge.b.group && Math.abs(pa.x - pb.x) < edge.a.w * 0.82) || edge.kind === "shared") {
    const dir = pb.y >= pa.y ? 1 : -1;
    vertical = true;
    a = { x: pa.x + (edge.a.group ? edge.a.w / 2 : edge.a.w - 48), y: pa.y + (dir > 0 ? edge.a.h : 0) };
    b = { x: pb.x + (edge.b.group ? edge.b.w / 2 : edge.b.w - 48), y: pb.y + (dir > 0 ? 0 : edge.b.h) };
    const bend = range(Math.abs(b.y - a.y) * 0.58, 18, 135) * dir;
    return { a, b, c: { x: a.x, y: a.y + bend }, d: { x: b.x, y: b.y - bend }, vertical };
  }
  const bend = range(Math.abs(b.x - a.x) * 0.5, 28, 165);
  return { a, b, c: { x: a.x + bend, y: a.y }, d: { x: b.x - bend, y: b.y }, vertical };
}
