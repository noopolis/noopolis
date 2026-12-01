// The world's layout layer: while three.js and the engine load, a 2D canvas over the world space draws the
// ground and each building's box from the typed layout, in the calm skeleton tones of the shell. The engine
// removes it when it draws its first frame.
import type { Society } from "@noopolis/model";
import { layoutPreviewTones } from "../../ui/index.ts";
import { worldPreview, type PreviewTone } from "../../worlds/contract/index.ts";

const tones: Record<PreviewTone, string> = layoutPreviewTones;

export interface WorldPreview { dispose(): void }

/** Draws the preview into `space` on the next frames, after the shell has painted. */
export function showWorldPreview(space: HTMLElement, project: Society, drawn: () => void): WorldPreview {
  const canvas = document.createElement("canvas");
  canvas.className = "world-preview";
  canvas.setAttribute("aria-hidden", "true");
  space.prepend(canvas);
  let frame = requestAnimationFrame(() => {
    // One more frame, so the chrome reaches the screen before the layout is built.
    frame = requestAnimationFrame(() => {
      const width = space.clientWidth, height = space.clientHeight, ratio = Math.min(2, devicePixelRatio || 1);
      const context = canvas.getContext("2d");
      if (!context || !width || !height) return;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.scale(ratio, ratio);
      for (const shape of worldPreview(project, width, height)) {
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
    dispose() {
      cancelAnimationFrame(frame);
      canvas.remove();
    },
  };
}
