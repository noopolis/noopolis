import { floorPoint } from "@noopolis/model";
import type { Point3, SkinCamera } from "@noopolis/model";

export interface OrbitEntry {
  id: string;
  parent?: string | null;
  type?: string;
  [key: string]: unknown;
}
export interface OrbitSceneNodes {
  nodes: OrbitEntry[];
  tiny?: boolean;
  [key: string]: unknown;
}
export type OrbitPoint = OrbitEntry & { at: Point3; size: number };
export interface OrbitLayoutResult {
  unit: number;
  points: OrbitPoint[];
  page: number;
  pages: number;
  first: number;
  total: number;
}
export interface Box { x: number; y: number; w: number; h: number }
export interface LabelNode {
  id: string;
  x: number;
  y: number;
  z: number;
  body: Box;
  labelWidth: number;
  labelHeight: number;
  active?: boolean;
  owner?: boolean;
}

export function orbitLayout(
  scene: OrbitSceneNodes,
  width: number,
  height: number,
  requestedPage = 0,
  camera?: SkinCamera,
): OrbitLayoutResult {
  const modelUnit = Math.max(0.7, Math.min(3.4, width / 345, height / 230));
  const unit = Math.max(modelUnit, height / 210, width / 620);
  const [owner, ...entries] = scene.nodes as [OrbitEntry, ...OrbitEntry[]];
  const points: OrbitPoint[] = [];
  function place(entry: OrbitEntry, x: number, y: number, size = 1): void {
    points.push({
      ...entry,
      at: floorPoint((x - width / 2) / unit, (y - height / 2) / unit, camera),
      size: (size * modelUnit) / unit,
    });
  }
  const cx = width / 2,
    cy = height / 2;
  let pages = 1,
    page = 0,
    first = 0;
  const radial = entries.length <= 8 && entries.every((n) => n.parent === owner.id);
  if (radial) {
    place(owner, cx, cy + (entries.length === 1 ? -height * 0.13 : 10), 1.35);
    const rx = Math.min(width * 0.35, Math.max(height * 0.77, width * 0.28)),
      ry = Math.min(height * 0.33, width * 0.35);
    entries.forEach((entry, i) => {
      const a = entries.length === 1 ? Math.PI / 2 : (2 * Math.PI * i) / entries.length - Math.PI * 0.15;
      place(entry, cx + rx * Math.cos(a), cy + 10 + ry * Math.sin(a));
    });
  } else if (scene.tiny) {
    const byId = new Map(scene.nodes.map((n) => [n.id, n] as const));
    const levels: OrbitEntry[][] = [];
    for (const entry of scene.nodes) {
      let depth = 0;
      for (let p = entry.parent; p; p = byId.get(p)?.parent) depth++;
      (levels[depth] ??= []).push(entry);
    }
    levels.forEach((level, row) =>
      level.forEach((entry, i) =>
        place(
          entry,
          cx + (i - (level.length - 1) / 2) * Math.min((width * 0.88) / level.length, 168),
          height * (0.18 + (row * 0.68) / Math.max(1, levels.length - 1)),
          row ? 0.9 : 1.15,
        ),
      ),
    );
  } else {
    const actors = entries.every((e) => e.type === "person");
    const maxCols = Math.max(1, Math.min(9, Math.floor((width - 8) / (actors ? 78 : 115))));
    const top = Math.min(height * 0.36, Math.max(76, height * 0.26));
    const body = Math.max(1, height - top - 20);
    const rows = Math.max(1, Math.floor(body / (actors ? 77 : 92)));
    const capacity = rows * maxCols;
    pages = Math.max(1, Math.ceil(entries.length / capacity));
    page = Math.min(Math.max(0, requestedPage), pages - 1);
    first = page * capacity;
    const shown = entries.slice(first, first + capacity);
    const cols = actors ? maxCols : Math.ceil(shown.length / Math.ceil(shown.length / maxCols)),
      usedRows = Math.ceil(shown.length / cols);
    place(owner, cx, Math.max(40, top * 0.56), 1.26);
    shown.forEach((entry, i) => {
      const row = Math.floor(i / cols),
        n = Math.min(cols, shown.length - row * cols);
      const x = cx + ((i % cols) - (n - 1) / 2) * Math.min((width - 10) / cols, 155);
      place(entry, x, top + ((row + 0.55) * body) / usedRows, actors ? 0.92 : 0.76);
    });
  }
  return { unit, points, page, pages, first, total: entries.length };
}

const intersects = (a: Box, b: Box): boolean => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
export function labelPriority(n: LabelNode, w: number, h: number): number {
  const distance = Math.hypot((n.x - w / 2) / Math.max(1, w / 2), (n.y - h / 2) / Math.max(1, h / 2));
  return (n.active ? 8 : 0) + (n.owner ? 0.4 : 0) + Math.max(-1, Math.min(1, n.z / 130)) * 0.7 - distance;
}

export function placeLabels(nodes: LabelNode[], w: number, h: number): Map<string, Box> {
  const labels = new Map<string, Box>(),
    occupied = nodes.map((n) => n.body);
  const sorted = nodes.slice().sort((a, b) => labelPriority(b, w, h) - labelPriority(a, w, h));
  const limit = Math.max(3, Math.floor((w * h) / 8000));
  for (const n of sorted) {
    if (labels.size >= limit) break;
    if (n.x < 0 || n.x > w || n.y < 0 || n.y > h) continue;
    const b = n.body,
      tw = n.labelWidth,
      th = n.labelHeight;
    const candidates: [number, number][] = [
      [n.x - tw / 2, b.y + b.h + 2],
      [n.x - tw / 2, b.y - th - 2],
      [b.x + b.w + 3, n.y - th / 2],
      [b.x - tw - 3, n.y - th / 2],
    ];
    for (const [left, top] of candidates) {
      const box = { x: Math.max(2, Math.min(w - tw - 2, left)), y: top, w: tw, h: th };
      if (top < 1 || top + th > h - 1 || occupied.some((o) => intersects(o, box))) continue;
      labels.set(n.id, box);
      occupied.push({ x: box.x - 2, y: top - 1, w: tw + 4, h: th + 2 });
      break;
    }
  }
  return labels;
}
