// The light of the open room at one place, for a head: the same formula as the walls (room-light-chunks.ts), read here
// for a few directions and laid out as one lamp of a real size, a second one and the soft light from above and below.
import type { IUniform } from "three";
import type { Triple } from "./file.ts";
import { homeSpot } from "./home-light.ts";

export interface Lamp { at: Triple; size: number; light: Triple }
/** Places and directions in metres of the head's own frame. `light` is what a white dot facing the lamp gives back. */
export interface HeadLight { lamps: Lamp[]; sky: Triple; ground: Triple; /** Where the soft light from above comes from: the head may lie. */ up: Triple; /** Toward the main light, in the world. */ way: Triple }

const LAMP_REACH = .9, WINDOW_REACH = 2.1;
/** `lift`: brighten the face to match the room.
 *  `bright`, `dark`: walls and bodies are lit softly from all sides, but a face needs a light and a dark side. */
export const roomLook = { lift: 1.4, bright: 1.2, dark: .88, side: 0,
  /** In the finished flat the light goes round a body: what turns `side`ways from the window is far from dark there.
   *  Its lamps are strong enough for a face with less lift. */
  home: { lift: 1.35, bright: 1.1, dark: .88, side: .8 }, pendant: { lift: 1.15, bright: 1.1, dark: .88, side: .8 } };
const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x));
const each = (f: (i: number) => number): Triple => [f(0), f(1), f(2)];
const dot = (a: ArrayLike<number>, b: ArrayLike<number>): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const unit = (v: Triple): Triple => { const l = Math.hypot(...v) || 1; return each((i) => v[i]! / l); };
const luma = (c: Triple): number => .3 * c[0] + .59 * c[1] + .11 * c[2];
type Uniforms = Readonly<Record<string, IUniform>>;

/** How much a wall at `P` facing `N` is brightened, as the shader of the room works it out. */
export function roomGain(u: Uniforms, P: ArrayLike<number>, N: ArrayLike<number>): Triple {
  const at = (name: string): ArrayLike<number> => u[name]!.value as ArrayLike<number>, night = clamp(u["nightGlow"]!.value as number);
  const sun = at("sunDir"), ambient = at("sunAmbient"), colour = at("sunColor"), day = at("daylightGain");
  const outdoor = at("sunShadowParams")[0]! < -.5 ? each((i) => day[i]!) : each((i) => ambient[i]! + colour[i]! * clamp(sun[1]! * 2.5) * .6);
  const count = u["roomCount"]!.value as number, lights = at("roomLights");
  if (!count) {
    const bright = clamp(dot(outdoor, [.3, .59, .11]) * 1.3), window = unit([sun[0]!, .45, sun[2]!]);
    const facing = (.74 + .26 * clamp(dot(N, window) * .5 + .5)) * (.9 + .1 * N[1]!) * (.4 + .66 * bright), up = .62 + .18 * clamp(N[1]!);
    return each((i) => [1.05, .98, .89][i]! * facing * (1 - night) + [1, .8, .6][i]! * up * night);
  }
  const on = .45 + .15 * night, lamp = [on * .8, on * .56, on * .336], through = 1 - .8 * night, sky = each((i) => outdoor[i]! * [1.02, .98, .92][i]! * through);
  const sum = each((i) => [.07, .06, .055][i]! + outdoor[i]! * .05), pool: Triple = [0, 0, 0];
  for (let i = 0; i < count; i++) {
    const d = each((k) => lights[i * 4 + k]! - P[k]!), r = Math.hypot(...d) || 1e-3, w = lights[i * 4 + 3]!, facing = dot(N, d) / r;
    const share = w > 0 ? clamp(facing * .65 + .35) / (1 + r * r / LAMP_REACH ** 2) : -w * clamp(facing * .5 + .5) * Math.exp(-r / WINDOW_REACH);
    for (let k = 0; k < 3; k++) if (w > 0) pool[k]! += lamp[k]! * share; else sum[k]! += sky[k]! * share;
  }
  const a = 1.15 / (1 + .3 * Math.max(...sum)), b = 1.3 / (1 + 1.2 * Math.max(...pool));
  return each((i) => sum[i]! * a + pool[i]! * b);
}

/** `toHead` turns a direction of the world into the head's frame; `unitsPerMetre` is the size of the figure. */
export function headLight(u: Uniforms, P: Triple, toHead: (d: Triple) => Triple, unitsPerMetre: number): HeadLight {
  const home = homeSpot(u, P), seen = (N: Triple): Triple => { const gain = home ? home.gain(N) : roomGain(u, P, N); return each((i) => gain[i]! ** 2.2); };
  const lights = u["roomLights"]!.value as ArrayLike<number>, count = home ? 0 : u["roomCount"]!.value as number, night = clamp(u["nightGlow"]!.value as number);
  // Every light with its share here. Neighbours of the strongest one are part of it: a wide window is one lamp.
  const all = Array.from({ length: count }, (_, i) => {
    const d = each((k) => lights[i * 4 + k]! - P[k]!), r = Math.hypot(...d) || 1e-3, w = lights[i * 4 + 3]!;
    return { way: each((k) => d[k]! / r), r, share: w > 0 ? (.45 + .15 * night) * .9 / (1 + r * r / LAMP_REACH ** 2) : -w * (1 - .8 * night) * Math.exp(-r / WINDOW_REACH), lamp: w > 0 };
  }).sort((a, b) => b.share - a.share);
  const gather = (from: typeof all): { way: Triple; r: number; share: number; lamp: boolean } | undefined => {
    const first = from[0];
    if (!first) return;
    const near = from.filter((l) => l.lamp === first.lamp && dot(l.way, first.way) > .6), share = near.reduce((s, l) => s + l.share, 0);
    return { way: unit(each((k) => near.reduce((s, l) => s + l.way[k]! * l.share, 0))), r: near.reduce((s, l) => s + l.r * l.share, 0) / share, share, lamp: first.lamp };
  };
  // With no light in the list the room is lit from the sun's side by day and by its ceiling lamp at night.
  const sun = u["sunDir"]!.value as ArrayLike<number>;
  // Over somebody who lies the lamp hangs higher: else one of two sleepers has only the back of the head in the light.
  const upright = .2 + .8 * clamp(toHead([0, 1, 0])[1]);
  const homeWay = home && night > .5 ? unit([home.way[0] * upright, home.way[1], home.way[2] * upright]) : home?.way;
  const main = home && homeWay ? { way: homeWay, r: home.metres * unitsPerMetre, share: 1, lamp: home.lamp } : gather(all) ?? (night > .5 ? { way: unit([.35 * upright, .75, .5 * upright]), r: 2 * unitsPerMetre, share: 1, lamp: true } : { way: unit([sun[0]!, .45, sun[2]!]), r: 2.4 * unitsPerMetre, share: 1, lamp: false });
  const other = gather(all.filter((l) => dot(l.way, main.way) < .35));
  const look = !home ? roomLook : home.lamp ? roomLook.pendant : roomLook.home, back = seen(each((k) => -main.way[k]!)), side = look.side ? seen(unit([main.way[2], 0, -main.way[0]])) : back;
  const facing = seen(main.way), behind = each((i) => back[i]! + (side[i]! - back[i]!) * look.side), above = seen([0, 1, 0]), below = seen([0, -1, 0]);
  const key = each((i) => Math.max(0, look.bright * facing[i]! - look.dark * behind[i]!)), lift = clamp(main.way[1]);
  let sky = each((i) => Math.max(above[i]! - key[i]! * lift, .35 * above[i]!)), ground = each((i) => Math.max(below[i]! - key[i]! * clamp(-main.way[1]), .35 * below[i]!));
  // What the soft light alone gives on the dark side is what the room gives there.
  const mid = each((i) => Math.max(1e-4, (sky[i]! + ground[i]!) / 2)), fit = look.dark * look.lift * clamp(luma(behind) / luma(mid), .5, 1.3);
  sky = each((i) => sky[i]! * fit); ground = each((i) => ground[i]! * fit);
  const metres = clamp(main.r / unitsPerMetre, .5, 6), place = (way: Triple, r: number): Triple => each((k) => toHead(way)[k]! * r);
  const lamps: Lamp[] = [{ at: place(main.way, metres), size: main.lamp ? .35 : 1.5, light: each((i) => key[i]! * look.lift) }];
  if (other && other.share > .12 * main.share) {
    const r = clamp(other.r / unitsPerMetre, .5, 6), gain = seen(other.way);
    lamps.push({ at: place(other.way, r), size: other.lamp ? .4 : 1.6, light: each((i) => .6 * look.lift * Math.max(0, gain[i]! - behind[i]!)) });
  }
  return { lamps, sky, ground, up: toHead([0, 1, 0]), way: main.way };
}
