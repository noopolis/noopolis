import { dragOrbit } from "@noopolis/model";
import type { OrbitActions, OrbitUi } from "./orbit-actions.ts";

interface Point { x: number; y: number }
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const angle = (a: Point, b: Point) => Math.atan2(b.y - a.y, b.x - a.x);
const turn = (delta: number) => Math.atan2(Math.sin(delta), Math.cos(delta));
const slop = 4, pinchThreshold = .1;
const doubleTapMs = 280;

function pair(a: Point, b: Point) {
  return { a, b, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, span: distance(a, b), angle: angle(a, b) };
}

function intent(start: ReturnType<typeof pair>, now: ReturnType<typeof pair>, plan: boolean) {
  const dy = now.y - start.y, dx = now.x - start.x;
  const ay = now.a.y - start.a.y, by = now.b.y - start.b.y;
  const growth = Math.abs(now.span - start.span);
  const twist = Math.abs(turn(now.angle - start.angle));
  // Pointer events arrive one finger at a time. Never pitch on the first half of a pinch.
  if (!plan && ay * by > 0 && Math.min(Math.abs(ay), Math.abs(by)) >= slop &&
    Math.abs(dy) > 1.5 * Math.abs(dx) && growth < Math.abs(dy) && twist < .14) return "tilt";
  if (!plan && twist > .14 && twist * start.span > Math.max(12, growth * 1.5)) return "turn";
  if (growth >= slop || Math.abs(dx) >= slop || (plan && Math.abs(dy) >= slop)) return "zoom";
  return null;
}

/** Only the released map coasts. Integrate velocity by elapsed time, independent of display rate. */
function glide(pan: (dx: number, dy: number) => void, settled: () => void) {
  let frame = 0;
  function stop() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  }
  function start(vx: number, vy: number) {
    const speed = Math.hypot(vx, vy);
    if (speed < .12) return;
    const gain = Math.min(1, 1.2 / speed);
    let last = performance.now(), remaining = 1;
    function tick(time: number) {
      const dt = Math.max(0, time - last);
      last += dt;
      const next = remaining * Math.exp(-dt / 145);
      const travel = gain * 145 * (remaining - next);
      remaining = next;
      frame = next > .01 ? requestAnimationFrame(tick) : 0;
      pan(vx * travel, vy * travel);
      if (!frame) settled();
    }
    frame = requestAnimationFrame(tick);
  }
  return { start, stop, get active() { return !!frame; } };
}

export function bindOrbitTouch(space: HTMLElement, u: OrbitUi, actions: OrbitActions, signal: AbortSignal,
  local: (x: number, y: number) => Point, clampTilt: (value: number) => number) {
  const touches = new Map<number, Point>();
  let viewport: DOMRect | undefined;
  let origin: Point | undefined, previous: Point | undefined;
  let start: ReturnType<typeof pair> | undefined, last: typeof start;
  let mode: ReturnType<typeof intent> = null;
  let firstSample = true, turningZoom = false;
  let moved = false, quick = false, suppress = false;
  const history: (Point & { time: number })[] = [];
  let tap: { event: MouseEvent; point: Point; timer: ReturnType<typeof setTimeout>; select?(): void } | undefined;

  function pan(dx: number, dy: number) {
    actions.pan?.();
    u.orbitPan.x += dx;
    u.orbitPan.y += dy;
  }
  const settled = () => space.dispatchEvent(new Event("noopolis-orbit-settled"));
  const coast = glide((dx, dy) => { pan(dx, dy); actions.draw(); }, settled);
  function reset() {
    coast.stop();
    clearTimeout(tap?.timer);
    tap = undefined;
    touches.clear();
    space.classList.remove("dragging");
  }
  signal.addEventListener("abort", reset, { once: true });
  window.addEventListener("blur", reset, { signal });

  // Chrome can resize the map as its address bar moves. At phone widths the map
  // fits to width, so only the screen origin changes while the height animates.
  window.addEventListener("resize", () => {
    if (!touches.size || !viewport || actions.orbitOnly?.()) return;
    const before = viewport;
    viewport = space.getBoundingClientRect();
    if (before.width !== viewport.width) return;
    const offset = before.top - viewport.top + (before.height - viewport.height) / 2;
    if (!offset) return;
    u.orbitPan.y += offset;
    actions.draw();
  }, { signal, capture: true });

  function rebase(stamp: number) {
    const [a, b] = touches.values();
    origin = previous = a;
    start = last = a && b ? pair(a, b) : undefined;
    mode = null;
    firstSample = true;
    turningZoom = false;
    moved = false;
    history.length = 0;
    if (a && !b) history.push({ ...a, time: stamp });
  }

  function down(e: PointerEvent) {
    coast.stop();
    const p = { x: e.clientX, y: e.clientY };
    touches.set(e.pointerId, p);
    const multi = touches.size > 1;
    if (!multi) viewport = space.getBoundingClientRect();
    quick = !multi && onMap(e) && !!tap && distance(tap.point, p) < 30;
    suppress = multi || quick;
    if (tap) {
      clearTimeout(tap.timer);
      if (!quick) tap.select?.();
      tap = undefined;
    }
    rebase(e.timeStamp);
  }

  function two(a: Point, b: Point) {
    if (!start || !last) return;
    const now = pair(a, b);
    if (!mode) {
      // The leading finger of a fast parallel swipe can look like a twist.
      const wait = firstSample && Math.abs(now.y - start.y) > Math.abs(now.x - start.x);
      firstSample = false;
      if (wait) return;
      mode = intent(start, now, !!actions.panOnly?.());
      if (!mode) return;
      if (mode !== "zoom") actions.orbitStart?.(local(start.x, start.y));
    }
    if (mode === "zoom" || (mode === "turn" && actions.groundTurn && !actions.orbitOnly?.())) {
      let span = last.span;
      if (mode === "turn") {
        u.yaw += turn(now.angle - last.angle);
        // Ignore small span changes as the two pointer samples arrive separately.
        // Once the fingers also pinch, zoom only by their screen distance.
        if (!turningZoom) {
          const change = start.span && now.span ? Math.log2(now.span / start.span) : 0;
          turningZoom = Math.abs(change) >= pinchThreshold;
          // Count only the distance beyond the threshold, in either direction.
          span = turningZoom ? start.span * 2 ** (Math.sign(change) * pinchThreshold) : now.span;
        }
      }
      // Translate first, then scale about the translated point. Both updates precede the draw.
      if (!actions.orbitOnly?.()) pan(now.x - last.x, now.y - last.y);
      if (span && now.span && now.span !== span) {
        actions.zoom(u.zoom * (now.span / span - 1), local(now.x, now.y));
      } else actions.draw();
    } else {
      const dx = mode === "turn" ? turn(now.angle - last.angle) : 0;
      const dy = mode === "tilt" ? now.y - last.y : 0;
      if (!actions.look?.(-dx / .005, -dy)) {
        u.yaw += dx;
        u.tilt = clampTilt(u.tilt - dy * .005);
        actions.orbit?.();
      }
      actions.draw();
    }
    last = now;
  }

  function move(e: PointerEvent) {
    if (!touches.has(e.pointerId) || !previous || !origin) return;
    const p = { x: e.clientX, y: e.clientY };
    touches.set(e.pointerId, p);
    const [a, b] = touches.values();
    if (a && b) return two(a, b);
    if (!moved && distance(origin, p) < slop) return;
    if (!moved) {
      try { space.setPointerCapture(e.pointerId); } catch { /* already released */ }
      space.classList.add("dragging");
    }
    const dx = p.x - previous.x, dy = p.y - previous.y;
    suppress = true;
    if (quick) {
      actions.zoom(u.zoom * Math.expm1(dy * Math.LN2 / 120), local(origin.x, origin.y));
    } else {
      if (!actions.look?.(dx, dy)) {
        if (actions.orbitOnly?.()) {
          if (!moved) actions.orbitStart?.();
          dragOrbit(u, u, -dx, dy);
          u.tilt = clampTilt(u.tilt);
          actions.orbit?.();
        } else {
          pan(dx, dy);
          history.push({ ...p, time: e.timeStamp });
          while (history.length > 2 && history[0]!.time < e.timeStamp - 75) history.shift();
        }
      }
      actions.draw();
    }
    moved = true;
    previous = p;
  }

  function finish(e: PointerEvent) {
    if (!touches.delete(e.pointerId)) return;
    if (e.type !== "pointerup") suppress = true;
    else if (!touches.size && origin) {
      if (quick && !moved) actions.zoom(u.zoom, local(origin.x, origin.y));
      else if (moved) {
        const first = history[0], end = history.at(-1);
        if (first && end && e.timeStamp - end.time < 80) {
          // A delayed last sample must not set the speed of the whole flick.
          const samples = history.filter(p => p.time > first.time);
          const speed = (axis: keyof Point) => {
            const rates = samples.map(p => (p[axis] - first[axis]) / (p.time - first.time)).sort((a, b) => a - b);
            return rates[Math.floor(rates.length / 2)] ?? 0;
          };
          coast.start(speed("x"), speed("y"));
        }
      }
    }
    if (!touches.size && moved && !coast.active && e.type === "pointerup") settled();
    space.classList.remove("dragging");
    rebase(e.timeStamp);
  }

  function onMap(e: MouseEvent) {
    return (e.target === space || (e.target instanceof Element && e.target.tagName === "CANVAS")) &&
      !(e.target instanceof Element && e.target.closest("[data-orbit-id]"));
  }

  // Keep the original browser click. Only a map flight needs to wait for a second tap.
  function click(e: MouseEvent) {
    if (!e.detail || !("pointerType" in e) || e.pointerType !== "touch") return false;
    if (suppress) return true;
    if (onMap(e)) {
      tap = { event: e, point: { x: e.clientX, y: e.clientY }, timer: setTimeout(() => {
        const pending = tap;
        tap = undefined;
        pending?.select?.();
      }, doubleTapMs) };
    }
    return false;
  }
  function afterTap(event: MouseEvent, select: () => void) {
    if (tap?.event === event) tap.select = select;
    else select();
  }
  return { down, move, finish, click, afterTap, stop: coast.stop };
}
