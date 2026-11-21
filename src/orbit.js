import { entities, kind, tone } from "./model.js";
import { palettes } from "./visuals.js";
import { wheelZoomStep } from "./zoom.js";

export function orbit(canvas, s, u, select, zoomBy) {
  const ctx = canvas.getContext("2d"),
    positions = new Map(),
    edges = [];
  const all = entities(s);
  const maxDepth = s.teams.reduce((max, t) => {
    let d = 1,
      parent = t.parentId;
    while (parent) {
      d++;
      parent = s.teams.find((p) => p.id === parent)?.parentId;
    }
    return Math.max(max, d);
  }, 1);
  positions.set(s.id, { x: 0, y: 82, z: 0 });
  const teams = (id) => s.teams.filter((t) => t.parentId === id);
  const arrange = (groups, start, span, level) => {
    groups.forEach((t, i) => {
      const wedge = span / groups.length,
        a = start + wedge * (i + 0.5),
        r = 80 + 15 * level;
      positions.set(t.id, { x: Math.cos(a) * r, z: Math.sin(a) * r, y: 55 - level * 48, angle: a, level });
      edges.push({ from: t.parentId || s.id, to: t.id });
      arrange(teams(t.id), start + wedge * i, wedge, level + 1);
    });
  };
  arrange(teams(null), -0.4, 2 * Math.PI, 1);
  for (const [i, p] of s.people.entries()) {
    const primary = p.teamIds[0],
      anchor = positions.get(primary),
      group = s.people.filter((n) => n.teamIds[0] === primary);
    const j = group.indexOf(p),
      a = (anchor?.angle ?? i * 2.4) + (j - (group.length - 1) / 2) * Math.min(0.48, 2.2 / group.length);
    const r = anchor ? 124 + 9 * (anchor.level - 1) : 116;
    positions.set(p.id, { x: r * Math.cos(a), z: r * Math.sin(a), y: (anchor?.y ?? 24) - 42 - (j % 2) * 12 });
    for (const parent of p.teamIds.length ? p.teamIds : [s.id]) edges.push({ from: parent, to: p.id });
  }
  let hits = [],
    down = null;
  function draw() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.scale(dpr, dpr);
    const scale = Math.min(w / 360, h / (275 + maxDepth * 29)) * u.zoom,
      yaw = u.yaw,
      tilt = u.tilt;
    const project = ({ x, y, z }) => {
      const xx = x * Math.cos(yaw) - z * Math.sin(yaw),
        zz = x * Math.sin(yaw) + z * Math.cos(yaw);
      const yy = y * Math.cos(tilt) - zz * Math.sin(tilt),
        depth = y * Math.sin(tilt) + zz * Math.cos(tilt);
      const k = 440 / (480 - depth);
      return { x: w / 2 + xx * scale * k, y: h * 0.48 - yy * scale * k, z: depth, k };
    };
    const pos = new Map([...positions].map(([k, v]) => [k, project(v)]));
    const line = (a, b, color, width = 1, dash = []) => {
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dash);
      ctx.stroke();
      ctx.setLineDash([]);
    };
    const platform = -64 - (maxDepth - 1) * 41;
    for (let i = -150; i <= 150; i += 20) {
      line(project({ x: i, y: platform, z: -150 }), project({ x: i, y: platform, z: 150 }), "#70727d45", 0.85);
      line(project({ x: -150, y: platform, z: i }), project({ x: 150, y: platform, z: i }), "#70727d45", 0.85);
    }
    for (const edge of [...edges, ...s.relations]) {
      const a = pos.get(edge.from),
        b = pos.get(edge.to);
      if (!a || !b) continue;
      const hot = [edge.from, edge.to].includes(u.selected);
      line(
        a,
        b,
        edge.type ? (hot ? "#bba0f4" : "#a58abc") : hot ? "#c9ef9a" : "#789288",
        hot ? 2.1 : 1.1,
        edge.type ? [4, 4] : [],
      );
      if (edge.type) {
        const angle = Math.atan2(b.y - a.y, b.x - a.x),
          x = a.x + (b.x - a.x) * 0.68,
          y = a.y + (b.y - a.y) * 0.68;
        for (const dir of [-1, 1])
          line({ x, y }, { x: x - 6 * Math.cos(angle + dir * 0.5), y: y - 6 * Math.sin(angle + dir * 0.5) }, "#c19dee", 1.3);
      }
    }
    hits = [];
    const ordered = all.slice().sort((a, b) => pos.get(a.id).z - pos.get(b.id).z);
    for (const n of ordered) {
      const p = pos.get(n.id),
        type = kind(s, n),
        active = n.id === u.selected;
      const color = palettes[tone(s, n)] || {
        ink: "#2b4835",
        deep: "#253d2e",
        face: "#90a98b",
        light: "#cce0b6",
        mid: "#59785c",
      };
      const r = (type === "person" ? 5 : type === "team" ? 10 : 13) * Math.min(Math.max(scale * p.k, 0.8), 1.6);
      if (active) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, r + 5, 0, Math.PI * 2);
        ctx.strokeStyle = color.light;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      if (type === "person") {
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fillStyle = color.light;
        ctx.fill();
      } else {
        const poly = (pts, fill) => {
          ctx.beginPath();
          pts.forEach(([x, y], i) => (i ? ctx.lineTo(p.x + x * r, p.y + y * r) : ctx.moveTo(p.x + x * r, p.y + y * r)));
          ctx.closePath();
          ctx.fillStyle = fill;
          ctx.fill();
          ctx.strokeStyle = color.deep;
          ctx.lineWidth = 0.85;
          ctx.stroke();
        };
        poly(
          [
            [-1, -0.42],
            [0, 0.12],
            [0, 1],
            [-1, 0.47],
          ],
          color.face,
        );
        poly(
          [
            [0, 0.12],
            [1, -0.42],
            [1, 0.47],
            [0, 1],
          ],
          color.mid,
        );
        poly(
          [
            [-1, -0.42],
            [0, -1],
            [1, -0.42],
            [0, 0.12],
          ],
          color.light,
        );
      }
      hits.push({ id: n.id, x: p.x, y: p.y, r: r + 6, label: null, name: n.name, type });
    }
    const occupied = hits.map((n) => [n.x - n.r, n.y - n.r, n.r * 2, n.r * 2]);
    const intersects = (a, b) => a[0] < b[0] + b[2] && a[0] + a[2] > b[0] && a[1] < b[1] + b[3] && a[1] + a[3] > b[1];
    const priority = (n) => (n.id === u.selected ? 0 : n.type === "society" ? 1 : n.type === "team" ? 2 : 3);
    for (const node of [...hits].sort((a, b) => priority(a) - priority(b))) {
      const font = node.type === "person" ? 12 : 14;
      ctx.font = (node.type === "person" ? "500 " : "650 ") + font + "px 'DM Sans', sans-serif";
      const width = Math.ceil(ctx.measureText(node.name).width) + 8,
        height = font + 6,
        pad = node.r + 3;
      const offsets = [
        [pad, -height - 2],
        [pad, 2],
        [-width - pad, -height - 2],
        [-width - pad, 2],
        [-width / 2, -pad - height],
        [-width / 2, pad],
        [pad, -height - 21],
        [pad, 22],
        [-width - pad, -height - 21],
        [-width - pad, 22],
      ];
      const boxes = offsets.map(([dx, dy]) => [
        Math.max(2, Math.min(w - width - 2, node.x + dx)),
        Math.max(2, Math.min(h - height - 2, node.y + dy)),
        width,
        height,
      ]);
      const chosen = boxes.find((box) => !occupied.some((b) => intersects(box, b)));
      if (!chosen && node.type === "person" && node.id !== u.selected) continue;
      const box = chosen || boxes[0];
      occupied.push(box);
      node.label = box;
      ctx.fillStyle = node.type === "society" ? "#395342" : "#212329ec";
      ctx.fillRect(...box);
      ctx.fillStyle = node.type === "society" ? "#e2f9b2" : "#f4f2f7";
      ctx.fillText(node.name, box[0] + 4, box[1] + font);
    }
  }
  const coords = (e) => {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  canvas.onpointerdown = (e) => {
    const [x, y] = coords(e);
    down = { x, y, yaw: u.yaw, tilt: u.tilt, dragged: false };
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (!down) return;
    const [x, y] = coords(e),
      dx = x - down.x,
      dy = y - down.y;
    if (Math.hypot(dx, dy) > 3) down.dragged = true;
    if (down.dragged) {
      u.yaw = down.yaw + dx * 0.009;
      u.tilt = Math.max(-0.85, Math.min(1, down.tilt - dy * 0.008));
      draw();
    }
  };
  canvas.onpointerup = (e) => {
    if (!down) return;
    const [x, y] = coords(e),
      drag = down.dragged;
    down = null;
    if (!drag) {
      const node = [...hits].reverse().find((n) => {
        const [xx, yy, w, h] = n.label || [-99, -99, 0, 0];
        return Math.hypot(n.x - x, n.y - y) <= n.r || (x >= xx && x <= xx + w && y >= yy && y <= yy + h);
      });
      if (node) select(node.id);
    }
  };
  canvas.onpointercancel = () => {
    down = null;
  };
  canvas.onwheel = (e) => {
    e.preventDefault();
    const step = wheelZoomStep(u.zoom, e, canvas.clientHeight);
    if (step) zoomBy(step);
  };
  canvas.onkeydown = (e) => {
    const rotations = { ArrowLeft: [-0.14, 0], ArrowRight: [0.14, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] };
    if (rotations[e.key]) {
      e.preventDefault();
      u.yaw += rotations[e.key][0];
      u.tilt = Math.max(-0.85, Math.min(1, u.tilt + rotations[e.key][1]));
      draw();
    }
    if (["+", "=", "-"].includes(e.key)) {
      e.preventDefault();
      zoomBy(e.key === "-" ? -0.1 : 0.1);
    }
  };
  return draw;
}
