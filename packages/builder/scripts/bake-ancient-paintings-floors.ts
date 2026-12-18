// Procedural 256x256 RGBA painters for Roman mosaics, opus sectile, cocciopesto, and Cave Canem.
import { ATLAS_SIZE, Canvas, addPlasterGrain, hash2, marbleFill, tileNoise, type Rgb } from "./bake-ancient-paintings-canvas.ts";

/** Layer 6: Black-and-white geometric Roman tessera mosaic floor. */
export function paintMosaicBwGeometric(): Uint8Array {
  const cv = new Canvas(ATLAS_SIZE, [232, 224, 204]);
  const white: Rgb = [232, 224, 204], black: Rgb = [42, 38, 36], mortar: Rgb = [168, 158, 140];
  const cell = 4;
  for (let ty = 0; ty < 64; ty++) {
    for (let tx = 0; tx < 64; tx++) {
      const bx = Math.min(tx, 63 - tx), by = Math.min(ty, 63 - ty), bd = Math.min(bx, by);
      let isBlack = false;
      if (bd === 1 || bd === 2 || bd === 5 || bd === 10) isBlack = true;
      else if (bd >= 6 && bd <= 9) isBlack = ((tx + ty) % 4 < 2) && (bd === 7 || bd === 8);
      else if (bd > 11) {
        const lx = (tx - 12) % 10, ly = (ty - 12) % 10;
        const d = Math.abs(lx - 4.5) + Math.abs(ly - 4.5);
        isBlack = d < 3.1 || (lx === 0 && ly === 0);
      }
      const jitter = (hash2(tx, ty, 606) - 0.5) * 20;
      const base = isBlack ? black : white;
      const col: Rgb = [
        Math.max(0, Math.min(255, Math.round(base[0] + jitter))),
        Math.max(0, Math.min(255, Math.round(base[1] + jitter))),
        Math.max(0, Math.min(255, Math.round(base[2] + jitter * 0.9))),
      ];
      cv.fillRect(tx * cell, ty * cell, cell, cell, mortar);
      cv.fillRect(tx * cell, ty * cell, cell - 1, cell - 1, col);
    }
  }
  return cv.data;
}

/** Layer 7: Polychrome Roman opus sectile cut marble floor. */
export function paintMosaicOpusSectile(): Uint8Array {
  const cv = new Canvas(ATLAS_SIZE, [224, 214, 196]);
  const white: Rgb = [232, 224, 208], giallo: Rgb = [208, 168, 92];
  const porphyry: Rgb = [118, 56, 62], serpentine: Rgb = [86, 114, 88];
  const tile = 64;
  for (let gy = 0; gy < 4; gy++) {
    for (let gx = 0; gx < 4; gx++) {
      const x0 = gx * tile, y0 = gy * tile, alt = (gx + gy) % 2 === 0;
      marbleFill(cv, x0 + 2, y0 + 2, tile - 4, tile - 4, alt ? white : giallo, alt ? [188, 180, 166] : [162, 116, 56], gx * 13 + gy * 29);
      const cx = x0 + tile / 2, cy = y0 + tile / 2, r = 22;
      const inner = alt ? porphyry : serpentine;
      const vein: Rgb = alt ? [168, 114, 112] : [136, 160, 126];
      for (let y = y0 + 4; y < y0 + tile - 4; y++) {
        for (let x = x0 + 4; x < x0 + tile - 4; x++) {
          const d = Math.abs(x - cx) + Math.abs(y - cy);
          if (d < r) {
            const w = tileNoise(x, y, 10, gx * 7 + gy * 11);
            const t = Math.pow(Math.abs(Math.sin(x * 0.14 + y * 0.1 + w * 4)), 4) * 0.45;
            cv.blend(x, y, [
              Math.round(inner[0] * (1 - t) + vein[0] * t),
              Math.round(inner[1] * (1 - t) + vein[1] * t),
              Math.round(inner[2] * (1 - t) + vein[2] * t),
            ]);
          } else if (d < r + 2) {
            cv.blend(x, y, [72, 62, 54], 0.85);
          }
        }
      }
      cv.strokeRect(x0, y0, tile, tile, 2, [118, 106, 92]);
    }
  }
  return cv.data;
}

/** Layer 9: Roman cocciopesto mortar floor inlaid with white limestone tessera lattice. */
export function paintFloorCocciopesto(): Uint8Array {
  const cv = new Canvas(ATLAS_SIZE, [172, 118, 96]);
  addPlasterGrain(cv, 909, 0.12);
  for (let y = 0; y < 256; y += 2) {
    for (let x = 0; x < 256; x += 2) {
      const r = hash2(x, y, 911);
      if (r > 0.96) cv.fillRect(x, y, 2, 2, [218, 206, 186], 0.65);
      else if (r < 0.05) cv.fillRect(x, y, 2, 2, [126, 74, 58], 0.65);
    }
  }
  const step = 32;
  for (let gy = 0; gy < 8; gy++) {
    for (let gx = 0; gx < 8; gx++) {
      const cx = gx * step + 16, cy = gy * step + 16;
      cv.fillRect(cx - 2, cy - 2, 4, 4, [236, 228, 210]);
      cv.fillRect(gx * step - 1, gy * step - 1, 3, 3, [236, 228, 210]);
    }
  }
  return cv.data;
}

const CAVE_GLYPHS: Readonly<Record<string, readonly string[]>> = {
  C: ["0111", "1000", "1000", "1000", "0111"],
  A: ["0110", "1001", "1111", "1001", "1001"],
  V: ["1001", "1001", "1001", "0110", "0110"],
  E: ["1111", "1000", "1110", "1000", "1111"],
  N: ["1001", "1101", "1011", "1001", "1001"],
  M: ["10001", "11011", "10101", "10001", "10001"],
  " ": ["00", "00", "00", "00", "00"],
};

/** Layer 10: Freshly repainted Cave Canem entrance mosaic (replaces rejected Dutch dog sign photo). */
export function paintCaveCanemMosaic(): Uint8Array {
  const cv = new Canvas(ATLAS_SIZE, [232, 224, 206]);
  const N = 128, grid = new Uint8Array(N * N);
  const set = (x: number, y: number, v: number): void => {
    const ix = Math.round(x), iy = Math.round(y);
    if (ix >= 0 && iy >= 0 && ix < N && iy < N) grid[iy * N + ix] = v;
  };
  const disk = (cx: number, cy: number, rx: number, ry: number, v: number): void => {
    for (let y = Math.floor(cy - ry - 1); y <= Math.ceil(cy + ry + 1); y++)
      for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx + 1); x++)
        if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) set(x, y, v);
  };
  const seg = (x0: number, y0: number, x1: number, y1: number, r: number, v: number): void => {
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
    for (let i = 0; i <= steps; i++) disk(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, r, r, v);
  };
  for (let i = 0; i < N; i++) {
    for (const d of [2, 3, 4, 8, 9]) {
      set(i, d, 1); set(i, N - 1 - d, 1); set(d, i, 1); set(N - 1 - d, i, 1);
    }
  }
  seg(46, 52, 74, 58, 12, 1);
  disk(84, 62, 14, 12, 1);
  disk(46, 54, 13, 11, 1);
  seg(42, 46, 36, 34, 8, 1);
  disk(34, 34, 9.5, 8.0, 1);
  seg(30, 32, 18, 36, 3.6, 1);
  seg(30, 38, 21, 42, 2.5, 1);
  seg(34, 27, 32, 18, 2.5, 1);
  seg(41, 27, 45, 19, 2.4, 1);
  seg(40, 60, 26, 84, 3.8, 1);
  seg(26, 84, 18, 86, 3.0, 1);
  seg(49, 62, 45, 87, 3.6, 1);
  seg(45, 87, 38, 89, 2.8, 1);
  seg(80, 68, 72, 88, 3.8, 1);
  seg(72, 88, 65, 90, 2.8, 1);
  seg(92, 68, 102, 87, 4.0, 1);
  seg(102, 87, 96, 89, 2.8, 1);
  seg(96, 56, 110, 44, 2.6, 1);
  seg(110, 44, 108, 36, 2.0, 1);
  disk(64, 54, 14, 5, 2);
  disk(84, 60, 7, 5, 2);
  disk(31, 33, 1.5, 1.5, 0);
  set(21, 37, 0); set(22, 37, 0); set(24, 39, 0);
  seg(38, 42, 52, 48, 2.8, 3);
  seg(49, 46, 70, 34, 1.8, 3);
  seg(70, 34, 96, 28, 1.6, 3);
  seg(96, 28, 114, 26, 1.6, 3);
  let pen = 18;
  for (const ch of "CAVE CANEM") {
    const rows = CAVE_GLYPHS[ch] ?? CAVE_GLYPHS[" "]!;
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r]!;
      for (let c = 0; c < row.length; c++) {
        if (row[c] === "1") {
          for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) set(pen + c * 2 + dx, 101 + r * 2 + dy, 1);
        }
      }
    }
    pen += rows[0]!.length * 2 + 2;
  }
  const pal: readonly Rgb[] = [[232, 224, 204], [36, 32, 30], [78, 72, 68], [178, 46, 34]];
  const mortar: Rgb = [174, 164, 146];
  for (let ty = 0; ty < N; ty++) {
    for (let tx = 0; tx < N; tx++) {
      const base = pal[grid[ty * N + tx]!]!;
      const j = (hash2(tx, ty, 1010) - 0.5) * 18;
      const col: Rgb = [
        Math.max(0, Math.min(255, Math.round(base[0] + j))),
        Math.max(0, Math.min(255, Math.round(base[1] + j))),
        Math.max(0, Math.min(255, Math.round(base[2] + j))),
      ];
      const px = tx * 2, py = ty * 2;
      cv.blend(px, py, col);
      cv.blend(px + 1, py, col);
      cv.blend(px, py + 1, col);
      cv.blend(px + 1, py + 1, mortar, 0.32);
    }
  }
  return cv.data;
}
