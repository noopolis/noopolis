import { absolute, bounds, buildScene } from "./layout.js";
import { esc } from "./visuals.js";
import { count } from "./elements.js";

export function societyPreview(s) {
  const scene = buildScene(s);
  const box = bounds(scene);
  const scale = Math.min(108 / box.w, 70 / box.h);
  const x = (n) => Number((60 + (n - box.x - box.w / 2) * scale).toFixed(2));
  const y = (n) => Number((41 + (n - box.y - box.h / 2) * scale).toFixed(2));
  function center(node) {
    const p = absolute(node);
    return [x(p.x + node.w / 2), y(p.y + node.h / 2)];
  }
  const frames = scene.frames.filter((f) => f.node).map((f) => {
    const p = absolute(f);
    return `<rect class="${esc(f.node.color || "gold")}" x="${x(p.x)}" y="${y(p.y)}" width="${(f.w * scale).toFixed(2)}" height="${(f.h * scale).toFixed(2)}" rx="1.6"/>`;
  });
  const wires = scene.edges.map(({ a, b, kind }) => {
    const [ax, ay] = center(a), [bx, by] = center(b);
    return `<path d="M${ax} ${ay} L${bx} ${by}"${kind === "shared" ? ' stroke-dasharray="2 2"' : ""}/>`;
  });
  const radius = Math.max(1.3, Math.min(4, 38 * scale)).toFixed(2);
  const dots = [...scene.actors, ...scene.shared].map((t) => {
    const [cx, cy] = center(t);
    return `<circle class="${esc(t.group.node?.color || "gold")}" cx="${cx}" cy="${cy}" r="${radius}"${t.shared ? ' fill-opacity="0.35"' : ""}/>`;
  });
  const summary = [s.name, count(s.teams.length, "group"), count(s.people.length, "agent"), count(s.relations.length, "relationship")].filter(Boolean).join(", ");
  return `<svg class="society-preview" viewBox="0 0 120 82" role="img" aria-label="${esc(summary)}">${frames.join("")}${wires.join("")}${dots.join("")}</svg>`;
}
