// The canvas wires: one SVG path and arrow tip per tie, routed around nodes, with the tie's label beside it.
import { port, type CanvasEdge, type CanvasScene, type Point } from "@noopolis/model";
import type { PendingPort, ProjectView } from "../shared/index.ts";
import { labelPosition, reserveRoute, roundedPath, wireObstacles, wireRoute, type Box, type Segment } from "./wire-routing.ts";

const NS = "http://www.w3.org/2000/svg";
function shape(svg: Element, tag: string, cls: string): SVGElement {
  const el = document.createElementNS(NS, tag);
  el.setAttribute("class", cls);
  svg.append(el);
  return el;
}
const xy = (p: Point): string => p.x + " " + p.y;
function arrow(points: Point[]): string {
  const a = points.at(-2),
    b = points.at(-1);
  if (!a || !b) return "";
  const angle = Math.atan2(b.y - a.y, b.x - a.x),
    gap = Math.min(10, Math.hypot(b.x - a.x, b.y - a.y) / 2);
  const q = { x: b.x - gap * Math.cos(angle), y: b.y - gap * Math.sin(angle) };
  const back = (dir: number): number[] => [q.x - 6 * Math.cos(angle + dir * 0.52), q.y - 6 * Math.sin(angle + dir * 0.52)];
  return `M${back(-1).join(" ")} L${xy(q)} L${back(1).join(" ")}`;
}

interface Mark { edge: CanvasEdge; lane: number; line: SVGElement; tip: SVGElement; label: HTMLElement | undefined; width: number; height: number }

export interface Wires {
  draw(): void;
  draft(origin: PendingPort | null, end?: Point): void;
}

export function drawEdges(root: Element, scene: CanvasScene, u: Pick<ProjectView, "selected">): Wires {
  const svg = root.querySelector(".wires");
  if (!svg) throw Error("The canvas has no wire layer.");
  const labels = new Map([...root.querySelectorAll<HTMLElement>(".wire-label")].map((el) => [el.dataset["id"], el]));
  const pairs = new Map<string, number>();
  const marks = scene.edges.map((edge): Mark => {
    const key = edge.a.id + "/" + edge.b.id,
      lane = pairs.get(key) || 0;
    pairs.set(key, lane + 1);
    const active = [edge.a.id, edge.b.id].includes(u.selected ?? "");
    const cls = edge.kind || (active ? "active" : "tie");
    const line = shape(svg, "path", "wire " + cls);
    line.dataset["from"] = edge.a.id;
    line.dataset["to"] = edge.b.id;
    if (edge.overlap)
      shape(line, "title", "").textContent = edge.overlap + (edge.overlap === 1 ? " shared member" : " shared members");
    if (edge.rel) line.dataset["relation"] = edge.rel.id;
    const label = edge.rel ? labels.get(edge.rel.id) : undefined;
    return { edge, lane, line, tip: shape(svg, "path", "tip " + cls), label, width: 0, height: 0 };
  });
  const preview = shape(svg, "path", "wire preview");
  return {
    draw() {
      const obstacles = wireObstacles(scene),
        used: Segment[] = [],
        taken: Box[] = [];
      for (const m of marks)
        if (m.label) {
          m.width = m.label.offsetWidth;
          m.height = m.label.offsetHeight;
        }
      for (const m of marks) {
        const active = [m.edge.a.id, m.edge.b.id].includes(u.selected ?? "");
        if (!m.edge.kind) {
          m.line.classList.toggle("active", active);
          m.tip.classList.toggle("active", active);
        }
        const points = wireRoute(m.edge, obstacles, used, m.lane);
        reserveRoute(points, used);
        m.line.setAttribute("d", roundedPath(points));
        if (!m.edge.overlap) m.tip.setAttribute("d", arrow(points));
        if (m.label) {
          const p = labelPosition(points, m.width, m.height, obstacles.blocks, taken);
          m.label.style.left = p.x + "px";
          m.label.style.top = p.y + "px";
          m.label.dataset["direction"] = p.direction;
          m.label.classList.toggle("active", active);
        }
      }
    },
    draft(origin, b) {
      const box = origin && scene.byId.get(origin.id);
      if (!origin || !b || !box) {
        preview.removeAttribute("d");
        return;
      }
      const flank = origin.flank === "left" || origin.flank === "right" ? origin.flank : undefined;
      const a = port(box, origin.side, flank);
      const bend = Math.max(45, Math.abs(b.x - a.x) * 0.5) * (origin.flank === "right" ? 1 : -1);
      preview.setAttribute("d", `M${xy(a)} C${a.x + bend} ${a.y},${b.x - bend} ${b.y},${xy(b)}`);
    },
  };
}
