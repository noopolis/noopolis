import { absolute, curve, port, TILE } from "./layout.js";

const NS = "http://www.w3.org/2000/svg";
function shape(svg, tag, cls) {
  const el = document.createElementNS(NS, tag);
  el.setAttribute("class", cls);
  svg.append(el);
  return el;
}
const xy = (p) => p.x + " " + p.y;
const simple = ({ a, b, c, d }) => `M${xy(a)} C${xy(c)},${xy(d)},${xy(b)}`;
function rowObstacles(actors) {
  const index = new Map();
  for (const node of actors) {
    const p = absolute(node),
      x = p.x + node.w / 2,
      half = TILE.portrait / 2;
    for (let bin = Math.floor(p.y / 32); bin <= Math.floor((p.y + TILE.portrait) / 32); bin++) {
      if (!index.has(bin)) index.set(bin, []);
      index.get(bin).push({ node, left: x - half, right: x + half });
    }
  }
  return index;
}
export function wirePath(edge, base, index, lane) {
  const { a, b } = base;
  if (base.vertical) {
    const offset = (lane || 0) * 16;
    return simple({ ...base, c: { x: base.c.x + offset, y: base.c.y }, d: { x: base.d.x + offset, y: base.d.y } });
  }
  const sameRow = edge.a.group && edge.b.group && Math.abs(a.y - b.y) < 24;
  const blocked =
    sameRow &&
    index
      .get(Math.floor(a.y / 32))
      ?.some(({ node, left, right }) => node !== edge.a && node !== edge.b && left < b.x && right > a.x);
  if (sameRow && (b.x < a.x || blocked || lane)) {
    const track = Math.max(a.y, b.y) + TILE.h - TILE.portrait / 2 + 2 + lane * 15;
    return `M${xy(a)} C${a.x + 32} ${a.y},${a.x + 10} ${track},${a.x + 38} ${track} L${b.x - 38} ${track} C${b.x - 10} ${track},${b.x - 32} ${b.y},${xy(b)}`;
  }
  return simple({ ...base, c: { x: base.c.x, y: base.c.y + lane * 30 }, d: { x: base.d.x, y: base.d.y + lane * 30 } });
}
export function drawEdges(root, scene, u) {
  const svg = root.querySelector(".wires");
  const labels = new Map([...root.querySelectorAll(".wire-label")].map((el) => [el.dataset.id, el]));
  const pairCounts = new Map();
  const marks = scene.edges.map((edge) => {
    const key = edge.a.id + "/" + edge.b.id,
      lane = pairCounts.get(key) || 0;
    pairCounts.set(key, lane + 1);
    const cls = edge.kind || ([edge.a.id, edge.b.id].includes(u.selected) ? "active" : "tie");
    return {
      edge,
      lane,
      line: shape(svg, "path", "wire " + cls),
      tip: shape(svg, "path", "tip " + cls),
      anchors:
        !edge.a.group && !edge.b.group ? [shape(svg, "circle", "wire-anchor"), shape(svg, "circle", "wire-anchor")] : [],
      label: labels.get(edge.rel?.id),
    };
  });
  const preview = shape(svg, "path", "wire preview");
  return {
    draw() {
      const index = rowObstacles(scene.actors);
      for (const { edge, line, tip, anchors, label, lane } of marks) {
        const base = curve(edge);
        line.setAttribute("d", wirePath(edge, base, index, lane));
        const length = line.getTotalLength(),
          at = (t) => line.getPointAtLength(t * length);
        const q = at(0.82),
          p = at(0.8),
          angle = Math.atan2(q.y - p.y, q.x - p.x);
        const back = (dir) => [q.x - 6 * Math.cos(angle + dir * 0.52), q.y - 6 * Math.sin(angle + dir * 0.52)];
        tip.setAttribute("d", `M${back(-1).join(" ")} L${xy(q)} L${back(1).join(" ")}`);
        anchors.forEach((el, i) => {
          const point = i ? base.b : base.a;
          el.setAttribute("r", base.vertical ? "2.7" : "0");
          el.setAttribute("cx", point.x);
          el.setAttribute("cy", point.y);
        });
        if (label) {
          const m = at(0.5);
          label.style.left = m.x + "px";
          label.style.top = m.y + (base.vertical ? 0 : -12) + "px";
          label.classList.toggle("active", edge.a.id === u.selected || edge.b.id === u.selected);
        }
      }
    },
    draft(origin, point) {
      if (!origin || !point) {
        preview.removeAttribute("d");
        return;
      }
      const a = port(scene.byId.get(origin.id), origin.side),
        b = point;
      const bend = Math.max(45, Math.abs(b.x - a.x) * 0.5) * (origin.side === "out" ? 1 : -1);
      preview.setAttribute("d", simple({ a, b, c: { x: a.x + bend, y: a.y }, d: { x: b.x - bend, y: b.y } }));
    },
  };
}
