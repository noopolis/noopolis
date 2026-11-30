// @ts-nocheck
const ease = (t) => t * t * (3 - 2 * t);

// Rebase the displayed view onto the destination's pivot without moving it
// on screen. The same pose can follow a free flight or the stairs animation.
export function framingPose(state, from, to, baseFit, offsetX = 0, offsetY = 0) {
  const at = from.project(to.center);
  const dx = at.x + offsetX - to.w / 2, dy = at.y + offsetY - to.h / 2;
  const yaw = state.yaw, tilt = state.tilt;
  const angle = Math.atan2(-from.right[2], from.right[0]) - yaw;
  const yawOffset = Math.atan2(Math.sin(angle), Math.cos(angle));
  const tiltOffset = Math.asin(from.front[1]) - tilt;
  const initialZoom = from.scale / baseFit, finalZoom = to.fit / baseFit;
  return t => {
    state.yaw = yaw + yawOffset * (1 - t);
    state.tilt = tilt + tiltOffset * (1 - t);
    state.zoom = t === 1 ? finalZoom : initialZoom * (finalZoom / initialZoom) ** t;
    state.orbitPan = { x: dx * (1 - t), y: dy * (1 - t) };
  };
}

export function cameraFlight(signal) {
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0, arrive;

  function cancel() {
    cancelAnimationFrame(frame);
    frame = 0;
    arrive = null;
  }
  function start(pose, done) {
    cancel();
    const began = performance.now();
    arrive = () => {
      cancel();
      pose(1);
      done?.();
    };
    if (motion.matches) return arrive();
    function tick(now) {
      const t = Math.max(0, (now - began) / 640);
      if (t >= 1) return arrive();
      frame = requestAnimationFrame(tick);
      pose(ease(t));
    }
    tick(began);
  }
  motion.addEventListener("change", () => { if (motion.matches) arrive?.(); }, { signal });
  signal.addEventListener("abort", cancel, { once: true });
  return { start, cancel, get active() { return !!arrive; } };
}
