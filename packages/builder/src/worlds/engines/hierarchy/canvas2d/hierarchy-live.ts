// The hierarchy engine's live adapter: agents away from their node walk across the graph.
import type { Society } from "@noopolis/model";
import { graphLocator } from "../../../shared/canvas2d/live-anchors.js";
import { liveLayer } from "../../../shared/canvas2d/live-layer.js";
import { atSeat, type LiveLayer } from "../../../shared/canvas2d/live-pose.ts";

interface GraphNode { id: string }

export function graphLive(canvas: HTMLCanvasElement, project: Society) {
  const layer: LiveLayer = liveLayer(canvas, project);
  return {
    set: layer.set,
    paint(state: { zoom: number }, visible: readonly GraphNode[], ownerId: string, elements: Iterable<[string, Element]>) {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      const poses = layer.poses(graphLocator(project, visible, ownerId));
      const away = new Set(poses.filter((pose) => !atSeat(pose)).map((pose) => pose.id));
      for (const [id, el] of elements) el.classList.toggle("live-away", away.has(id));
      if (!layer.frame) return;
      const sprites = poses.filter((pose) => !atSeat(pose) && !pose.offstage).map((pose) => ({ pose, at: pose.at, alpha: 1 }));
      layer.paint({ w, h, project: ([x, , y]) => ({ x, y, depth: y }), size: Math.max(20, Math.min(30, 24 * Math.sqrt(state.zoom))) }, sprites);
    },
    dispose: layer.dispose,
  };
}
