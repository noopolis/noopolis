// The hierarchy engine's live adapter: agents away from their node walk across the graph.
import type { Society } from "@noopolis/model";
import { graphLocator, type GraphNode } from "../../../shared/layout/live-anchors.ts";
import { liveLayer, type LiveLayer } from "../../../shared/view/live-layer.ts";
import { atSeat } from "../../../shared/layout/live-pose.ts";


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
      const sprites = poses.flatMap((pose) => (!atSeat(pose) && !pose.offstage && pose.at ? [{ pose, at: pose.at, alpha: 1 }] : []));
      layer.paint({ w, h, project: ([x, , y]) => ({ x, y, depth: y }), size: Math.max(20, Math.min(30, 24 * Math.sqrt(state.zoom))) }, sprites);
    },
    dispose: layer.dispose,
  };
}
