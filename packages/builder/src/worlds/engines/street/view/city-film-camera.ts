// The tour film's own camera for its aerial shots: the eye in the sky moved by hand, as a crane or a drone moves. It
// flies from wherever the view is to a pose (a point, how much ground the shot spans, the turn and the tilt) on one
// eased curve, rising over a long way so the city passes below instead of sliding sideways, and once there it drifts:
// a slow turn and a slow push, so a held shot still breathes. A cut puts it there at once (the film hides the cut).
import type { Point } from "../../../shared/layout/index.ts";
import type { StreetUi } from "./street-view-types.ts";

export interface AerialPose { at: Point; span: number; yaw: number; tilt: number }
/** The slow motion of a held shot, per second: a turn in radians and a push (below 1 nears, above 1 pulls away). */
export interface Drift { yaw: number; zoom: number }

export interface FilmCameraDeps {
  ui: StreetUi;
  /** The view's zoom that frames a pose. */
  zoomFor(pose: AerialPose): number;
  draw(): void;
  signal: AbortSignal;
}
export interface FilmCamera {
  fly(to: AerialPose, ms: number, drift?: Drift): void;
  cut(to: AerialPose, drift?: Drift): void;
  stop(): void;
  /** True while it flies to a pose. */
  readonly flying: boolean;
}

const easeInOut = (t: number): number => (t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const turn = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));

export function filmCamera({ ui, zoomFor, draw, signal }: FilmCameraDeps): FilmCamera {
  let frame = 0, flight: { start: number; ms: number; from: AerialPose & { zoom: number }; to: AerialPose & { zoom: number }; arc: number } | null = null;
  let drift: Drift | undefined, last = 0;
  const now = (): AerialPose & { zoom: number } => ({ at: [...(ui.cityAnchor ?? [0, 0, 0])], span: 0, yaw: ui.yaw, tilt: ui.tilt, zoom: ui.zoom });
  function place(p: { at: Point; yaw: number; tilt: number; zoom: number }): void {
    ui.cityAnchor = [p.at[0] ?? 0, p.at[1] ?? 0, p.at[2] ?? 0];
    ui.yaw = p.yaw;
    ui.tilt = p.tilt;
    ui.zoom = p.zoom;
    ui.orbitPan = { x: 0, y: 0 };
  }
  function tick(time: number): void {
    frame = 0;
    const dt = last ? Math.min(.1, (time - last) / 1000) : 0;
    last = time;
    if (flight) {
      const t = Math.min(1, Math.max(0, (time - flight.start) / flight.ms)), k = easeInOut(t), { from, to, arc } = flight;
      const mix = (a: number, b: number): number => a + (b - a) * k;
      // Zoom moves on a log scale and dips by `arc` halfway: up over the roofs and down again.
      const zoom = Math.exp(mix(Math.log(from.zoom), Math.log(to.zoom)) - arc * 4 * k * (1 - k));
      place({ at: [mix(from.at[0] ?? 0, to.at[0] ?? 0), mix(from.at[1] ?? 0, to.at[1] ?? 0), mix(from.at[2] ?? 0, to.at[2] ?? 0)],
        yaw: from.yaw + turn(from.yaw, to.yaw) * k, tilt: mix(from.tilt, to.tilt), zoom });
      if (t === 1) flight = null;
    } else if (drift && dt) {
      ui.yaw += drift.yaw * dt;
      ui.zoom *= drift.zoom ** dt;
    }
    draw();
    if (flight || drift) frame = requestAnimationFrame(tick);
  }
  function run(): void {
    cancelAnimationFrame(frame);
    last = 0;
    frame = requestAnimationFrame(tick);
  }
  function stop(): void {
    cancelAnimationFrame(frame);
    frame = 0;
    flight = null;
    drift = undefined;
  }
  signal.addEventListener("abort", stop, { once: true });
  return {
    fly(to, ms, next) {
      const from = now(), zoom = zoomFor(to);
      // Across more ground than the shot spans, the flight rises: the farther, the higher, never above twice as high.
      const far = Math.hypot((to.at[0] ?? 0) - (from.at[0] ?? 0), (to.at[2] ?? 0) - (from.at[2] ?? 0));
      const arc = Math.min(Math.log(2), Math.max(0, Math.log(far / Math.max(1e-6, to.span)) * .35));
      flight = ms > 0 ? { start: performance.now(), ms, from, to: { ...to, zoom }, arc } : null;
      if (!flight) place({ ...to, zoom });
      drift = next;
      run();
    },
    cut(to, next) {
      flight = null;
      place({ ...to, zoom: zoomFor(to) });
      drift = next;
      run();
    },
    stop,
    get flying() { return !!flight; },
  };
}
