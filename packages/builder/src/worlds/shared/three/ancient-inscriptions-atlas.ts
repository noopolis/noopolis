// City-agnostic procedural Roman inscription and graffiti atlas (1024x1024, 4x12 = 48 slots, mipmapped).
// Renders authentic Roman capitalis rustica brush lettering on weathered whitewashed album bands for
// election notices (programmata) and trade signs, and incised stylus strokes on transparent ground for graffiti.
import {
  CanvasTexture, ClampToEdgeWrapping, DataTexture, LinearFilter, LinearMipmapLinearFilter,
  RGBAFormat, UnsignedByteType, type Texture,
} from "three";

export interface InscriptionAtlasEntry {
  readonly text: string;
  readonly kind: "programmata" | "sign" | "graffito";
  readonly paint: "red_ochre_dipinto" | "black_dipinto" | "scratched_graffito";
}

export interface PaintingCreditEntry {
  readonly id: string;
  readonly subject: string;
  readonly author: string;
  readonly licence: string;
  readonly licenceUrl?: string;
  readonly sourceUrl?: string;
  readonly changes?: string;
}

export interface PaintingAtlasSpec {
  readonly key: string;
  readonly inscriptions: readonly InscriptionAtlasEntry[];
  readonly credits?: readonly PaintingCreditEntry[];
}

const ATLAS_W = 1024, ATLAS_H = 1024, COLS = 4, ROWS = 12;
const SLOT_W = ATLAS_W / COLS, SLOT_H = ATLAS_H / ROWS;

// Compact vector-stroke Roman Capitalis Rustica glyph table in normalized [0..1] x [0..1] (y down).
// Deterministic across macOS and Linux headless Chrome without depending on installed system fonts.
type Stroke = readonly [number, number, number, number];
const RUSTICA: Readonly<Record<string, readonly Stroke[]>> = {
  A: [[0.08, 1, 0.5, 0], [0.5, 0, 0.92, 1], [0.22, 0.68, 0.78, 0.68]],
  B: [[0.14, 0, 0.14, 1], [0.14, 0.04, 0.72, 0.08], [0.72, 0.08, 0.78, 0.28], [0.78, 0.28, 0.14, 0.48], [0.14, 0.48, 0.84, 0.58], [0.84, 0.58, 0.84, 0.88], [0.84, 0.88, 0.14, 0.98]],
  C: [[0.88, 0.16, 0.54, 0.02], [0.54, 0.02, 0.16, 0.22], [0.16, 0.22, 0.12, 0.78], [0.12, 0.78, 0.52, 0.98], [0.52, 0.98, 0.88, 0.84]],
  D: [[0.14, 0, 0.14, 1], [0.14, 0.04, 0.64, 0.08], [0.64, 0.08, 0.88, 0.34], [0.88, 0.34, 0.88, 0.68], [0.88, 0.68, 0.62, 0.94], [0.62, 0.94, 0.14, 0.98]],
  E: [[0.18, 0, 0.18, 1], [0.18, 0.04, 0.86, 0.04], [0.18, 0.48, 0.74, 0.48], [0.18, 0.96, 0.88, 0.96]],
  F: [[0.18, 0, 0.18, 1], [0.18, 0.04, 0.88, 0.04], [0.18, 0.48, 0.74, 0.48]],
  G: [[0.86, 0.16, 0.52, 0.02], [0.52, 0.02, 0.14, 0.24], [0.14, 0.24, 0.14, 0.78], [0.14, 0.78, 0.54, 0.98], [0.54, 0.98, 0.88, 0.84], [0.88, 0.84, 0.88, 0.54], [0.54, 0.54, 0.88, 0.54]],
  H: [[0.14, 0, 0.14, 1], [0.86, 0, 0.86, 1], [0.14, 0.48, 0.86, 0.48]],
  I: [[0.5, 0, 0.5, 1], [0.28, 0.03, 0.72, 0.03], [0.28, 0.97, 0.72, 0.97]],
  K: [[0.16, 0, 0.16, 1], [0.86, 0.04, 0.18, 0.52], [0.32, 0.44, 0.88, 0.98]],
  L: [[0.18, 0, 0.18, 0.96], [0.18, 0.96, 0.88, 0.94]],
  M: [[0.06, 1, 0.14, 0.02], [0.14, 0.02, 0.5, 0.72], [0.5, 0.72, 0.86, 0.02], [0.86, 0.02, 0.94, 1]],
  N: [[0.14, 1, 0.14, 0.02], [0.14, 0.02, 0.86, 0.98], [0.86, 0.98, 0.86, 0.02]],
  O: [[0.5, 0.02, 0.16, 0.22], [0.16, 0.22, 0.14, 0.78], [0.14, 0.78, 0.5, 0.98], [0.5, 0.98, 0.84, 0.78], [0.84, 0.78, 0.86, 0.22], [0.86, 0.22, 0.5, 0.02]],
  P: [[0.16, 0, 0.16, 1], [0.16, 0.04, 0.76, 0.08], [0.76, 0.08, 0.86, 0.28], [0.86, 0.28, 0.74, 0.5], [0.74, 0.5, 0.16, 0.52]],
  Q: [[0.5, 0.02, 0.16, 0.22], [0.16, 0.22, 0.14, 0.76], [0.14, 0.76, 0.5, 0.96], [0.5, 0.96, 0.84, 0.76], [0.84, 0.76, 0.86, 0.22], [0.86, 0.22, 0.5, 0.02], [0.56, 0.74, 0.96, 1.02]],
  R: [[0.16, 0, 0.16, 1], [0.16, 0.04, 0.74, 0.08], [0.74, 0.08, 0.82, 0.28], [0.82, 0.28, 0.7, 0.48], [0.7, 0.48, 0.16, 0.5], [0.46, 0.5, 0.92, 1]],
  S: [[0.84, 0.14, 0.52, 0.02], [0.52, 0.02, 0.18, 0.18], [0.18, 0.18, 0.22, 0.42], [0.22, 0.42, 0.78, 0.58], [0.78, 0.58, 0.84, 0.82], [0.84, 0.82, 0.48, 0.98], [0.48, 0.98, 0.14, 0.84]],
  T: [[0.08, 0.05, 0.92, 0.03], [0.5, 0.04, 0.5, 1]],
  U: [[0.14, 0.02, 0.18, 0.78], [0.18, 0.78, 0.5, 0.98], [0.5, 0.98, 0.82, 0.78], [0.82, 0.78, 0.86, 0.02]],
  V: [[0.1, 0.02, 0.5, 0.98], [0.5, 0.98, 0.9, 0.02]],
  X: [[0.12, 0.02, 0.88, 0.98], [0.88, 0.02, 0.12, 0.98]],
  Y: [[0.12, 0.02, 0.5, 0.48], [0.88, 0.02, 0.5, 0.48], [0.5, 0.48, 0.5, 1]],
  Z: [[0.12, 0.04, 0.88, 0.04], [0.88, 0.04, 0.12, 0.96], [0.12, 0.96, 0.88, 0.96]],
  ".": [[0.44, 0.52, 0.56, 0.52]],
};

function hash(n: number): number {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function wrapLines(text: string, maxChars: number, maxLines: number): string[] {
  const words = text.toUpperCase().replace(/[^A-Z0-9. ]/g, " ").trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if (!cur) { cur = w; continue; }
    if (cur.length + 1 + w.length <= maxChars) cur += " " + w;
    else {
      lines.push(cur);
      if (lines.length >= maxLines) break;
      cur = w;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  return lines;
}

function drawRusticaLine(
  ctx: CanvasRenderingContext2D,
  line: string,
  cx: number,
  topY: number,
  capH: number,
  maxW: number,
  color: string,
  strokeW: number,
  graffito: boolean,
  seed: number,
): void {
  const chars = [...line];
  const baseAdv = capH * (graffito ? 0.54 : 0.47);
  const narrow = (ch: string): number => (ch === "I" || ch === "." ? 0.52 : ch === " " ? 0.62 : ch === "M" ? 1.15 : 1);
  const rawW = chars.reduce((s, ch) => s + baseAdv * narrow(ch), 0);
  const scale = rawW > maxW ? maxW / rawW : 1;
  const gw = baseAdv * scale;
  const startPen = cx - (rawW * scale) * 0.5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const drawPass = (ox: number, oy: number, col: string, w: number): void => {
    let pen = startPen;
    ctx.strokeStyle = col;
    ctx.lineWidth = w;
    ctx.beginPath();
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i]!;
      const adv = gw * narrow(ch);
      const strokes = RUSTICA[ch];
      if (strokes) {
        const wobbleY = (hash(seed * 97 + i * 13) - 0.5) * (graffito ? 2.4 : 1.1);
        const tilt = graffito ? (hash(seed * 53 + i * 7) - 0.5) * 0.14 : -0.04;
        for (const [x0, y0, x1, y1] of strokes) {
          ctx.moveTo(pen + adv * (0.12 + x0 * 0.76) + (1 - y0) * capH * tilt + ox, topY + y0 * capH + wobbleY + oy);
          ctx.lineTo(pen + adv * (0.12 + x1 * 0.76) + (1 - y1) * capH * tilt + ox, topY + y1 * capH + wobbleY + oy);
        }
      }
      pen += adv;
    }
    ctx.stroke();
  };
  if (graffito) drawPass(1.1, 1.1, "rgba(244, 236, 218, 0.54)", strokeW * 1.05);
  drawPass(0, 0, color, strokeW);
}

function paintSlot(ctx: CanvasRenderingContext2D, slot: number, entry: InscriptionAtlasEntry): void {
  const col = slot % COLS, row = Math.floor(slot / COLS);
  const ox = col * SLOT_W, oy = Math.round(row * SLOT_H), sh = Math.floor(SLOT_H);
  ctx.save();
  ctx.beginPath();
  ctx.rect(ox, oy, SLOT_W, sh);
  ctx.clip();

  if (entry.kind !== "graffito") {
    // Soft feathered hand-brushed limewash (album) smear directly on the wall (no sharp rectangular placard).
    const cx = ox + SLOT_W * 0.5, cy = oy + sh * 0.5;
    const rx = SLOT_W * 0.44, ry = sh * 0.42;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    const wash = ctx.createRadialGradient(0, 0, rx * 0.14, 0, 0, rx);
    wash.addColorStop(0, "rgba(232, 221, 198, 0.58)");
    wash.addColorStop(0.58, "rgba(226, 214, 190, 0.36)");
    wash.addColorStop(0.84, "rgba(218, 206, 182, 0.12)");
    wash.addColorStop(1, "rgba(214, 202, 178, 0)");
    ctx.fillStyle = wash;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // Overlapping feathered horizontal bristle streaks so wall masonry/plaster shows organically at edges.
    ctx.lineCap = "round";
    for (let s = 0; s < 18; s++) {
      const frac = (s + 0.5) / 18;
      const distY = Math.abs(frac - 0.5) * 2;
      const edgeFade = Math.max(0, 1 - distY * distY);
      if (edgeFade < 0.08) continue;
      const sy = oy + sh * (0.14 + frac * 0.72) + (hash(slot * 67 + s) - 0.5) * 3;
      const span = SLOT_W * (0.38 + 0.36 * edgeFade) * (0.82 + 0.24 * hash(slot * 31 + s));
      const shift = (hash(slot * 47 + s) - 0.5) * 18;
      const alpha = (0.08 + 0.14 * edgeFade * hash(slot * 83 + s)).toFixed(3);
      ctx.strokeStyle = s % 2 === 0 ? `rgba(236, 226, 204, ${alpha})` : `rgba(220, 209, 186, ${alpha})`;
      ctx.lineWidth = 3.5 + hash(slot * 59 + s) * 4.5;
      ctx.beginPath();
      ctx.moveTo(cx - span * 0.5 + shift, sy);
      ctx.lineTo(cx + span * 0.5 + shift, sy + (hash(slot * 23 + s) - 0.5) * 2.2);
      ctx.stroke();
    }
    const lines = wrapLines(entry.text, entry.kind === "sign" ? 24 : 20, 3);
    const ink = entry.paint === "black_dipinto" ? "rgba(38, 32, 27, 0.90)" : "rgba(148, 32, 22, 0.92)";
    const sizes = lines.length === 1 ? [32] : lines.length === 2 ? [26, 19] : [23, 17, 15];
    const totalH = sizes.reduce((acc, h, idx) => acc + h + (idx > 0 ? 5 : 0), 0);
    let y = cy - totalH * 0.5;
    lines.forEach((line, idx) => {
      const capH = sizes[idx] ?? 15;
      drawRusticaLine(ctx, line, cx, y, capH, SLOT_W - 38, ink, idx === 0 ? 2.8 : 2.1, false, slot * 11 + idx);
      y += capH + 5;
    });
    if (entry.kind === "sign") {
      ctx.strokeStyle = "rgba(148, 38, 26, 0.52)";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(cx - SLOT_W * 0.30, y + 3);
      ctx.lineTo(cx + SLOT_W * 0.30, y + 2.5);
      ctx.stroke();
    }
  } else {
    // Scratched graffiti: transparent background so plaster/stucco shows through, fine incised strokes.
    const lines = wrapLines(entry.text, 26, 3);
    const ink = "rgba(44, 36, 30, 0.78)";
    let y = oy + (lines.length === 1 ? 30 : lines.length === 2 ? 20 : 14);
    lines.forEach((line, idx) => {
      const capH = lines.length <= 2 ? 18 : 15;
      drawRusticaLine(ctx, line, ox + SLOT_W * 0.5, y, capH, SLOT_W - 24, ink, 1.35, true, slot * 17 + idx);
      y += capH + 7;
    });
  }
  ctx.restore();
}

/** Builds a mipmapped RGBA texture atlas containing all supplied city inscriptions (up to 48 slots). */
export function buildInscriptionAtlas(entries: readonly InscriptionAtlasEntry[]): Texture {
  const create = globalThis.document?.createElement?.bind(globalThis.document);
  if (!create) {
    const empty = new DataTexture(new Uint8Array(4), 1, 1, RGBAFormat, UnsignedByteType);
    empty.needsUpdate = true;
    return empty;
  }
  const canvas = create("canvas");
  canvas.width = ATLAS_W;
  canvas.height = ATLAS_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    const empty = new DataTexture(new Uint8Array(4), 1, 1, RGBAFormat, UnsignedByteType);
    empty.needsUpdate = true;
    return empty;
  }
  ctx.clearRect(0, 0, ATLAS_W, ATLAS_H);
  const count = Math.min(entries.length, COLS * ROWS);
  for (let i = 0; i < count; i++) paintSlot(ctx, i, entries[i]!);
  const texture = new CanvasTexture(canvas);
  texture.flipY = false;
  texture.wrapS = ClampToEdgeWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
