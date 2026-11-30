import { projectOrbit } from "@noopolis/model";
import { paintLandmark } from "./orbit-landmarks.js";
import { placeLabels } from "../layout/orbit-layout.ts";

export function drawOrbitScene(ctx, u, scene, layout, w, h, hovered) {
  function project(at) {
    const p = projectOrbit(at, u.yaw, u.tilt, u.orthographic);
    return {
      ...p,
      x: w / 2 + u.orbitPan.x + p.x * layout.unit * u.zoom,
      y: h / 2 + u.orbitPan.y + p.y * layout.unit * u.zoom,
    };
  }
  function line(a, b, color, width = 1) {
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  for (let i = -184; i <= 184; i += 16) {
    line(project({ x: i, y: -2, z: -184 }), project({ x: i, y: -2, z: 184 }), "#80948d22", 0.8);
    line(project({ x: -184, y: -2, z: i }), project({ x: 184, y: -2, z: i }), "#80948d22", 0.8);
  }
  const sorted = layout.points.map((p) => ({ ...p, ...project(p.at) })).sort((a, b) => a.z - b.z);
  const byId = new Map(sorted.map((p) => [p.id, p]));
  const active = (id) => id === hovered || id === u.selected;
  for (const edge of scene.links) {
    const a = byId.get(edge.from),
      b = byId.get(edge.to);
    if (!a || !b || (sorted.length > 14 && !active(b.id))) continue;
    line(a, b, "#111c20", 4);
    line(a, b, active(b.id) ? "#c6d7a4" : "#8b9e93", 1.3);
  }
  ctx.setLineDash([3, 5]);
  for (const rel of scene.relations) {
    const a = byId.get(rel.from),
      b = byId.get(rel.to);
    if (a && b && (scene.tiny || active(a.id) || active(b.id))) line(a, b, "#b797c8", 1);
  }
  ctx.setLineDash([]);
  const visible = [];
  for (const n of sorted) {
    const person = n.type === "person";
    if (n.k <= 0 || n.x < -150 || n.x > w + 150 || n.y < -130 || n.y > h + 150) continue;
    const size = Math.max(7, (person ? 10 : 21) * n.size * layout.unit * u.zoom * n.k);
    ctx.beginPath();
    ctx.ellipse(n.x, n.y + 1, size * 1.1, Math.max(3, size * 0.39), 0, 0, 2 * Math.PI);
    ctx.fillStyle = "#08101455";
    ctx.fill();
    if (active(n.id)) {
      ctx.strokeStyle = "#c3d89fbd";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    let body;
    if (person) {
      const side = Math.max(23, Math.min(72, 44 * n.k * Math.sqrt(u.zoom)));
      body = { x: n.x - side / 2, y: n.y - side, w: side, h: side };
    } else body = paintLandmark(ctx, n, project);
    if (body.x + body.w >= 0 && body.y + body.h >= 0 && body.x <= w && body.y <= h)
      visible.push({ ...n, body, owner: n.id === scene.owner.id, active: active(n.id) });
  }
  return visible;
}

export function paintOrbit(canvas, u, scene, layout, elements, hovered) {
  const ctx = canvas.getContext("2d"),
    w = canvas.clientWidth,
    h = canvas.clientHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const px = Math.round(w * dpr),
    py = Math.round(h * dpr);
  if (canvas.width !== px || canvas.height !== py) {
    canvas.width = px;
    canvas.height = py;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const visible = drawOrbitScene(ctx, u, scene, layout, w, h, hovered);
  const visibleIds = new Set(visible.map(n => n.id));
  for (const [id, el] of elements) el.hidden = !visibleIds.has(id);
  const caption = elements.values().next().value?.lastElementChild;
  const type = getComputedStyle(caption || canvas);
  const font = type.fontSize + " " + type.fontFamily;
  const lineHeight = parseFloat(type.lineHeight) || parseFloat(type.fontSize) * 1.1;
  for (const n of visible) {
    const el = elements.get(n.id), { body } = n, person = n.type === "person";
    el.style.transform = "translate(" + body.x + "px," + body.y + "px)";
    el.style.width = body.w + "px";
    el.style.height = body.h + "px";
    el.style.zIndex = String(500 + Math.round(n.z));
    el.classList.toggle("is-active", n.active);
    ctx.font = (person ? "550 " : "650 ") + font;
    const titleWidth = ctx.measureText(n.node.name).width + 12;
    ctx.font = font;
    const detailsWidth = person ? 0 : ctx.measureText(el.lastElementChild.lastElementChild.textContent).width + 12;
    Object.assign(n, {
      labelWidth: Math.min(w - 4, 158, Math.ceil(Math.max(titleWidth, detailsWidth))),
      labelHeight: Math.ceil(person ? lineHeight + 5 : 2 * lineHeight + 5),
    });
  }
  const labels = placeLabels(visible, w, h);
  for (const n of visible) {
    const caption = elements.get(n.id).lastElementChild,
      box = labels.get(n.id);
    caption.hidden = !box;
    if (!box) continue;
    caption.style.left = box.x - n.body.x + "px";
    caption.style.top = box.y - n.body.y + "px";
    caption.style.width = box.w + "px";
    caption.style.height = box.h + "px";
  }
  return visible;
}
