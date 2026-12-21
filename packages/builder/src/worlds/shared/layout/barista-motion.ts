// Service choreography in metres. X runs towards the till, Z across the bar.
// Tool paths drive the wrists. Feet move one at a time between planted poses.
import { fixtureContact } from "./interior-kit.ts";
import { BAR, STAFF_TO_COUNTER } from "./plan-furnish-cafe.ts";
import type { Point3 as V } from "./interior-types.ts";

export interface Brew { time: number; trial: boolean; blend: number }
export interface BaristaFrame extends Brew { origin: V; front: number }
export const brewDuration = 44;
const base = BAR.work, depth = STAFF_TO_COUNTER;
export const outlet = fixtureContact("espresso", "left", [BAR.machine, base, depth - .02], -Math.PI / 2)!;
const [gx, gy, gz] = outlet;
const wand: V = [BAR.machine + .36, base + .116, depth - .237];
const dose: V = [BAR.grinder, base + .143, depth - .098];
const mat: V = [-1.25, base + .017, .51];
const pass: V = [BAR.pass, base, depth - .21];

type Key = readonly [number, V];
const ease = (u: number): number => u * u * (3 - 2 * u);
const ramp = (t: number, a: number, b: number): number => ease(Math.min(1, Math.max(0, (t - a) / (b - a))));
const mixBar = (a: V, b: V, t: number): V => t === 1 ? b : t === 0 ? a :
  [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const plusBar = ([x, y, z]: V, dx: number, dy: number, dz: number): V => [x + dx, y + dy, z + dz];

function path(t: number, ...keys: Key[]): V {
  let [start, p] = keys[0]!;
  for (const [end, q] of keys) {
    if (t <= start) return p;
    if (t < end) return mixBar(p, q, ramp(t, start, end));
    start = end;
    p = q;
  }
  return p;
}

// A two-link inverse kinematics solution. The pole chooses the bending plane.
export function hinge(a: V, b: V, length: number, pole: V): V {
  const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], d2 = x * x + y * y + z * z;
  const along = (pole[0] * x + pole[1] * y + pole[2] * z) / (d2 || 1);
  const u = pole[0] - x * along, v = pole[1] - y * along, w = pole[2] - z * along;
  const k = Math.sqrt(Math.max(0, length * length - d2 / 4)) / (Math.hypot(u, v, w) || 1);
  return plusBar(mixBar(a, b, .5), k * u, k * v, k * w);
}

const home = -.78;
function stance(t: number, trial: boolean, blend: number) {
  const marks: [number, number][] = [[0, home], [1.6, -1.08], [10, -1.08], [12.4, -.63], [19, -.63], [22, -.31],
    [26, -.31], [29, -.14], [34, -.14], [37, trial ? -.14 : .44], [39, trial ? -.14 : .44], [brewDuration, home]];
  let x = home, swing = 0, stride = 0;
  for (let i = 1; i < marks.length; i++) {
    const [start, a] = marks[i - 1]!, [end, b] = marks[i]!;
    if (t < start) break;
    if (t >= end) { x = b; continue; }
    if (a === b) break;
    const steps = Math.ceil(Math.abs(b - a) / .27), phase = (t - start) / (end - start) * steps;
    const beat = Math.floor(phase), fraction = phase - beat;
    stride = (b - a) / steps;
    x = a + (beat + ease(fraction)) * stride;
    swing = fraction;
    break;
  }
  const lead = Math.sign(stride), shift = Math.sin(2 * Math.PI * swing) * lead * -.035;
  const root: V = [home + (x - home + shift) * blend, .815 - .023 * Math.sin(swing * 2 * Math.PI) ** 2 * blend, .11];
  const foot = (side: number): V => {
    const u = Math.max(0, Math.min(1, 2 * swing - (side === lead ? 0 : 1)));
    return [home + (x - home + stride * (ease(u) - ease(swing))) * blend + side * .14,
    .091 + .095 * Math.sin(u * Math.PI) ** 2 * blend, .09 + side * .03];
  };
  return { root, foot };
}

export function brewPose({ time: t, trial, blend }: Brew) {
  const { root, foot } = stance(t, trial, blend);
  const yaw = path(t, [0, [0, 0, 0]], [2, [-.33, 0, 0]], [9, [-.16, 0, 0]], [12, [.25, 0, 0]],
    [18, [.04, 0, 0]], [24, [-.26, 0, 0]], [30, [.16, 0, 0]], [37, [trial ? 0 : .46, 0, 0]], [44, [0, 0, 0]])[0] * blend;
  const twist = -.7 * (1 - ramp(t, 12.15, 12.95) + ramp(t, 41.5, 42));
  const lock: V = [gx, gy + .045, gz];
  const basket = path(t, [0, mat], [1.4, [-1.25, 1.05, .49]], [2, dose], [6.9, dose],
    [7.6, [-1.25, 1.06, .5]], [8, mat], [10, mat], [10.6, [-1.25, 1.06, .47]],
    [11.5, [gx, 1.045, .47]], [11.95, [gx, 1.045, gz]], [12.15, lock], [42, lock],
    [42.3, [gx, 1.05, gz]], [42.7, [gx, 1.06, .47]], [43.6, [-1.25, 1.06, .47]], [44, mat]);
  const handle = plusBar(basket, .145 * Math.sin(twist), 0, -.145 * Math.cos(twist));
  const pressure = .068 * Math.sin(Math.PI * ramp(t, 8.25, 9.85)) ** 4;
  const dock: V = [-1.02, base, .493];
  const tamper = path(t, [0, dock], [7, dock], [7.7, [-1.02, 1.09, .49]],
    [8.25, [-1.25, 1.005, .51]], [9.85, [-1.25, 1.005, .51]], [10.3, [-1.02, 1.09, .49]], [11, dock]);
  const tamp = plusBar(tamper, 0, -pressure, 0);
  const rest: V = [-.07, base, .55], milk: V = [wand[0], base + .018, wand[2]];
  const pour = ramp(t, 29, 30) * (1 - ramp(t, 33, 34));
  const jug = path(t, [0, rest], [22, rest], [23.8, [-.3, base, .49]], [25, milk],
    [27.2, milk], [28, [-.31, base, .465]], [29, [.025, 1.16, .49]], [34, [.025, 1.16, .49]], [35, rest]);
  const pitcher = plusBar(jug, .018 * Math.sin(6 * t) * pour, -.015 * Math.sin(t * 4) ** 2 * ramp(t, 25, 26) * (1 - ramp(t, 26, 27)), 0);
  const angle = pour * .98;
  const jugGrip = plusBar(pitcher, .06 * Math.cos(angle) - .065 * Math.sin(angle), .06 * Math.sin(angle) + .065 * Math.cos(angle), 0);
  const pulled: V = [gx, base + .084, gz];
  const cup = path(t, [0, pulled], [25, pulled], [26, [gx, 1, .46]], [28, [-.126, 1.02, .47]], [34, [-.126, 1.02, .47]],
    ...(trial ? [[36, [-.14, 1.39, .33]], [38, [-.14, 1.39, .33]], [39.5, [gx, 1.01, .46]], [40.5, pulled]] as Key[]
      : [[36, [.56, 1.03, .5]], [36.9, pass]] as Key[]));
  const sample = trial ? ramp(t, 35, 36) * (1 - ramp(t, 38, 39)) : 0;
  const bread = path(trial ? 0 : t, [0, [.96, 1.11, .662]], [37.5, [.96, 1.11, .662]], [38.2, [.96, 1.11, .43]],
    [39, [.79, 1.03, .47]], [39.6, [.79, base, .6]]);
  const right = path(t, [0, [-1, 1.04, .34]], [1.2, handle], [13, handle], [14, [-.86, 1.15, .42]],
    [16, [-.84, 1.01, .36]], [24, [-.61, 1.02, .37]], [25, plusBar(cup, -.052, .05, 0)],
    [trial ? 40.5 : 37, plusBar(cup, -.052, .05, 0)],
    ...(trial ? [] : [[39, [.12, 1, .31]]] as Key[]), [41.5, handle], [43.64, handle], [44, [-1, 1.04, .34]]);
  const adjust = trial ? .055 * Math.sin(4 * t) * ramp(t, 2, 3) * (1 - ramp(t, 5, 6)) : 0;
  const left = path(t, [0, [-.56, 1.05, .37]], [2.4, [-1.21, 1.2, .62]], [5.8, [-1.21 + adjust, 1.2, .62]],
    [7, plusBar(tamp, 0, .065, 0)], [11, plusBar(tamp, 0, .065, 0)], [12, [-.38, 1.12, .42]],
    [13.5, [gx, 1.306, .58]], [14, [gx, 1.306, .58]], [15, [-.35, 1.09, .4]], [21, [-.16, 1.03, .37]],
    [22, jugGrip], [35, jugGrip],
    ...(trial ? [[39, [.08, 1.15, .35]]] as Key[] : [[37.5, plusBar(bread, 0, .055, 0)], [39.6, plusBar(bread, 0, .055, 0)]] as Key[]),
    [41, [trial ? -.23 : .23, 1.12, .3]], [44, [-.56, 1.05, .37]]);
  return {
    root, foot, yaw, right: mixBar([-1, 1.04, .34], right, blend), left: mixBar([-.56, 1.05, .37], left, blend),
    basket: mixBar(mat, basket, blend), twist: -.7 + (twist + .7) * blend, tamp: mixBar(dock, tamp, blend),
    cup: mixBar(pulled, cup, blend), pitcher: mixBar(rest, pitcher, blend), pour: pour * blend,
    bread, sample: sample * blend, adjust: adjust * blend,
  };
}
