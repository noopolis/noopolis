// Hierarchy engine thumbnail: the orbit graph centred, members as robot faces.
import type { SkinDefinition, Society } from "@noopolis/model";
import { orbitScope } from "@noopolis/model";
import { neutralFace } from "../../../shared/canvas2d/robot-avatars.js";
import { thumbnailCanvas } from "../../../shared/canvas2d/thumbnail-surface.ts";
import { orbitLayout } from "../layout/orbit-layout.ts";
import { orbitFrame } from "../three/orbit-frame.ts";

export function hierarchyThumbnail(project: Society, skin: SkinDefinition | undefined): HTMLCanvasElement {
  const canvas = thumbnailCanvas();
  const ctx = canvas.getContext("2d");
  if (!ctx || !skin) return canvas;
  const scale = 1.5, w = canvas.width / scale, h = canvas.height / scale;
  ctx.scale(scale, scale);
  const scene = orbitScope(project);
  const pose = { ...skin.camera(project), zoom: 1, orbitPan: { x: 0, y: 0 } };
  const layout = orbitLayout(scene, w, h, 0, pose);
  const boxes = orbitFrame(pose, scene, layout, w, h).visible.map((n) => n.body);
  if (boxes.length) {
    const left = Math.min(...boxes.map((b) => b.x)), right = Math.max(...boxes.map((b) => b.x + b.w));
    const top = Math.min(...boxes.map((b) => b.y)), bottom = Math.max(...boxes.map((b) => b.y + b.h));
    pose.orbitPan = { x: (w - left - right) / 2, y: (h - top - bottom) / 2 };
  }
  for (const { id, type, body } of orbitFrame(pose, scene, layout, w, h).visible) {
    if (type !== "person") continue;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(body.x, body.y, body.w, body.h, body.w * .28);
    ctx.fillStyle = "#313c3b";
    ctx.fill();
    ctx.clip();
    ctx.drawImage(neutralFace(id, 144), body.x, body.y, body.w, body.h);
    ctx.restore();
  }
  return canvas;
}
