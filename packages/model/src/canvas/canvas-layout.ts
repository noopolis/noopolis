// The editor canvas layout: group frames enclosing member tiles, the ties between them and the
// ports wires attach to. Pure geometry over the society; the builder draws it.
import { descendants } from "../project/model-schema.ts";
import type { Person, Position, Relation, Society, Team } from "../project/schema.ts";
import { groupScope, type GroupSummary } from "./group-scope.ts";

export const TILE = { w: 142, h: 126, portrait: 78 };
export const compactCanvasWidth = 530;
const groupWidth = 340,
  header = 68,
  row = 156,
  inset = 24;

export type PortKind = "in" | "out";
export type PortSide = "left" | "right";
export interface PortPin { kind: PortKind; side: PortSide; offset: number; approach: number }
export interface Point { x: number; y: number }
export interface Rect extends Point { w: number; h: number }

// Anything placed relative to the frame that holds it.
export interface Placed extends Point { group?: Placed; parent?: Placed | null }

export interface CanvasFrame extends Rect {
  id: string;
  node: Team | null;
  children: CanvasFrame[];
  parent: CanvasFrame | null;
  summary: GroupSummary | undefined;
  tiles: CanvasTile[];
  bodyHeight: number;
  childTop: number;
  nested: number;
  count: number;
  ports: PortPin[];
}
export interface CanvasTile extends Rect {
  id: string;
  node: Person;
  group: CanvasFrame;
  shared: boolean;
  ports: PortPin[];
}
export type CanvasBox = CanvasFrame | CanvasTile;
export interface CanvasEdge {
  a: CanvasBox;
  b: CanvasBox;
  rel?: Relation;
  kind?: "shared";
  overlap?: number;
  startSide?: PortSide;
  endSide?: PortSide;
}
export interface CanvasScene {
  frames: CanvasFrame[];
  actors: CanvasTile[];
  shared: CanvasTile[];
  byId: Map<string, CanvasBox>;
  edges: CanvasEdge[];
}

export const isTile = (box: CanvasBox): box is CanvasTile => "group" in box;

export function absolute(box: Placed): Point {
  let x = box.x,
    y = box.y;
  for (let p = box.group || box.parent; p; p = p.parent) {
    x += p.x;
    y += p.y;
  }
  return { x, y };
}

function pack(frames: CanvasFrame[], left: number, top: number, gap: number, nested: boolean, columns?: number,
  rowGap = nested ? 32 : 58): void {
  const position = (f: CanvasFrame): Position | undefined => (f.summary ? f.node?.overviewPosition : f.node?.position);
  const fixed = frames.filter((f) => position(f)), automatic = frames.filter((f) => !position(f));
  const legacy = nested ? fixed.filter((f) => position(f)?.space !== "parent") : [];
  const originX = Math.min(...legacy.map((f) => position(f)?.x ?? Infinity)),
    originY = Math.min(...legacy.map((f) => position(f)?.y ?? Infinity));
  const taken: CanvasFrame[] = [];
  function freeY(x: number, y: number, w: number, h: number): number {
    for (const f of taken) {
      if (f.y >= y + h + 14) break;
      if (x < f.x + f.w + 14 && x + w + 14 > f.x && y < f.y + f.h + 14) y = f.y + f.h + rowGap;
    }
    return y;
  }
  function place(f: CanvasFrame, x: number, y: number): void {
    f.x = x;
    f.y = y;
    const index = taken.findIndex((other) => other.y > y);
    taken.splice(index < 0 ? taken.length : index, 0, f);
  }
  for (const f of fixed) {
    const p = position(f);
    if (!p) continue;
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
  const heights: number[] = Array<number>(n).fill(top);
  for (const f of automatic) {
    const ys = heights.map((y, i) => freeY(left + i * stride, y, f.w, f.h));
    const col = ys.indexOf(Math.min(...ys));
    place(f, left + col * stride, ys[col] ?? top);
    heights[col] = f.y + f.h + rowGap;
  }
}

function roster(frame: CanvasFrame, people: Person[], primary: Map<string, string | undefined>): CanvasTile[] {
  const home = people.filter((p) => !frame.node || primary.get(p.id) === frame.id);
  const guests = people.filter((p) => frame.node && primary.get(p.id) !== frame.id);
  const [first, second] = home;
  if (first && second && first.id === frame.node?.leadId) [home[0], home[1]] = [second, first];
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
      ports: [],
    };
  });
}

export function resizeFrame(f: CanvasFrame): void {
  f.w = Math.max(f.summary ? 248 : groupWidth, ...f.tiles.map((t) => t.x + t.w + inset), ...f.children.map((k) => k.x + k.w + inset));
  f.h = Math.max(f.bodyHeight, ...f.children.map((k) => k.y + k.h + inset));
}
export function moveFrame(f: CanvasFrame, x: number, y: number): void {
  f.x = f.parent ? Math.max(inset, x) : x;
  f.y = f.parent ? Math.max(f.parent.childTop, y) : y;
  for (let p = f.parent; p; p = p.parent) resizeFrame(p);
}
export function savedPosition(f: CanvasFrame): Position {
  return f.parent ? { x: f.x, y: f.y, space: "parent" } : { x: f.x, y: f.y };
}

export function buildCanvasScene(s: Society, focus: string = s.id): CanvasScene {
  if (focus === s.id) {
    const roots = s.teams.filter((t) => !t.parentId);
    if (s.rootGroupId) focus = s.rootGroupId;
    else if (roots.length === 1 && roots[0] && s.people.every((p) => p.teamIds.length)) focus = roots[0].id;
  }
  if (s.people.length <= 36) return buildScene(s, focus);
  const { summaries, overlaps, peopleInGroups } = groupScope(s, focus);
  if (peopleInGroups <= 36) return buildScene(s, focus);
  const scene = buildScene(s, focus, summaries);
  for (const [pair, people] of overlaps) {
    const [a, b] = pair.split("/").map((id) => scene.byId.get(id));
    if (a && b) scene.edges.push({ a, b, kind: "shared", overlap: people });
  }
  choosePorts([...scene.frames, ...scene.actors, ...scene.shared], scene.edges);
  return scene;
}

// A compact overview has its own positions. Expanded rosters may be thousands of pixels tall.
export function arrangeOverview(scene: CanvasScene, width: number, height: number): true | undefined {
  const cards = scene.frames.filter((f) => f.summary);
  const first = cards[0];
  if (!first || width <= 0 || height <= 0) return;
  const parent = first.parent, gap = 20;
  const compact = width < compactCanvasWidth, rowGap = compact ? 14 : parent ? 32 : 58;
  for (const card of cards) {
    card.bodyHeight = compact ? 86 : 106;
    resizeFrame(card);
  }
  let best = 0, columns = 1;
  for (let n = 1; n <= Math.min(cards.length, 6); n++) {
    const scale = Math.min((width - 28) / (n * (first.w + gap) + inset),
      (height - 110) / (Math.ceil(cards.length / n) * (first.h + rowGap) + (parent?.childTop || 0)));
    if (scale > best) { best = scale; columns = n; }
  }
  if (parent) {
    pack(parent.children, inset, parent.childTop, gap, true, columns, rowGap);
    resizeFrame(parent);
  } else pack(scene.frames.filter((f) => !f.parent), 0, 0, gap, false, columns, rowGap);
  choosePorts([...scene.frames, ...scene.actors, ...scene.shared], scene.edges);
  return true;
}

function newFrame(id: string, node: Team | null): CanvasFrame {
  return { id, node, children: [], parent: null, x: 0, y: 0, w: 0, h: 0, summary: undefined, tiles: [], bodyHeight: 0,
    childTop: 0, nested: 0, count: 0, ports: [] };
}

export function buildScene(s: Society, focus: string = s.id, folded?: Map<string, GroupSummary>): CanvasScene {
  const allowed = focus === s.id ? null : descendants(s, focus);
  const primary = new Map(s.people.map((p) => [p.id,
    p.teamIds.find((id) => (!allowed || allowed.has(id)) && (!folded || id === focus)) ?? p.teamIds[0],
  ]));
  const groups = new Map<string, CanvasFrame>(),
    members = new Map<string, Person[]>();
  const entries: (Team | null)[] = folded ? s.teams.filter((t) => t.id === focus || folded.has(t.id)) : s.teams.slice();
  if (s.people.some((p) => !p.teamIds.length)) entries.push(null);
  for (const node of entries) {
    const id = node?.id ?? s.id;
    groups.set(id, newFrame(id, node));
    members.set(id, []);
  }
  for (const p of s.people) for (const id of p.teamIds.length ? p.teamIds : [s.id]) members.get(id)?.push(p);
  const roots: CanvasFrame[] = [];
  for (const f of groups.values()) {
    const parentId = f.node?.parentId;
    f.parent = (parentId != null && groups.get(parentId)) || null;
    (f.parent ? f.parent.children : roots).push(f);
    f.summary = folded?.get(f.id);
    f.tiles = f.summary ? [] : roster(f, members.get(f.id) ?? [], primary);
    const slots = Math.ceil(f.tiles.length / 2);
    const needsGrid = f.tiles.some((t) => t.shared || !t.node.position);
    const gridHeight = needsGrid ? header + (slots - 1) * row + TILE.h + 22 : 108;
    f.bodyHeight = f.summary ? 106 : Math.max(gridHeight, ...f.tiles.map((t) => t.y + t.h + 22));
    f.childTop = slots ? Math.max(f.bodyHeight, ...f.tiles.map((t) => t.y + t.h + 12)) + 12 : 64;
  }
  const order: CanvasFrame[] = [],
    stack = roots.slice().reverse();
  for (let f = stack.pop(); f; f = stack.pop()) {
    order.push(f);
    for (let i = f.children.length - 1; i >= 0; i--) {
      const child = f.children[i];
      if (child) stack.push(child);
    }
  }
  for (const f of order.toReversed()) {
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
  const byId = new Map<string, CanvasBox>([...frames, ...actors].map((n) => [n.id, n])),
    edges: CanvasEdge[] = [];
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

export function bounds(scene: Pick<CanvasScene, "frames" | "actors" | "shared">): Rect {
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
function choosePorts(nodes: CanvasBox[], edges: CanvasEdge[]): void {
  for (const n of nodes) n.ports = [];
  function add(n: CanvasBox, kind: PortKind, side: PortSide, approach = Infinity): void {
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
    let start: PortSide, end: PortSide;
    if (Math.abs(dx) > TILE.portrait / 2) {
      start = dx > 0 ? "right" : "left";
      end = dx > 0 ? "left" : "right";
    } else {
      start = end = isTile(a) && a.x + a.w / 2 < a.group.w / 2 ? "left" : "right";
    }
    edge.startSide = start;
    edge.endSide = end;
    add(a, "out", start, dy);
    add(b, "in", end, -dy);
  }
  for (const n of nodes) {
    for (const kind of ["in", "out"] as const)
      if (!n.ports.some((p) => p.kind === kind)) {
        const preferred = kind === "in" ? "left" : "right",
          other = preferred === "left" ? "right" : "left";
        add(
          n,
          kind,
          n.ports.some((p) => p.side === preferred) && !n.ports.some((p) => p.side === other) ? other : preferred,
        );
      }
    for (const side of ["left", "right"] as const) {
      const [first, second, ...rest] = n.ports.filter((p) => p.side === side);
      if (first && second && !rest.length) {
        // Keep a straight tie centred. Its neighbour gets a separate jack towards its source.
        const offsetPin = Math.abs(first.approach) > Math.abs(second.approach) ? first : second;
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
function portHeight(box: CanvasBox): number {
  return isTile(box) ? (box.shared ? box.h / 2 : TILE.portrait / 2) : 22;
}
export function port(box: CanvasBox, kind: PortKind, side?: PortSide): Point {
  const pin = box.ports.find((p) => p.kind === kind && (!side || p.side === side));
  const right = (pin?.side ?? side ?? (kind === "out" ? "right" : "left")) === "right";
  const { x, y } = absolute(box),
    shift = pin?.offset ?? 0;
  if (isTile(box)) {
    const edge = box.shared ? box.w : TILE.portrait;
    return {
      x: x + box.w / 2 + (right ? edge / 2 : -edge / 2),
      y: y + portHeight(box) + shift,
    };
  }
  return { x: right ? x + box.w : x, y: y + 22 + shift };
}
