// A world drawn again after an edit (a new group, a building moved) mounts afresh, and a real city takes a moment to
// lay out. Its last picture stays over the pane with a quiet mark until the new world draws, so the city never blinks
// out. A WebGL canvas can be copied only in the task that drew it, so the copy draws once more first.
let held: { project: string; at: number; picture: HTMLCanvasElement } | null = null;
// The picture over the pane now, which an edit before the new world draws keeps for the one after it.
let shown: { project: string; picture: HTMLCanvasElement } | null = null;
// How long a held picture waits for the world that replaces it, in ms.
const HOLD_FOR = 4000;

/** Keeps the world's picture for the next mount of `project`, drawing it once more to copy it. */
export function holdView(canvas: HTMLCanvasElement, draw: () => void, project: string): void {
  held = null;
  try {
    draw();
    if (!canvas.width || !canvas.height) return;
    const picture = document.createElement("canvas");
    picture.width = canvas.width;
    picture.height = canvas.height;
    picture.getContext("2d")?.drawImage(canvas, 0, 0);
    held = { project, at: performance.now(), picture };
  } catch {
    held = null;
  }
}

/** Keeps the picture shown now, if any, for the next mount: the world it waited for is replaced before it drew. */
export function holdShownView(): void {
  held = shown && { ...shown, at: performance.now() };
}

/** Shows the picture kept for `project` over `surface`; returns what takes it away. */
export function showHeldView(surface: HTMLElement, project: string): () => void {
  const kept = held;
  held = null;
  if (!kept || kept.project !== project || performance.now() - kept.at > HOLD_FOR) return () => {};
  const cover = document.createElement("div");
  cover.className = "world-held";
  kept.picture.className = "world-held-picture";
  kept.picture.setAttribute("aria-hidden", "true");
  const mark = document.createElement("span");
  mark.className = "world-held-mark";
  mark.setAttribute("role", "status");
  mark.textContent = "Updating the world";
  cover.append(kept.picture, mark);
  surface.append(cover);
  const showing = shown = { project, picture: kept.picture };
  return () => {
    cover.remove();
    if (shown === showing) shown = null;
  };
}
