// Compact 256x256 RGBA pixel canvas and procedural plaster/marble helpers for ancient painting baking.
export const ATLAS_SIZE = 256;

export type Rgb = readonly [number, number, number];

export class Canvas {
  readonly size: number;
  readonly data: Uint8Array;

  constructor(size = ATLAS_SIZE, fill: Rgb = [224, 208, 182]) {
    this.size = size;
    this.data = new Uint8Array(size * size * 4);
    this.fillRect(0, 0, size, size, fill);
  }

  private idx(x: number, y: number): number {
    return (y * this.size + x) * 4;
  }

  blend(x: number, y: number, col: Rgb, alpha = 1): void {
    const ix = Math.floor(x), iy = Math.floor(y);
    if (ix < 0 || iy < 0 || ix >= this.size || iy >= this.size || alpha <= 0) return;
    const a = Math.min(1, alpha), inv = 1 - a, i = this.idx(ix, iy);
    this.data[i] = Math.round(this.data[i]! * inv + col[0] * a);
    this.data[i + 1] = Math.round(this.data[i + 1]! * inv + col[1] * a);
    this.data[i + 2] = Math.round(this.data[i + 2]! * inv + col[2] * a);
    this.data[i + 3] = 255;
  }

  fillRect(x0: number, y0: number, w: number, h: number, col: Rgb, alpha = 1): void {
    const sx = Math.max(0, Math.floor(x0)), ex = Math.min(this.size, Math.ceil(x0 + w));
    const sy = Math.max(0, Math.floor(y0)), ey = Math.min(this.size, Math.ceil(y0 + h));
    for (let y = sy; y < ey; y++) for (let x = sx; x < ex; x++) this.blend(x, y, col, alpha);
  }

  strokeRect(x0: number, y0: number, w: number, h: number, t: number, col: Rgb, alpha = 1): void {
    this.fillRect(x0, y0, w, t, col, alpha);
    this.fillRect(x0, y0 + h - t, w, t, col, alpha);
    this.fillRect(x0, y0, t, h, col, alpha);
    this.fillRect(x0 + w - t, y0, t, h, col, alpha);
  }

  line(x0: number, y0: number, x1: number, y1: number, r: number, col: Rgb, alpha = 1): void {
    const minX = Math.max(0, Math.floor(Math.min(x0, x1) - r - 1));
    const maxX = Math.min(this.size - 1, Math.ceil(Math.max(x0, x1) + r + 1));
    const minY = Math.max(0, Math.floor(Math.min(y0, y1) - r - 1));
    const maxY = Math.min(this.size - 1, Math.ceil(Math.max(y0, y1) + r + 1));
    const dx = x1 - x0, dy = y1 - y0, len2 = dx * dx + dy * dy || 1;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / len2));
        const d = Math.hypot(x - (x0 + t * dx), y - (y0 + t * dy));
        if (d < r + 0.8) this.blend(x, y, col, alpha * Math.max(0, Math.min(1, (r + 0.8 - d) / 1.2)));
      }
    }
  }

  circle(cx: number, cy: number, r: number, col: Rgb, alpha = 1): void {
    this.ellipse(cx, cy, r, r, col, alpha);
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, col: Rgb, alpha = 1): void {
    const minX = Math.max(0, Math.floor(cx - rx - 1)), maxX = Math.min(this.size - 1, Math.ceil(cx + rx + 1));
    const minY = Math.max(0, Math.floor(cy - ry - 1)), maxY = Math.min(this.size - 1, Math.ceil(cy + ry + 1));
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const d = Math.hypot((x - cx) / rx, (y - cy) / ry);
        if (d < 1.08) this.blend(x, y, col, alpha * Math.max(0, Math.min(1, (1.06 - d) * 12)));
      }
    }
  }

  blit(src: Uint8Array, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number): void {
    for (let y = 0; y < dh; y++) {
      for (let x = 0; x < dw; x++) {
        const sx = Math.min(sw - 1, Math.floor((x / dw) * sw));
        const sy = Math.min(sh - 1, Math.floor((y / dh) * sh));
        const i = (sy * sw + sx) * 4;
        this.blend(dx + x, dy + y, [src[i]!, src[i + 1]!, src[i + 2]!], (src[i + 3] ?? 255) / 255);
      }
    }
  }
}

export function hash2(x: number, y: number, seed = 0): number {
  let n = Math.imul(x + 374761393, 668265263) ^ Math.imul(y + 1274126177, 2246822519) ^ Math.imul(seed + 19, 3266489917);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

export function tileNoise(x: number, y: number, period: number, seed: number): number {
  const fx = ((x % ATLAS_SIZE) + ATLAS_SIZE) % ATLAS_SIZE / ATLAS_SIZE * period;
  const fy = ((y % ATLAS_SIZE) + ATLAS_SIZE) % ATLAS_SIZE / ATLAS_SIZE * period;
  const ix = Math.floor(fx), iy = Math.floor(fy);
  const ux = fx - ix, uy = fy - iy;
  const sx = ux * ux * (3 - 2 * ux), sy = uy * uy * (3 - 2 * uy);
  const p = Math.round(period);
  const a = hash2(ix % p, iy % p, seed), b = hash2((ix + 1) % p, iy % p, seed);
  const c = hash2(ix % p, (iy + 1) % p, seed), d = hash2((ix + 1) % p, (iy + 1) % p, seed);
  return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
}

export function addPlasterGrain(cv: Canvas, seed: number, strength = 0.08): void {
  for (let y = 0; y < cv.size; y++) {
    for (let x = 0; x < cv.size; x++) {
      const mottle = tileNoise(x, y, 8, seed) * 0.55 + tileNoise(x, y, 24, seed + 7) * 0.30 + hash2(x, y, seed + 13) * 0.15;
      const gain = 1 + (mottle - 0.5) * 2 * strength;
      const i = (y * cv.size + x) * 4;
      cv.data[i] = Math.max(0, Math.min(255, Math.round(cv.data[i]! * gain)));
      cv.data[i + 1] = Math.max(0, Math.min(255, Math.round(cv.data[i + 1]! * gain)));
      cv.data[i + 2] = Math.max(0, Math.min(255, Math.round(cv.data[i + 2]! * gain)));
    }
  }
}

export function marbleFill(cv: Canvas, x0: number, y0: number, w: number, h: number, base: Rgb, vein: Rgb, seed: number): void {
  for (let y = Math.floor(y0); y < Math.ceil(y0 + h); y++) {
    for (let x = Math.floor(x0); x < Math.ceil(x0 + w); x++) {
      const warp = tileNoise(x, y, 6, seed) * 18 + tileNoise(x, y, 16, seed + 3) * 6;
      const v = Math.abs(Math.sin(x * 0.07 + y * 0.11 + warp * 0.25));
      const t = Math.pow(1 - v, 4) * 0.65 + (tileNoise(x, y, 12, seed + 9) - 0.5) * 0.18;
      cv.blend(x, y, [
        Math.max(0, Math.min(255, Math.round(base[0] * (1 - t) + vein[0] * t))),
        Math.max(0, Math.min(255, Math.round(base[1] * (1 - t) + vein[1] * t))),
        Math.max(0, Math.min(255, Math.round(base[2] * (1 - t) + vein[2] * t))),
      ], 1);
    }
  }
}

export function bevelBlock(cv: Canvas, x: number, y: number, w: number, h: number, base: Rgb, vein: Rgb, seed: number): void {
  marbleFill(cv, x + 2, y + 2, w - 4, h - 4, base, vein, seed);
  cv.fillRect(x, y, w, 2, [238, 224, 198], 0.75);
  cv.fillRect(x, y, 2, h, [232, 218, 192], 0.6);
  cv.fillRect(x, y + h - 2, w, 2, [64, 48, 40], 0.65);
  cv.fillRect(x + w - 2, y, 2, h, [72, 54, 44], 0.55);
}
