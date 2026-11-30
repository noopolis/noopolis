import { descendants } from "@noopolis/model";
import { groupScope } from "./group-scope.js";

export const TILE = { w: 142, h: 126, portrait: 78 };
export const compactCanvasWidth = 530;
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

function pack(frames, left, top, gap, nested, columns, rowGap = nested ? 32 : 58) {
  const position = (f) => f.summary ? f.node.overviewPosition : f.node?.position;
  const fixed = frames.filter(position), automatic = frames.filter((f) => !position(f));
  const legacy = nested ? fixed.filter((f) => position(f).space !== "parent") : [];
  const originX = Math.min(...legacy.map((f) => position(f).x)),
    originY = Math.min(...legacy.map((f) => position(f).y));
  const taken = [];
  function freeY(x, y, w, h) {
    for (const f of taken) {
      if (f.y >= y + h + 14) break;
      if (x < f.x + f.w + 14 && x + w + 14 > f.x && y < f.y + f.h + 14) y = f.y + f.h + rowGap;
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
    const p = position(f);
    if (!nested) {
      place(f, p.x, p.y);
      continue;
    }
    const x = Math.max(left, p.space === "parent" ? p.x : left + p.x - originX);
    const y = Math.max(top, p.space === "parent" ? p.y : top + p.y - originY);
    place(f, x, freeY(x, y, f.w, f.h));
  }
  const n = Math.min(columns || (automatic.length > 4 ? 3 : 2), automatic.length);
  const stride = Math.max(0, ...automatic.map((f) => f.w)) + gap;
  const heights = Array(n).fill(top);
  for (const f of automatic) {
    const ys = heights.map((y, i) => freeY(left + i * stride, y, f.w, f.h));
    const col = ys.indexOf(Math.min(...ys));
    place(f, left + col * stride, ys[col]);
    heights[col] = f.y + f.h + rowGap;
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
  f.w = Math.max(f.summary ? 248 : groupWidth, ...f.tiles.map((t) => t.x + t.w + inset), ...f.children.map((k) => k.x + k.w + inset));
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
  if (focus === s.id) {
    const roots = s.teams.filter((t) => !t.parentId);
    if (s.rootGroupId) focus = s.rootGroupId;
    else if (roots.length === 1 && s.people.every((p) => p.teamIds.length)) focus = roots[0].id;
  }
  if (s.people.length <= 36) return buildScene(s, focus);
  const { summaries, overlaps, peopleInGroups } = groupScope(s, focus);
  if (peopleInGroups <= 36) return buildScene(s, focus);
  const scene = buildScene(s, focus, summaries);
  for (const [pair, people] of overlaps) {
    const [a, b] = pair.split("/").map((id) => scene.byId.get(id));
    scene.edges.push({ a, b, kind: "shared", overlap: people });
  }
  choosePorts([...scene.frames, ...scene.actors, ...scene.shared], scene.edges);
  return scene;
}

// A compact overview has its own positions. Expanded rosters may be thousands of pixels tall.
export function arrangeOverview(scene, width, height) {
  const cards = scene.frames.filter((f) => f.summary);
  if (!cards.length || width <= 0 || height <= 0) return;
  const parent = cards[0].parent, gap = 20;
  const compact = width < compactCanvasWidth, rowGap = compact ? 14 : parent ? 32 : 58;
  for (const card of cards) {
    card.bodyHeight = compact ? 86 : 106;
    resizeFrame(card);
  }
  let best = 0, columns = 1;
  for (let n = 1; n <= Math.min(cards.length, 6); n++) {
    const scale = Math.min((width - 28) / (n * (cards[0].w + gap) + inset),
      (height - 110) / (Math.ceil(cards.length / n) * (cards[0].h + rowGap) + (parent?.childTop || 0)));
    if (scale > best) { best = scale; columns = n; }
  }
  if (parent) {
    pack(parent.children, inset, parent.childTop, gap, true, columns, rowGap);
    resizeFrame(parent);
  } else pack(scene.frames.filter((f) => !f.parent), 0, 0, gap, false, columns, rowGap);
  choosePorts([...scene.frames, ...scene.actors, ...scene.shared], scene.edges);
  return true;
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
    f.count = f.summary ? f.summary.groups + f.summary.people : f.tiles.length + f.nested;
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
