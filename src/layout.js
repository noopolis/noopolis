import { descendants } from "./model.js";

export const TILE = { w: 142, h: 126, portrait: 78 };
const groupWidth = 340,
  header = 68,
  row = 156,
  inset = 24;

export function absolute(box) {
  let x = box.x,
    y = box.y;
  for (let p = box.group || box.parent; p; p = p.parent) {
    x += p.x;
    y += p.y;
  }
  return { x, y };
}

function pack(frames, left, top, gap, nested) {
  const fixed = frames.filter((f) => f.node?.position),
    automatic = frames.filter((f) => !f.node?.position);
  const legacy = nested ? fixed.filter((f) => f.node.position.space !== "parent") : [];
  const originX = Math.min(...legacy.map((f) => f.node.position.x)),
    originY = Math.min(...legacy.map((f) => f.node.position.y));
  const taken = [];
  function freeY(x, y, w, h) {
    for (const f of taken) {
      if (f.y >= y + h + 14) break;
      if (x < f.x + f.w + 14 && x + w + 14 > f.x && y < f.y + f.h + 14) y = f.y + f.h + (nested ? 32 : 58);
    }
    return y;
  }
  function place(f, x, y) {
    f.x = x;
    f.y = y;
    const index = taken.findIndex((other) => other.y > y);
    taken.splice(index < 0 ? taken.length : index, 0, f);
  }
  for (const f of fixed) {
    const p = f.node.position;
    if (!nested) {
      place(f, p.x, p.y);
      continue;
    }
    const x = Math.max(left, p.space === "parent" ? p.x : left + p.x - originX);
    const y = Math.max(top, p.space === "parent" ? p.y : top + p.y - originY);
    place(f, x, freeY(x, y, f.w, f.h));
  }
  const n = automatic.length > 4 ? 3 : Math.min(2, automatic.length);
  const stride = Math.max(groupWidth, ...automatic.map((f) => f.w)) + gap;
  const heights = Array(n).fill(top);
  for (const f of automatic) {
    const ys = heights.map((y, i) => freeY(left + i * stride, y, f.w, f.h));
    const col = ys.indexOf(Math.min(...ys));
    place(f, left + col * stride, ys[col]);
    heights[col] = f.y + f.h + (nested ? 32 : 58);
  }
}

function roster(frame, people, primary) {
  const home = people.filter((p) => !frame.node || primary.get(p.id) === frame.id);
  const guests = people.filter((p) => frame.node && primary.get(p.id) !== frame.id);
  if (home.length > 1 && home[0].id === frame.node?.leadId) [home[0], home[1]] = [home[1], home[0]];
  return [...home, ...guests].map((p, i) => {
    const shared = i >= home.length;
    const pos = !shared && (!frame.node || p.teamIds[0] === frame.id) ? p.position : null;
    return {
      id: p.id,
      node: p,
      group: frame,
      shared,
      x: pos?.x ?? 12 + (i % 2) * 162 + (shared ? 5 : 0),
      y: pos?.y ?? header + Math.floor(i / 2) * row + (shared ? 26 : 0),
      w: shared ? TILE.w - 10 : TILE.w,
      h: shared ? 64 : TILE.h,
    };
  });
}

export function resizeFrame(f) {
  f.w = Math.max(groupWidth, ...f.tiles.map((t) => t.x + t.w + inset), ...f.children.map((k) => k.x + k.w + inset));
  f.h = Math.max(f.bodyHeight, ...f.children.map((k) => k.y + k.h + inset));
}
export function moveFrame(f, x, y) {
  f.x = f.parent ? Math.max(inset, x) : x;
  f.y = f.parent ? Math.max(f.parent.childTop, y) : y;
  for (let p = f.parent; p; p = p.parent) resizeFrame(p);
}
export function savedPosition(f) {
  return f.parent ? { x: f.x, y: f.y, space: "parent" } : { x: f.x, y: f.y };
}

export function buildCanvasScene(s, focus = s.id) {
  const parent = focus === s.id ? null : focus;
  const children = s.teams.filter((t) => t.parentId === parent);
  if (!children.length || s.people.length <= 36) return buildScene(s, focus);
  const owner = new Map(), folded = new Map();
  for (const t of children) {
    const subtree = descendants(s, t.id);
    for (const id of subtree) owner.set(id, t.id);
    folded.set(t.id, { groups: subtree.size - 1, people: 0 });
  }
  let total = 0;
  const overlaps = new Map();
  for (const p of s.people) {
    const memberships = [...new Set(p.teamIds.map((id) => owner.get(id)).filter(Boolean))].sort();
    if (memberships.length) total++;
    for (const [i, a] of memberships.entries()) {
      folded.get(a).people++;
      for (const b of memberships.slice(i + 1)) {
        const pair = a + "/" + b;
        overlaps.set(pair, (overlaps.get(pair) || 0) + 1);
      }
    }
  }
  if (total <= 36) return buildScene(s, focus);
  const scene = buildScene(s, focus, folded);
  for (const [pair, people] of overlaps) {
    const [a, b] = pair.split("/").map((id) => scene.byId.get(id));
    scene.edges.push({ a, b, kind: "shared", overlap: people });
  }
  choosePorts([...scene.frames, ...scene.actors, ...scene.shared], scene.edges);
  return scene;
}

export function buildScene(s, focus = s.id, folded) {
  const allowed = focus === s.id ? null : descendants(s, focus);
  const primary = new Map(s.people.map((p) => [p.id,
    p.teamIds.find((id) => (!allowed || allowed.has(id)) && (!folded || id === focus)) ?? p.teamIds[0],
  ]));
  const groups = new Map(),
    members = new Map();
  const entries = folded ? s.teams.filter((t) => t.id === focus || folded.has(t.id)) : s.teams.slice();
  if (s.people.some((p) => !p.teamIds.length)) entries.push(null);
  for (const node of entries) {
    const id = node?.id ?? s.id;
    groups.set(id, { id, node, children: [], parent: null, x: 0, y: 0 });
    members.set(id, []);
  }
  for (const p of s.people) for (const id of p.teamIds.length ? p.teamIds : [s.id]) members.get(id)?.push(p);
  const roots = [];
  for (const f of groups.values()) {
    f.parent = groups.get(f.node?.parentId) || null;
    (f.parent ? f.parent.children : roots).push(f);
    f.summary = folded?.get(f.id);
    f.tiles = f.summary ? [] : roster(f, members.get(f.id), primary);
    const slots = Math.ceil(f.tiles.length / 2);
    const needsGrid = f.tiles.some((t) => t.shared || !t.node.position);
    const gridHeight = needsGrid ? header + (slots - 1) * row + TILE.h + 22 : 108;
    f.bodyHeight = f.summary ? 106 : Math.max(gridHeight, ...f.tiles.map((t) => t.y + t.h + 22));
    f.childTop = slots ? Math.max(f.bodyHeight, ...f.tiles.map((t) => t.y + t.h + 12)) + 12 : 64;
  }
  const order = [],
    stack = roots.slice().reverse();
  while (stack.length) {
    const f = stack.pop();
    order.push(f);
    for (let i = f.children.length - 1; i >= 0; i--) stack.push(f.children[i]);
  }
  for (let i = order.length - 1; i >= 0; i--) {
    const f = order[i];
    f.nested = f.children.length;
    f.count = f.tiles.length + f.nested;
    if (f.nested) pack(f.children, inset, f.childTop, 96, true);
    resizeFrame(f);
  }
  pack(roots, 0, 0, 128, false);
  const frames = order.filter((f) => !allowed || allowed.has(f.id));
  const tiles = frames.flatMap((f) => f.tiles),
    actors = tiles.filter((t) => !t.shared),
    shared = tiles.filter((t) => t.shared);
  const byId = new Map([...frames, ...actors].map((n) => [n.id, n])),
    edges = [];
  for (const rel of s.relations) {
    const a = byId.get(rel.from),
      b = byId.get(rel.to);
    if (a && b) edges.push({ a, b, rel });
  }
  for (const b of shared) {
    const a = byId.get(b.id);
    if (a) edges.push({ a, b, kind: "shared" });
  }
  for (const b of actors) {
    const f = b.group;
    if (f.node && (b.x + b.w < 0 || b.x > f.w || b.y + b.h < 0 || b.y > f.h)) edges.push({ a: f, b, kind: "shared" });
  }
  choosePorts([...frames, ...actors, ...shared], edges);
  return { frames, actors, shared, byId, edges };
}

export function bounds(scene) {
  const all = [...scene.frames, ...scene.actors, ...scene.shared];
  if (!all.length) return { x: 0, y: 0, w: 480, h: 250 };
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (const box of all) {
    const { x, y } = absolute(box);
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x + box.w);
    bottom = Math.max(bottom, y + box.h);
  }
  return { x: left, y: top, w: right - left, h: bottom - top };
}
function choosePorts(nodes, edges) {
  for (const n of nodes) n.ports = [];
  function add(n, kind, side, approach = Infinity) {
    const pin = n.ports.find((p) => p.kind === kind && p.side === side);
    if (!pin) n.ports.push({ kind, side, offset: 0, approach });
    else if (Math.abs(approach) < Math.abs(pin.approach)) pin.approach = approach;
  }
  for (const edge of edges) {
    const { a, b } = edge,
      pa = absolute(a),
      pb = absolute(b),
      dx = pb.x + b.w / 2 - pa.x - a.w / 2,
      dy = pb.y + portHeight(b) - pa.y - portHeight(a);
    if (Math.abs(dx) > TILE.portrait / 2) {
      edge.startSide = dx > 0 ? "right" : "left";
      edge.endSide = dx > 0 ? "left" : "right";
    } else {
      edge.startSide = edge.endSide = a.group && a.x + a.w / 2 < a.group.w / 2 ? "left" : "right";
    }
    add(a, "out", edge.startSide, dy);
    add(b, "in", edge.endSide, -dy);
  }
  for (const n of nodes) {
    for (const kind of ["in", "out"])
      if (!n.ports.some((p) => p.kind === kind)) {
        const preferred = kind === "in" ? "left" : "right",
          other = preferred === "left" ? "right" : "left";
        add(
          n,
          kind,
          n.ports.some((p) => p.side === preferred) && !n.ports.some((p) => p.side === other) ? other : preferred,
        );
      }
    for (const side of ["left", "right"]) {
      const pins = n.ports.filter((p) => p.side === side);
      if (pins.length === 2) {
        // Keep a straight tie centred. Its neighbour gets a separate jack towards its source.
        const offsetPin = Math.abs(pins[0].approach) > Math.abs(pins[1].approach) ? pins[0] : pins[1];
        const direction =
          Number.isFinite(offsetPin.approach) && offsetPin.approach !== 0
            ? Math.sign(offsetPin.approach)
            : offsetPin.kind === "out"
              ? 1
              : -1;
        offsetPin.offset = direction * 16;
      }
    }
  }
}
function portHeight(box) {
  return box.group ? (box.shared ? box.h / 2 : TILE.portrait / 2) : 22;
}
export function port(box, kind, side) {
  const pin = box.ports?.find((p) => p.kind === kind && (!side || p.side === side));
  const right = (pin?.side ?? side ?? (kind === "out" ? "right" : "left")) === "right";
  const { x, y } = absolute(box),
    shift = pin?.offset ?? 0;
  if (box.group) {
    const edge = box.shared ? box.w : TILE.portrait;
    return {
      x: x + box.w / 2 + (right ? edge / 2 : -edge / 2),
      y: y + portHeight(box) + shift,
    };
  }
  return { x: right ? x + box.w : x, y: y + 22 + shift };
}
