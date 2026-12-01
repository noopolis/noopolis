// The world's first layer: a flat preview of the typed layout (the ground and each owner's box), framed by the
// skin's own camera, that the page draws while three.js and the engine are still loading. DOM-free and cheap:
// the street layout without furniture, projected through the same axis camera the engines use.
import { sceneLayout, type Society } from "@noopolis/model";
import { streetSceneModel } from "../engines/street/layout/street-paths-context.ts";
import { sceneCamera, type Point } from "../shared/layout/scene-camera.ts";
import { skins } from "./skins.ts";

export type PreviewTone = "ground" | "footprint" | "mass" | "roof";
export interface PreviewShape { tone: PreviewTone; points: { x: number; y: number }[] }

type Flat = { x: number; y: number };
const cross = (o: Flat, a: Flat, b: Flat): number => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

// The convex outline of a box's projected corners (monotone chain).
function hull(points: Flat[]): Flat[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (list: Flat[]): Flat[] => {
    const out: Flat[] = [];
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2] as Flat, out[out.length - 1] as Flat, p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(sorted), ...half([...sorted].reverse())];
}

/** The preview shapes of a project's world in a canvas of `width` by `height` CSS pixels, back to front.
 *  Empty when the skin has no street layout: the page then shows the ground skeleton alone. */
export function worldPreview(project: Society, width: number, height: number): PreviewShape[] {
  const build = streetSceneModel(sceneLayout(project));
  if (!build || width < 1 || height < 1) return [];
  const scene = build(project, false, false);
  const pose = skins.resolve(project).camera(project);
  const camera = sceneCamera(scene.bounds, scene.height,
    { yaw: pose.yaw, tilt: pose.tilt, zoom: 1, orbitPan: { x: 0, y: 0 }, orthographic: pose.orthographic }, width, height);
  const [l = 0, r = 0, b = 0, t = 0] = scene.bounds;
  const flat = (points: Point[]): Flat[] => points.map((p) => camera.project(p)).map(({ x, y }) => ({ x, y }));
  const shapes: { depth: number; shape: PreviewShape }[] = [];
  shapes.push({ depth: -Infinity, shape: { tone: "ground", points: flat([[l, 0, b], [r, 0, b], [r, 0, t], [l, 0, t]]) } });
  for (const { min, max } of scene.mesh.owners.values()) {
    const [x0 = 0, y0 = 0, z0 = 0] = min, [x1 = 0, y1 = 0, z1 = 0] = max;
    // The whole map's owners (ground, districts) are the ground itself.
    if ((x1 - x0) * (z1 - z0) > (r - l) * (t - b) * 0.25) continue;
    const depth = -camera.project([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2]).depth;
    const top: Point[] = [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]];
    if (y1 - y0 < 0.4) {
      shapes.push({ depth, shape: { tone: "footprint", points: flat(top) } });
      continue;
    }
    const corners: Point[] = [...top, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]];
    shapes.push({ depth, shape: { tone: "mass", points: hull(flat(corners)) } });
    shapes.push({ depth, shape: { tone: "roof", points: flat(top) } });
  }
  return shapes.sort((a, c) => a.depth - c.depth).map(({ shape }) => shape);
}
