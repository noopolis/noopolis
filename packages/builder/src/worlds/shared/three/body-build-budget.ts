// A newly visible group can need many detailed body parts at once. Each finished part has its own cache.
// Keep the baked bodies visible while building those parts across paints. Stills and offline geometry queries
// run to completion. Only a cache miss inside a restartable build can yield.
const nextPaint = Symbol("continue body geometry on the next paint");
interface FrameWork { until?: number; deferred: boolean }
let frame: FrameWork | undefined;
let restartable = false;

export function paintWithBodyBudget(paint: () => void, redraw: () => void): void {
  if (frame) { paint(); return; }
  const work: FrameWork = { deferred: false };
  frame = work;
  try { paint(); }
  finally {
    frame = undefined;
    if (work.deferred) redraw();
  }
}

/** Try a group of shared parts. A missing part that exceeds this paint's slice leaves the baked figure in place. */
export function readyBodyGeometry<T>(build: () => T): T | undefined {
  if (!frame) return build();
  const previous = restartable;
  restartable = true;
  try { return build(); }
  catch (error) {
    if (error !== nextPaint) throw error;
    frame.deferred = true;
    return undefined;
  } finally { restartable = previous; }
}

export function startBodyPart(): void {
  if (!frame || !restartable) return;
  const now = performance.now();
  if (frame.until === undefined) frame.until = now + 4;
  else if (now >= frame.until) throw nextPaint;
}
