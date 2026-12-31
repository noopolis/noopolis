// A street view's repaints: at most one queued at a time, run on the next animation frame. A frame the camera draws
// itself (a flight, a tour, a drag) comes again next frame while it moves, so a repaint that frame queues (tiles still
// building or crossfading) waits a frame for it instead of drawing first and leaving the camera to draw again: one
// paint a frame, never two. Once the camera stops drawing, the waiting repaint runs a frame later.
export class StreetRepaint {
  private id = 0;
  private waiting = false;
  private readonly request: (run: () => void) => number;
  private readonly cancelFrame: (id: number) => void;
  private readonly run: () => void;

  constructor(run: () => void, request = (next: () => void) => requestAnimationFrame(next), cancelFrame = (id: number) => cancelAnimationFrame(id)) {
    [this.run, this.request, this.cancelFrame] = [run, request, cancelFrame];
  }

  // `urgent` (the camera moved) draws on the next frame, never waiting.
  queue(urgent = false): void {
    if (urgent) this.waiting = false;
    if (!this.id) this.id = this.request(this.fire);
  }

  // The camera has just drawn a frame: whatever that frame queued waits a frame for the camera's next one.
  drawn(): void {
    this.waiting = this.id !== 0;
  }

  cancel(): void {
    if (this.id) this.cancelFrame(this.id);
    this.id = 0;
    this.waiting = false;
  }

  private readonly fire = (): void => {
    this.id = 0;
    if (this.waiting) {
      this.waiting = false;
      this.id = this.request(this.fire);
      return;
    }
    this.run();
  };
}

/** A graphics card that comes back has an empty canvas. A paused city asks for no picture by itself, so this asks for a
 *  whole one, until `signal` ends it. */
export const redrawWhenRestored = (canvas: Pick<EventTarget, "addEventListener">, redraw: () => void, signal: AbortSignal): void =>
  canvas.addEventListener("webglcontextrestored", redraw, { signal });
