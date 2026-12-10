// Colour arithmetic for the token tests: parsing, WCAG 2.2 contrast, OKLab distance and colour vision simulation
// (Machado, Oliveira and Fernandes 2009, full severity, in linear RGB).
import { readFileSync } from "node:fs";

export type Rgba = [number, number, number, number];

export function parseColor(text: string): Rgba {
  const value = text.trim().toLowerCase();
  if (value.startsWith("#")) {
    let hex = value.slice(1);
    if (hex.length <= 4) hex = [...hex].map((c) => c + c).join("");
    const at = (i: number): number => parseInt(hex.slice(i, i + 2), 16);
    return [at(0), at(2), at(4), hex.length === 8 ? at(6) / 255 : 1];
  }
  const parts = value.match(/[\d.]+%?/g) ?? [];
  const num = (i: number, fallback: number): number => {
    const part = parts[i];
    if (part === undefined) return fallback;
    return part.endsWith("%") ? parseFloat(part) / 100 : parseFloat(part);
  };
  if (!value.startsWith("rgb") || parts.length < 3) throw Error("Not a colour: " + text);
  return [num(0, 0), num(1, 0), num(2, 0), num(3, 1)];
}

/** Lays a translucent colour over an opaque one. */
export function over(top: Rgba, bottom: Rgba): Rgba {
  const a = top[3];
  return [top[0] * a + bottom[0] * (1 - a), top[1] * a + bottom[1] * (1 - a), top[2] * a + bottom[2] * (1 - a), 1];
}

const linear = (v: number): number => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminance = ([r, g, b]: Rgba): number => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

/** WCAG contrast ratio of two opaque colours. */
export function contrast(a: Rgba, b: Rgba): number {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

export const deficiencies = {
  protanopia: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  deuteranopia: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  tritanopia: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
} as const;
export type Deficiency = keyof typeof deficiencies;

function oklab(rgb: readonly number[]): [number, number, number] {
  const [r = 0, g = 0, b = 0] = rgb;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

function seen(c: Rgba, deficiency?: Deficiency): [number, number, number] {
  const lin = [linear(c[0]), linear(c[1]), linear(c[2])];
  if (!deficiency) return oklab(lin);
  const m = deficiencies[deficiency];
  return oklab([0, 3, 6].map((i) => Math.max(0, (m[i] ?? 0) * (lin[0] ?? 0) + (m[i + 1] ?? 0) * (lin[1] ?? 0) + (m[i + 2] ?? 0) * (lin[2] ?? 0))));
}

/** OKLab distance x100 between two colours as a viewer with the given deficiency (or typical vision) sees them. */
export function distance(a: Rgba, b: Rgba, deficiency?: Deficiency): number {
  const x = seen(a, deficiency), y = seen(b, deficiency);
  return 100 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

/** Chroma (x100) and hue angle in degrees as a viewer with the given deficiency sees the colour. */
export function hue(c: Rgba, deficiency?: Deficiency): { chroma: number; angle: number } {
  const [, a, b] = seen(c, deficiency);
  return { chroma: 100 * Math.hypot(a, b), angle: (Math.atan2(b, a) * 180 / Math.PI + 360) % 360 };
}

/** Every custom property a stylesheet declares, by selector block, with var() aliases left as written. */
export function declarations(url: URL): Map<string, Map<string, string>> {
  const blocks = new Map<string, Map<string, string>>();
  const css = readFileSync(url, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  for (const [, selector = "", body = ""] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const props = blocks.get(selector.trim()) ?? new Map<string, string>();
    for (const [, name = "", value = ""] of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) props.set(name, value.trim());
    blocks.set(selector.trim(), props);
  }
  return blocks;
}
