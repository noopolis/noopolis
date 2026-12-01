// The world's layout layer: while three.js and the engine load, a 2D canvas over the world space draws the
// ground and each building's box from the typed layout, in the calm skeleton tones of the shell. The engine
// removes it when it draws its first frame.
import type { Society } from "@noopolis/model";
import { layoutPreviewTones } from "../../ui/index.ts";
import { skins, worldPreview, type PreviewPose, type PreviewTone } from "../../worlds/contract/index.ts";
import type { ProjectView } from "../shared/index.ts";

const tones: Record<PreviewTone, string> = layoutPreviewTones;

export interface WorldPreview {
  // The engine has drawn: remember the height it framed this layout by, for the next visit's preview.
  engineDrawn(pane: HTMLElement): void;
  dispose(): void;
}

// The drawn scene's framing height per project, keyed by the layout's own height (the drawn one adds roof signs,
// which need the browser's fonts), so a second visit's preview frames exactly as the engine will.
const heightsKey = "noopolis.frame-heights", keptHeights = 40;
type Heights = Record<string, [layout: number, drawn: number]>;
function readHeights(): Heights {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(heightsKey) ?? "{}");
    return typeof value === "object" && value !== null ? Object.fromEntries(Object.entries(value).filter((entry): entry is [string, [number, number]] =>
      Array.isArray(entry[1]) && entry[1].length === 2 && entry[1].every((n) => typeof n === "number"))) : {};
  } catch { return {}; }
}
function rememberHeight(id: string, layout: number, drawn: number): void {
  const heights = readHeights();
  if (heights[id]?.[0] === layout && heights[id]?.[1] === drawn) return;
  delete heights[id];
  const kept = Object.entries(heights).slice(-(keptHeights - 1));
  try { localStorage.setItem(heightsKey, JSON.stringify(Object.fromEntries([...kept, [id, [layout, drawn]]]))); }
  catch { /* storage full or blocked: the next preview frames by the layout's height */ }
}

const isPoint = (value: unknown): value is [number, number, number] =>
  Array.isArray(value) && value.length === 3 && value.every((n) => typeof n === "number");

/** The camera pose the street view reads from the pane's view state, with the skin's home where it has none. */
export function previewPose(ui: ProjectView, project: Society): PreviewPose {
  const home = skins.resolve(project).camera(project), anchor = ui["cityAnchor"];
  return { yaw: ui.yaw ?? home.yaw, tilt: ui.tilt ?? home.tilt, zoom: ui.zoom ?? 1, orbitPan: ui.orbitPan ?? { x: 0, y: 0 },
    orthographic: ui.orthographic ?? home.orthographic, cityPlan: ui["cityPlan"] === true, cityAnchor: isPoint(anchor) ? anchor : null };
}

/** Draws the preview into `space` on the next frames, after the shell has painted, through the camera the engine
 *  will open with, and stamps that camera on the pane (`data-camera`) as the street view does when it draws. */
export function showWorldPreview(space: HTMLElement, project: Society, pose: PreviewPose | null, drawn: () => void): WorldPreview {
  const canvas = document.createElement("canvas");
  canvas.className = "world-preview";
  canvas.setAttribute("aria-hidden", "true");
  space.prepend(canvas);
  let drawing: ReturnType<typeof worldPreview> = null;
  let frame = requestAnimationFrame(() => {
    // One more frame, so the chrome reaches the screen before the layout is built.
    frame = requestAnimationFrame(() => {
      const width = space.clientWidth, height = space.clientHeight, ratio = Math.min(2, devicePixelRatio || 1);
      const context = canvas.getContext("2d");
      if (!context || !width || !height) return;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.scale(ratio, ratio);
      const known = readHeights()[project.id];
      drawing = pose && worldPreview(project, pose, width, height, (layout) => known?.[0] === layout ? known[1] : undefined);
      if (drawing && space.parentElement) space.parentElement.dataset["camera"] = drawing.camera;
      for (const shape of drawing?.shapes ?? []) {
        const [first, ...rest] = shape.points;
        if (!first) continue;
        context.beginPath();
        context.moveTo(first.x, first.y);
        for (const p of rest) context.lineTo(p.x, p.y);
        context.closePath();
        context.fillStyle = tones[shape.tone];
        context.fill();
      }
      drawn();
    });
  });
  return {
    engineDrawn(pane) {
      const drawn = Number(pane.dataset["frameHeight"]);
      if (drawing && Number.isFinite(drawn) && drawn > 0) rememberHeight(project.id, drawing.height, drawn);
    },
    dispose() {
      cancelAnimationFrame(frame);
      canvas.remove();
    },
  };
}
