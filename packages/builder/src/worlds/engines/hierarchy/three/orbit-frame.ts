// One frame of the hierarchy graph, DOM-free: where each node lands on screen, the box its drawing
// covers (for picking and labels), and the screen strokes under it (floor grid, links, relations,
// shadows). The renderer draws it; the thumbnail and the live layer read its boxes.
import { projectOrbit, type OrbitNode, type OrbitScope, type Point3, type SkinCamera } from "@noopolis/model";
import type { Box, OrbitLayoutResult } from "../layout/orbit-layout.ts";
import { landmarkFaces } from "./landmark-model.ts";

export interface OrbitPose extends SkinCamera { zoom: number; orbitPan: { x: number; y: number }; selected?: string | null | undefined }
export interface Projected { x: number; y: number; z: number; k: number }
export interface DrawnNode extends Projected {
  id: string;
  type: OrbitNode["type"];
  entry: OrbitNode;
  at: Point3;
  size: number;
  body: Box;
  owner: boolean;
  active: boolean;
}
export interface FrameLine { a: Projected; b: Projected; color: string; width: number; dash?: readonly [number, number] }
export interface FrameShadow { x: number; y: number; rx: number; ry: number; ring: boolean }
export interface OrbitFrame {
  scale: number;
  // Back to front, every node the renderer draws; visible holds those whose box meets the canvas.
  drawn: DrawnNode[];
  visible: DrawnNode[];
  lines: FrameLine[];
  shadows: FrameShadow[];
  project(at: Point3): Projected;
}

export function orbitFrame(pose: OrbitPose, scene: OrbitScope, layout: OrbitLayoutResult, w: number, h: number, hovered?: string | null): OrbitFrame {
  const scale = layout.unit * pose.zoom;
  function project(at: Point3): Projected {
    const p = projectOrbit(at, pose.yaw, pose.tilt, pose.orthographic);
    return { ...p, x: w / 2 + pose.orbitPan.x + p.x * scale, y: h / 2 + pose.orbitPan.y + p.y * scale };
  }
  const lines: FrameLine[] = [], shadows: FrameShadow[] = [], drawn: DrawnNode[] = [], visible: DrawnNode[] = [];
  for (let i = -184; i <= 184; i += 16) {
    lines.push({ a: project({ x: i, y: -2, z: -184 }), b: project({ x: i, y: -2, z: 184 }), color: "#80948d22", width: 0.8 });
    lines.push({ a: project({ x: -184, y: -2, z: i }), b: project({ x: 184, y: -2, z: i }), color: "#80948d22", width: 0.8 });
  }
  const entries = new Map(scene.nodes.map((n) => [n.id, n]));
  const sorted = layout.points.flatMap((p) => {
    const entry = entries.get(p.id);
    return entry ? [{ id: p.id, entry, type: entry.type, at: p.at, size: p.size, ...project(p.at) }] : [];
  }).sort((a, b) => a.z - b.z);
  const byId = new Map(sorted.map((p) => [p.id, p]));
  const active = (id: string): boolean => id === hovered || id === pose.selected;
  for (const edge of scene.links) {
    const a = byId.get(edge.from), b = byId.get(edge.to);
    if (!a || !b || (sorted.length > 14 && !active(b.id))) continue;
    lines.push({ a, b, color: "#111c20", width: 4 }, { a, b, color: active(b.id) ? "#c6d7a4" : "#8b9e93", width: 1.3 });
  }
  for (const rel of scene.relations) {
    const a = byId.get(rel.from), b = byId.get(rel.to);
    if (a && b && (scene.tiny || active(a.id) || active(b.id))) lines.push({ a, b, color: "#b797c8", width: 1, dash: [3, 5] });
  }
  for (const n of sorted) {
    const person = n.type === "person";
    if (n.k <= 0 || n.x < -150 || n.x > w + 150 || n.y < -130 || n.y > h + 150) continue;
    const size = Math.max(7, (person ? 10 : 21) * n.size * scale * n.k);
    shadows.push({ x: n.x, y: n.y + 1, rx: size * 1.1, ry: Math.max(3, size * 0.39), ring: active(n.id) });
    let body: Box;
    if (person) {
      const side = Math.max(23, Math.min(72, 44 * n.k * Math.sqrt(pose.zoom)));
      body = { x: n.x - side / 2, y: n.y - side, w: side, h: side };
    } else body = landmarkBox(n, project);
    const node = { ...n, body, owner: n.id === scene.owner.id, active: active(n.id) };
    drawn.push(node);
    if (body.x + body.w >= 0 && body.y + body.h >= 0 && body.x <= w && body.y <= h) visible.push(node);
  }
  return { scale, drawn, visible, lines, shadows, project };
}

// The screen box of a landmark's faces, one pixel of margin around them.
function landmarkBox(n: { type: string; at: Point3; size: number }, project: (at: Point3) => Projected): Box {
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const face of landmarkFaces(n.type))
    for (const [x, y, z] of face.vertices) {
      const p = project({ x: n.at.x + x * n.size, y: y * n.size, z: n.at.z + z * n.size });
      left = Math.min(left, p.x); right = Math.max(right, p.x);
      top = Math.min(top, p.y); bottom = Math.max(bottom, p.y);
    }
  const x = left - 1, y = top - 1;
  return { x, y, w: right - x + 1, h: bottom - y + 1 };
}
