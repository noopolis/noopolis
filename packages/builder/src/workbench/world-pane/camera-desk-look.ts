// Asks a street view, once its place has finished opening, to stand at eye level and look at the room's front desk and a
// plant. Answers through `done` with whether the room had them; a place that never finishes opening is given up on.
const OPEN_DEPTH = 0.72, GIVE_UP_FRAMES = 600;

/** Starts the wait; the returned function stops it. */
export function lookAtDesk(pane: HTMLElement, placeId: string, done?: (seen: boolean) => void): () => void {
  let frame = 0, tries = 0;
  const poll = (): void => {
    frame = 0;
    if (pane.dataset["cutaway"] === placeId && Number(pane.dataset["cutDepth"]) > OPEN_DEPTH) {
      const ask: { seen?: boolean } = {};
      pane.dispatchEvent(new CustomEvent("noopolis-eye-view", { detail: ask }));
      done?.(!!ask.seen);
    } else if (++tries < GIVE_UP_FRAMES) frame = requestAnimationFrame(poll);
  };
  frame = requestAnimationFrame(poll);
  return () => cancelAnimationFrame(frame);
}

/** Takes the eye out of the room, back to the sky the view had, without leaving the place. */
export function leaveDesk(pane: HTMLElement): void {
  pane.dispatchEvent(new CustomEvent("noopolis-eye-view", { detail: { off: true } }));
}
