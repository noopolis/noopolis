import { describe, expect, it } from "vitest";
import { redrawWhenRestored, StreetRepaint } from "./street-repaint.ts";

// Animation frames by hand: each `tick` runs the callbacks queued before it, in order.
function frames() {
  let next = 1, queued = new Map<number, () => void>();
  return {
    request: (run: () => void) => { queued.set(next, run); return next++; },
    cancel: (id: number) => void queued.delete(id),
    tick: () => { const now = queued; queued = new Map(); for (const run of now.values()) run(); },
  };
}

describe("StreetRepaint", () => {
  it("paints once a frame while the camera draws every frame and the tiles keep asking for more", () => {
    const clock = frames();
    let paints = 0, pending = true;
    const repaint = new StreetRepaint(() => { paints++; if (pending) repaint.queue(); }, clock.request, clock.cancel);
    // The camera's own frame, as a flight draws it: paint, which queues again while tiles are pending.
    const cameraFrame = (): void => { repaint.cancel(); paints++; if (pending) repaint.queue(); repaint.drawn(); };
    cameraFrame();
    for (let frame = 0; frame < 20; frame++) {
      clock.tick();
      cameraFrame();
    }
    expect(paints).toBe(21);
    // The camera stops: the waiting repaint still comes, a frame later.
    pending = false;
    const before = paints;
    clock.tick();
    clock.tick();
    expect(paints).toBe(before + 1);
  });

  it("draws a camera move on the next frame even after a camera frame queued a repaint", () => {
    const clock = frames();
    let paints = 0;
    const repaint = new StreetRepaint(() => paints++, clock.request, clock.cancel);
    repaint.queue();
    repaint.drawn();
    repaint.queue(true);
    clock.tick();
    expect(paints).toBe(1);
  });
});

describe("redrawWhenRestored", () => {
  it("draws a paused city once in the next frame after its card is back, and nothing once the view is gone", () => {
    const clock = frames(), canvas = new EventTarget(), life = new AbortController();
    let paints = 0;
    const repaint = new StreetRepaint(() => { paints++; }, clock.request, clock.cancel);
    redrawWhenRestored(canvas, () => repaint.queue(true), life.signal);
    canvas.dispatchEvent(new Event("webglcontextlost"));
    clock.tick();
    expect(paints).toBe(0); // There is nothing to draw on yet.
    canvas.dispatchEvent(new Event("webglcontextrestored"));
    expect(paints).toBe(0); // Whoever else listens sets its own things up first.
    for (let i = 0; i < 5; i++) clock.tick();
    expect(paints).toBe(1);
    life.abort();
    canvas.dispatchEvent(new Event("webglcontextrestored"));
    clock.tick();
    expect(paints).toBe(1);
  });
});
