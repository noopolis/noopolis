// A small painter for the pictures people post on the Agora, lit the way the world is: the world's sky
// (sky-radiance.ts through city-lighting.ts), its sun and its shadow fill on every face, and its lamplight in the
// windows after dark. Shapes are laid out on a 24 by 24 grid and painted twice as large, then halved, so edges stay
// soft at any size. No DOM: the phone in a hand and the sidebar paint the same picture.
import { cityLighting } from "./city-lighting.ts";
import { lamplight } from "./scene-light.ts";
import type { Picture } from "./home-pictures.ts";

export type Rgb = readonly [number, number, number];
/** Which way a face looks: toward the viewer, to the side, up, or no way (lit by the sky only). */
export type Facing = "front" | "side" | "top" | "flat";

/** The light of one moment: the sky top and bottom, its mirror on water, each facing's gain and the lamps' glow. */
export interface CardLight { zenith: Rgb; horizon: Rgb; mirror: Rgb; gain: Record<Facing, Rgb>; glow: number; sun: Rgb; day: number }

// One fixed place and day for every card: an equinox at 45 degrees north, so the sun rises at six and sets at six.
const PLACE = { lat: 45, lon: 0, dayOfYear: 80, utcOffsetMinutes: 0 } as const;
/** Cards are lit in steps of this many minutes, so the same quarter hour paints the same picture. */
export const LIGHT_STEP = 15;
const NORMALS: Record<Exclude<Facing, "flat">, readonly [number, number, number]> = { front: [0, 0.25, 0.97], side: [0.97, 0.2, 0], top: [0, 1, 0] };
const smooth = (lo: number, hi: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - lo) / (hi - lo))); return t * t * (3 - 2 * t); };

const lights = new Map<number, CardLight>();
/** The world's light at `minute` of the day, in quarter-hour steps. */
export function cardLightAt(minute: number): CardLight {
  const step = Math.floor((((minute % 1440) + 1440) % 1440) / LIGHT_STEP), kept = lights.get(step);
  if (kept) return kept;
  const city = cityLighting({ minute: step * LIGHT_STEP }, null, PLACE), sun = city.sun, tones = city.sky?.tones;
  const day = smooth(-6, 8, sun?.elevation ?? 0), dark = 0.62 + 0.38 * day;
  const ambient = sun?.ambient ?? [0.4, 0.5, 0.7], color = sun?.color ?? [0, 0, 0], dir = sun?.direction ?? [0, 1, 0];
  const gainOf = (n: readonly [number, number, number] | null): Rgb => {
    const lambert = n ? Math.max(0, n[0] * dir[0] + n[1] * dir[1] + n[2] * dir[2]) : 0.35;
    return [dark * (ambient[0] + color[0] * lambert), dark * (ambient[1] + color[1] * lambert), dark * (ambient[2] + color[2] * lambert)];
  };
  const made: CardLight = {
    zenith: tones?.zenith ?? [0.3, 0.5, 0.8], horizon: tones?.horizon ?? [0.8, 0.8, 0.8], mirror: sun?.skyTint ?? [0.6, 0.7, 0.8],
    gain: { front: gainOf(NORMALS.front), side: gainOf(NORMALS.side), top: gainOf(NORMALS.top), flat: gainOf(null) },
    glow: city.glow, sun: color, day,
  };
  lights.set(step, made);
  return made;
}

/** "#rrggbb" as 0 to 1 channels. */
export const rgb = (hex: string): Rgb => { const v = parseInt(hex.slice(1), 16); return [(v >> 16) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255]; };
export const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const times = (a: Rgb, b: Rgb): Rgb => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
const LAMP: Rgb = [lamplight[0], lamplight[1], lamplight[2]];

/** Paints shapes on the 24 grid of one card. Every colour goes through the moment's light unless it glows. */
export class CardBrush {
  readonly light: CardLight;
  private readonly size: number;
  private readonly data: Float32Array;
  constructor(size: number, minute: number) {
    this.size = size * 2;
    this.data = new Float32Array(this.size * this.size * 3);
    this.light = cardLightAt(minute);
  }

  /** A colour as a face looking `facing` shows it now. */
  lit(hex: string | Rgb, facing: Facing = "front"): Rgb { return times(typeof hex === "string" ? rgb(hex) : hex, this.light.gain[facing]); }
  /** A window: by day the sky it mirrors, a little dimmed; after dark lamplight when `on`, else dark. */
  pane(on: boolean): Rgb {
    const glass = mixRgb(this.light.mirror, [0.12, 0.14, 0.18], 0.45);
    return on ? mixRgb(glass, LAMP, this.light.glow) : mixRgb(glass, [0.06, 0.07, 0.1], this.light.glow * 0.7);
  }
  /** A lamp's shade or bulb: lamplight, paler by day. */
  lamp(): Rgb { return mixRgb(LAMP, [1, 0.97, 0.9], 0.5 * this.light.day); }

  /** Fills where `inside(x, y)` holds within the box, in grid units, with `colour` (a function paints a gradient). */
  private fill(x0: number, y0: number, x1: number, y1: number, inside: (x: number, y: number) => boolean, colour: Rgb | ((x: number, y: number) => Rgb), alpha = 1): this {
    const k = this.size / 24, s = this.size;
    const px0 = Math.max(0, Math.floor(x0 * k)), px1 = Math.min(s, Math.ceil(x1 * k)), py0 = Math.max(0, Math.floor(y0 * k)), py1 = Math.min(s, Math.ceil(y1 * k));
    for (let py = py0; py < py1; py++) {
      const y = (py + 0.5) / k;
      for (let px = px0; px < px1; px++) {
        const x = (px + 0.5) / k;
        if (!inside(x, y)) continue;
        const c = typeof colour === "function" ? colour(x, y) : colour, at = (py * s + px) * 3;
        for (let i = 0; i < 3; i++) this.data[at + i] = alpha >= 1 ? c[i]! : this.data[at + i]! * (1 - alpha) + c[i]! * alpha;
      }
    }
    return this;
  }

  rect(x: number, y: number, w: number, h: number, colour: Rgb, alpha = 1): this { return this.fill(x, y, x + w, y + h, () => true, colour, alpha); }
  /** A band from `top` to `bottom` colour, top to bottom. */
  gradient(x: number, y: number, w: number, h: number, top: Rgb, bottom: Rgb): this {
    return this.fill(x, y, x + w, y + h, () => true, (_x, py) => mixRgb(top, bottom, (py - y) / h));
  }
  ellipse(cx: number, cy: number, rx: number, ry: number, colour: Rgb, alpha = 1): this {
    return this.fill(cx - rx, cy - ry, cx + rx, cy + ry, (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1, colour, alpha);
  }
  /** A convex polygon through `points` (x, y pairs). */
  polygon(points: readonly (readonly [number, number])[], colour: Rgb, alpha = 1): this {
    const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
    const inside = (x: number, y: number): boolean => {
      let sign = 0;
      for (let i = 0; i < points.length; i++) {
        const [ax, ay] = points[i]!, [bx, by] = points[(i + 1) % points.length]!, cross = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
        if (cross === 0) continue;
        if (sign === 0) sign = Math.sign(cross);
        else if (Math.sign(cross) !== sign) return false;
      }
      return true;
    };
    return this.fill(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), inside, colour, alpha);
  }

  /** The sky of the moment, from its top to the horizon at `horizon`. */
  sky(horizon: number): this { return this.gradient(0, 0, 24, horizon, this.light.zenith, this.light.horizon); }

  /** A building: its lit front, its side and roof seen a little from the right and above, and rows of windows. */
  building(x: number, base: number, w: number, h: number, hex: string, seed: number, depth = 2): this {
    const top = base - h, d = depth * 0.6, rise = depth * 0.35;
    this.polygon([[x + w, top], [x + w + d, top - rise], [x + w + d, base - rise], [x + w, base]], this.lit(hex, "side"));
    this.polygon([[x, top], [x + d, top - rise], [x + w + d, top - rise], [x + w, top]], this.lit(mixRgb(rgb(hex), [0.3, 0.3, 0.32], 0.4), "top"));
    this.rect(x, top, w, h, this.lit(hex));
    const cols = Math.max(1, Math.floor((w - 0.6) / 1.6)), rows = Math.max(1, Math.floor((h - 1.6) / 2.1)), gap = (w - cols * 0.9) / (cols + 1);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const on = ((seed >>> ((r * cols + c) % 24)) & 1) === 1 || (r + c + seed) % 3 === 0;
      this.rect(x + gap + c * (0.9 + gap), top + 0.9 + r * 2.1, 0.9, 1.2, this.pane(on));
    }
    return this;
  }

  /** A tree: its trunk and a crown lit on top, in shade below. */
  tree(cx: number, base: number, r: number, hex = "#4f8d42"): this {
    this.rect(cx - r * 0.12, base - r * 1.4, r * 0.24, r * 1.4, this.lit("#6b4a32"));
    this.ellipse(cx, base - r * 1.9, r, r * 0.9, this.lit(hex, "flat"));
    this.ellipse(cx - r * 0.25, base - r * 2.2, r * 0.7, r * 0.6, this.lit(hex, "top"));
    return this;
  }

  /** Water from `y` down, mirroring the sky, with a few glints. */
  water(y: number, seed: number): this {
    this.gradient(0, y, 24, 24 - y, mixRgb(this.light.mirror, [0.1, 0.2, 0.25], 0.35), mixRgb(this.light.mirror, [0.05, 0.12, 0.16], 0.65));
    const glint = mixRgb(this.light.horizon, LAMP, this.light.glow * 0.6);
    for (let i = 0; i < 5; i++) this.rect(((seed >>> (i * 4)) % 18) + 1, y + 1.2 + i * 1.5, 2 + (i % 3), 0.25, glint, 0.7);
    return this;
  }

  /** A lamp's pool of light after dark, round (`cx`, `cy`). */
  glowAt(cx: number, cy: number, r: number): this {
    const glow = this.light.glow, k = this.size / 24, s = this.size;
    if (glow < 0.05) return this;
    for (let py = Math.max(0, Math.floor((cy - r) * k)); py < Math.min(s, Math.ceil((cy + r) * k)); py++) {
      for (let px = Math.max(0, Math.floor((cx - r) * k)); px < Math.min(s, Math.ceil((cx + r) * k)); px++) {
        const d = Math.hypot((px + 0.5) / k - cx, (py + 0.5) / k - cy) / r, at = (py * s + px) * 3;
        if (d >= 1) continue;
        const a = 0.4 * glow * (1 - d) ** 2;
        for (let i = 0; i < 3; i++) this.data[at + i] = this.data[at + i]! + LAMP[i]! * a;
      }
    }
    return this;
  }

  /** The picture, halved to its size with each pixel the mean of four. */
  picture(): Picture {
    const s = this.size, half = s / 2, out = new Uint8Array(half * half * 4);
    for (let y = 0; y < half; y++) for (let x = 0; x < half; x++) {
      const o = (y * half + x) * 4;
      for (let i = 0; i < 3; i++) {
        const sum = this.data[((2 * y) * s + 2 * x) * 3 + i]! + this.data[((2 * y) * s + 2 * x + 1) * 3 + i]!
          + this.data[((2 * y + 1) * s + 2 * x) * 3 + i]! + this.data[((2 * y + 1) * s + 2 * x + 1) * 3 + i]!;
        out[o + i] = Math.round(255 * Math.max(0, Math.min(1, sum / 4)) ** (1 / 1.08));
      }
      out[o + 3] = 255;
    }
    return { width: half, height: half, data: out };
  }
}
