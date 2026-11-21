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
function stackedTrack(edge, lane) {
  if (!edge.a.group || !edge.b.group || edge.kind) return null;
  const start = absolute(edge.a),
    end = absolute(edge.b);
  const gap = Math.abs(start.y - end.y) - TILE.h;
  if (Math.abs(start.x - end.x) > TILE.portrait / 2 || gap < 14) return null;
  return (Math.min(start.y, end.y) + TILE.h + Math.max(start.y, end.y)) / 2 + Math.min(gap / 3, lane * 12);
}
export function wirePath(edge, base, index, lane) {
  const { a, b } = base;
  if (base.vertical) {
    const offset = (lane || 0) * 16;
    return simple({ ...base, c: { x: base.c.x + offset, y: base.c.y }, d: { x: base.d.x + offset, y: base.d.y } });
  }
  const trackY = stackedTrack(edge, lane);
  if (trackY !== null) {
    const dir = Math.sign(b.y - a.y),
      out = a.x + 33 + lane * 10,
      into = b.x - 33 - lane * 10;
    return `M${xy(a)} Q${out} ${a.y},${out} ${a.y + dir * 14} V${trackY - dir * 9} Q${out} ${trackY},${out - 9} ${trackY} H${into + 9} Q${into} ${trackY},${into} ${trackY + dir * 9} V${b.y - dir * 14} Q${into} ${b.y},${xy(b)}`;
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
          const stack = stackedTrack(edge, lane);
          if (stack !== null) label.style.left = (base.a.x + base.b.x) / 2 + "px";
          label.style.top = (stack ?? m.y + (base.vertical ? 0 : -12)) + "px";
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
