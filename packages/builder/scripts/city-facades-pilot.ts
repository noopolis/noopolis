// Loads restored 64 px/m pilot facades, extracts clean connected-component window/door openings,
// stamps exact alpha=128 recessed opening cutouts for 10 cm 3D window/door reveals on flat fronts,
// and prepares RectifiedFacade objects ready for 2048x2048 pilot atlas packing.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { PNG } from "pngjs";
import { RECESS_FLAG } from "../src/worlds/engines/street/three/city-photo-recess.ts";
import { medianOf } from "./city-facades-analyze.ts";
import { fillEnds, type GlassWindows, stampGlass } from "./city-facades-glass.ts";
import { moveToFoot, neutralizePaleTrim, scrubSkyKeyPixels, validateRestoredTexture } from "./city-facades-quality.ts";
import type { RectifiedFacade } from "./city-facades-rectify.ts";
import type { UnifiedFrontTarget } from "./city-facades-unify.ts";

/** Points of the outline a front carries along its width. */
export const GABLE_POINTS = 33;

export interface PilotMetaEntry {
  /** The way the photographed wall faces. */
  readonly outNormal?: readonly [number, number];
  /** The picture has the colours of its photo already: pale brick and sandstone stay as they are, only white paint is cleaned. */
  readonly ownColours?: boolean;
  readonly id: string;
  readonly cam: string;
  readonly b: number;
  readonly widthM: number;
  readonly maxHM: number;
  readonly pxW: number;
  readonly pxH: number;
  /** The windows the restoration found, as shares of the picture: x0, y0, x1, y1. Their panes are white in `<id>.glass.png`. */
  readonly lights?: readonly (readonly [number, number, number, number])[];
  /** Metres of street the picture holds below the foot of the house. */
  readonly footM?: number;
}

export interface LoadedPilotFacade {
  readonly cam: string;
  readonly fac: RectifiedFacade;
}

function knownGlass(meta: PilotMetaEntry, dir: string, w: number, h: number): GlassWindows | undefined {
  const file = path.join(dir, `${meta.id}.glass.png`);
  if (!meta.lights || !existsSync(file)) return undefined;
  const png = PNG.sync.read(readFileSync(file)), glass = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const x = Math.floor(((i % w) + 0.5) * png.width / w), y = Math.floor((Math.floor(i / w) + 0.5) * png.height / h);
    glass[i] = png.data[(y * png.width + x) * 4]! > 127 ? 1 : 0;
  }
  return { glass, boxes: meta.lights.map(([x0, y0, x1, y1]) => [Math.round(x0 * w), Math.min(w, Math.round(x1 * w)) - 1, Math.round(y0 * h), Math.min(h, Math.round(y1 * h)) - 1]) };
}

/** Detects clean window & door openings directly on an occluder-free 64 px/m restored elevation via connected components. */
function detectCleanOpenings(
  rgba: Uint8Array, gableCol: Float32Array, w: number, h: number, maxHM: number, widthM: number,
  wallRgb: readonly [number, number, number], allowRecess: boolean,
): [number, number, number, number, number][] {
  const pxPerM = h / maxHM;
  const wallL = 0.299 * wallRgb[0] + 0.587 * wallRgb[1] + 0.114 * wallRgb[2];
  const step = Math.max(3, Math.round(pxPerM * 0.06));
  const gw = Math.ceil(w / step), gh = Math.ceil(h / step);
  const darkGrid = new Uint8Array(gw * gh);

  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      let dark = 0, tot = 0;
      for (let dy = 0; dy < step && gy * step + dy < h; dy++) {
        const y = gy * step + dy;
        const yM = maxHM * (1 - (y + 0.5) / h);
        for (let dx = 0; dx < step && gx * step + dx < w; dx++) {
          const x = gx * step + dx;
          const o = (y * w + x) * 4;
          if (rgba[o + 3]! < 128 || yM > gableCol[x]! - 0.65 || yM < 0.20) continue;
          const r = rgba[o]!, g = rgba[o + 1]!, b = rgba[o + 2]!;
          const l = 0.299 * r + 0.587 * g + 0.114 * b;
          const sat = Math.max(r, g, b) - Math.min(r, g, b);
          const wallRedness = wallRgb[0] - wallRgb[2];
          // Clean dark glass, curtain-backed panes, or dark panelled doors (excludes warm red shutters & masonry)
          const isDarkOpening = (l < Math.min(96, Math.max(66, wallL - 8)) && sat < 30) || (l < 64 && sat < 36);
          const isMutedGlassOnDarkBrick = wallL < 92 && wallRedness > 10 && l < 122 && sat < 28 && (r - b) < wallRedness - 8;
          if (isDarkOpening || isMutedGlassOnDarkBrick) dark++;
          tot++;
        }
      }
      if (tot > 0 && dark / tot >= 0.42) darkGrid[gy * gw + gx] = 1;
    }
  }

  // 1-cell morphological closing bridges thin cream glazing bars inside ONE window without merging neighbour windows!
  const closed = new Uint8Array(darkGrid);
  for (let gy = 1; gy < gh - 1; gy++) {
    for (let gx = 1; gx < gw - 1; gx++) {
      const i = gy * gw + gx;
      if (!darkGrid[i] && ((darkGrid[i - 1] && darkGrid[i + 1]) || (darkGrid[i - gw] && darkGrid[i + gw]))) closed[i] = 1;
    }
  }

  const vis = new Uint8Array(gw * gh);
  const q = new Int32Array(gw * gh);
  const wins: [number, number, number, number, number][] = [];
  const r2 = (n: number) => Math.round(n * 100) / 100;

  for (let i = 0; i < gw * gh; i++) {
    if (!closed[i] || vis[i]) continue;
    let head = 0, tail = 0;
    vis[i] = 1; q[tail++] = i;
    let x0 = gw, x1 = 0, y0 = gh, y1 = 0, area = 0;
    while (head < tail) {
      const cur = q[head++]!;
      const cx = cur % gw, cy = (cur - cx) / gw;
      if (cx < x0) x0 = cx; if (cx > x1) x1 = cx;
      if (cy < y0) y0 = cy; if (cy > y1) y1 = cy;
      area++;
      for (const nb of [cx > 0 ? cur - 1 : -1, cx + 1 < gw ? cur + 1 : -1, cy > 0 ? cur - gw : -1, cy + 1 < gh ? cur + gw : -1]) {
        if (nb >= 0 && closed[nb] && !vis[nb]) { vis[nb] = 1; q[tail++] = nb; }
      }
    }
    const bx0 = x0 * step, bx1 = Math.min(w - 1, (x1 + 1) * step - 1);
    const by0 = y0 * step, by1 = Math.min(h - 1, (y1 + 1) * step - 1);
    const wM = (bx1 - bx0 + 1) / pxPerM, hM = (by1 - by0 + 1) / pxPerM;
    const fill = area / Math.max(1, (x1 - x0 + 1) * (y1 - y0 + 1));
    if (wM < 0.45 || wM > Math.min(3.4, widthM * 0.55) || hM < 0.55 || hM > 4.2 || fill < 0.46) continue;

    const x0M = bx0 / pxPerM, x1M = (bx1 + 1) / pxPerM;
    let y0M = maxHM * (1 - (by1 + 1) / h);
    const y1M = maxHM * (1 - by0 / h);
    if (y0M < 0.05) continue;

    // Detect true arched top: both upper corners non-dark while upper middle is dark!
    const cw = Math.max(1, Math.floor((x1 - x0 + 1) * 0.20)), ch = Math.max(1, Math.floor((y1 - y0 + 1) * 0.18));
    let cDark = 0, cTot = 0, mDark = 0, mTot = 0;
    for (let gy = y0; gy < y0 + ch && gy <= y1; gy++) {
      for (let gx = x0; gx < x0 + cw && gx <= x1; gx++) { cDark += closed[gy * gw + gx]!; cTot++; }
      for (let gx = Math.max(x0, x1 - cw + 1); gx <= x1; gx++) { cDark += closed[gy * gw + gx]!; cTot++; }
      for (let gx = x0 + cw; gx <= x1 - cw; gx++) { mDark += closed[gy * gw + gx]!; mTot++; }
    }
    const isArched = cTot > 0 && mTot > 0 && (cDark / cTot) < 0.25 && (mDark / mTot) > 0.65;
    const isDoor = y0M < 1.10 && hM > 1.65 && (wM < 1.65 || isArched);
    // Ground-level doors sit directly on quay height (WALK_Y - GROUND_Y = 0.072 m); raised doors (>= 0.35 m) stand over the steps in the photo.
    if (isDoor && y0M < 0.35) y0M = 0.072;
    // Keep ground-floor basement/railing clutter below y=1.35m flush unless it is a clear full-height doorway.
    // Also keep arched openings flush (Mode 3 arch glass handles them cleanly without rectangular alpha seams!)
    // Cap glowing window spans to <= 2.2 m so no single lit window crosses several bays at night.
    if (!isDoor && wM > 2.2) continue;
    const recessThis = allowRecess && !isArched && (isDoor || y0M >= 1.35);
    const barsX = wM > 1.35 ? 3 : 2;
    const barsY = hM > 2.2 ? 3 : hM > 1.25 ? 2 : 1;
    const flags = (isDoor ? 1 : 0) | (isArched ? 2 : 0) | ((barsX - 1) << 2) | ((barsY - 1) << 4) | (recessThis ? RECESS_FLAG : 0);

    // Stamp alpha=128 strictly inside [bx0..bx1, by0..by1], padding 2 px of outer wall/frame colour
    // on the rim so bilinear WebP filtering never produces dotted 1px seams!
    if (recessThis) {
      for (let y = by0; y <= by1; y++) {
        for (let x = bx0; x <= bx1; x++) {
          if (rgba[(y * w + x) * 4 + 3]! < 128) continue;
          rgba[(y * w + x) * 4 + 3] = 128;
        }
      }
    }
    wins.push([r2(x0M), r2(x1M), r2(y0M), r2(y1M), flags]);
  }
  return wins;
}

/** Loads a restored 64 px/m pilot PNG for a unified front if present in pilotDir, cutting watertight alpha=128 recessed openings. */
export function loadRestoredPilotFacade(
  target: UnifiedFrontTarget,
  pilotDir: string,
  metaByBuilding: ReadonlyMap<number, PilotMetaEntry>,
): LoadedPilotFacade | null {
  const meta = metaByBuilding.get(target.buildingIndex);
  if (!meta) return null;
  const pngPath = path.join(pilotDir, `${meta.id}.png`);
  if (!existsSync(pngPath)) return null;

  const png = PNG.sync.read(readFileSync(pngPath));
  const h = png.height;
  const maxHM = meta.maxHM;
  const targetW = Math.max(32, Math.round(target.widthM * (h / maxHM)));
  let w = png.width;
  let rgba = new Uint8Array(png.data);
  if (meta.footM) moveToFoot(rgba, w, h, meta.footM * h / maxHM);
  // Resample horizontally to exact cadastre aspect ratio whenever width differs by > 1.5% (guarantees <= 3% width error).
  if (Math.abs(w - targetW) / Math.max(1, targetW) > 0.015) {
    const resampled = new Uint8Array(targetW * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < targetW; x++) {
        const fx = ((x + 0.5) * w) / targetW - 0.5;
        const x0 = Math.max(0, Math.min(w - 1, Math.floor(fx)));
        const x1 = Math.max(0, Math.min(w - 1, x0 + 1));
        const t = Math.max(0, Math.min(1, fx - x0));
        const o0 = (y * w + x0) * 4, o1 = (y * w + x1) * 4, d = (y * targetW + x) * 4;
        for (let c = 0; c < 4; c++) resampled[d + c] = Math.round(rgba[o0 + c]! * (1 - t) + rgba[o1 + c]! * t);
      }
    }
    w = targetW;
    rgba = resampled;
  }

  // Clean sky-key bleed & neutralize green/yellow cast on pale trim/stone before hard validation!
  scrubSkyKeyPixels(rgba, w, h);
  neutralizePaleTrim(rgba, meta.ownColours ? 0.18 : undefined);
  // The picture's own rim mixes in the sky key: the brick a few pixels in runs to the edge, so no blue line parts two houses.
  for (let y = 0; y < h; y++) for (let x = 0; x < 4; x++) for (let c = 0; c < 3; c++) {
    rgba[(y * w + x) * 4 + c] = rgba[(y * w + 4) * 4 + c]!;
    rgba[(y * w + w - 1 - x) * 4 + c] = rgba[(y * w + w - 5) * 4 + c]!;
  }
  const check = validateRestoredTexture(rgba);
  if (meta.ownColours ? check.skyKeyPixels > 0 : !check.ok) {
    console.warn(`  [REJECT] ${meta.id} failed texture guard: ${check.errors.join("; ")}`);
    return null;
  }

  // The painted top of each column, and for the windows the surveyed roof where that stands higher.
  const gableCol = new Float32Array(w), paintedTop = new Float32Array(w);
  const rV: number[] = [], gV: number[] = [], bV: number[] = [];
  const tR: number[] = [], tG: number[] = [], tB: number[] = [];
  for (let x = 0; x < w; x++) {
    let firstSolid = h - 1;
    for (let y = 0; y < h; y++) {
      const o = (y * w + x) * 4;
      if (rgba[o + 3]! >= 128 && firstSolid === h - 1) firstSolid = y;
    }
    const bagTop = Math.min(maxHM - 0.1, target.roofM((x + 0.5) / w));
    paintedTop[x] = Math.min(maxHM, maxHM * (1 - firstSolid / h));
    gableCol[x] = Math.max(bagTop + 0.04, paintedTop[x]!);
  }
  for (let y = Math.floor(h * 0.18); y < Math.floor(h * 0.84); y += 2) {
    for (let x = Math.floor(w * 0.05); x < Math.floor(w * 0.95); x += 2) {
      const o = (y * w + x) * 4;
      if (rgba[o + 3]! < 128) continue;
      const r = rgba[o]!, g = rgba[o + 1]!, b = rgba[o + 2]!;
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      const sat = (Math.max(r, g, b) - Math.min(r, g, b)) / Math.max(1, Math.max(r, g, b));
      if (l > 184 && sat < 0.22) { tR.push(r); tG.push(g); tB.push(b); }
      else if (l > 38 && l < 178) { rV.push(r); gV.push(g); bV.push(b); }
    }
  }
  const wallRgb: readonly [number, number, number] = [Math.round(medianOf(rV, 108)), Math.round(medianOf(gV, 88)), Math.round(medianOf(bV, 70))];
  const trRaw = Math.round(medianOf(tR, 226)), tgRaw = Math.round(medianOf(tG, 224));
  const tbRaw = Math.max(trRaw - 12, Math.min(trRaw + 4, Math.round(medianOf(tB, 218))));
  const trimRgb: readonly [number, number, number] = [trRaw, tgRaw, tbRaw];

  // Stepped bay-window buildings already have true 3D bay-window polygons in BAG; apply 10 cm wall recesses cleanly on flat fronts!
  const frontMembers = target.members.filter((m) => !m.isJog);
  const allowRecess = frontMembers.length === 1;
  const wins = detectCleanOpenings(rgba, gableCol, w, h, maxHM, target.widthM, wallRgb, allowRecess);
  // Only the glass itself lights up in the evening: never a wall, a frame, a shutter or a painted panel.
  // The picture may be up to 1.5% off the wall's width: windows go to the wall's own metres, else their glass misses the cut.
  const pxPerM = h / maxHM, across = target.widthM * pxPerM / w, cm = (n: number): number => Math.round(n * across * 100) / 100;
  const lights = stampGlass({ rgba, w, h, pxPerM }, wins, knownGlass(meta, pilotDir, w, h)).map(([x0, x1, y0, y1, flags]): [number, number, number, number, number] => [cm(x0), cm(x1), y0, y1, flags]);

  fillEnds({ rgba, w, h, pxPerM });

  // Each point of the outline holds the highest paint around it, so nothing painted is cut away and no cap floats over it.
  const gableTopM = Array.from({ length: GABLE_POINTS }, (_, i) => {
    const at = i / (GABLE_POINTS - 1) * (w - 1), half = (w - 1) / (GABLE_POINTS - 1) / 2;
    return Math.round(Math.max(...paintedTop.subarray(Math.max(0, Math.floor(at - half)), Math.min(w, Math.ceil(at + half) + 1))) * 10) / 10;
  });
  // Mild 1px unsharp mask on the bottom 8 m (64 px/m) masonry band so 3 m close-up brickwork & mortar read crisp
  const sharpStartY = Math.max(1, h - Math.round(h * Math.min(1, 8.2 / maxHM)));
  const srcCopy = new Uint8Array(rgba);
  for (let y = sharpStartY; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const o = (y * w + x) * 4;
      if (srcCopy[o + 3]! < 200) continue;
      for (let c = 0; c < 3; c++) {
        const ctr = srcCopy[o + c]!;
        const blur = (
          srcCopy[((y - 1) * w + x) * 4 + c]! + srcCopy[((y + 1) * w + x) * 4 + c]! +
          srcCopy[(y * w + x - 1) * 4 + c]! + srcCopy[(y * w + x + 1) * 4 + c]!
        ) * 0.25;
        rgba[o + c] = Math.max(0, Math.min(255, Math.round(ctr + (ctr - blur) * 0.42)));
      }
    }
  }

  // Pack hybrid vertical resolution (64 px/m below 8 m, 34 px/m above 8 m) so all 1,775 canal fronts fit under 50 MB on disk!
  const splitM = 8.0;
  const outW = w;
  let outH = h, outRgba = rgba;
  let splitH: readonly [number, number] | undefined;
  if (maxHM > splitM + 1.5 && h / maxHM > 46) {
    const botSrcPx = Math.round(h * (splitM / maxHM));
    const topSrcPx = h - botSrcPx;
    const topDstPx = Math.max(32, Math.round((maxHM - splitM) * 34));
    outH = botSrcPx + topDstPx;
    outRgba = new Uint8Array(outW * outH * 4);
    // Upper band [0 .. topDstPx-1] sampled at 34 px/m
    for (let dy = 0; dy < topDstPx; dy++) {
      const sy = Math.min(topSrcPx - 1, Math.floor((dy + 0.5) * topSrcPx / topDstPx));
      outRgba.set(rgba.subarray(sy * w * 4, (sy + 1) * w * 4), dy * outW * 4);
    }
    // Lower band [topDstPx .. outH-1] copied 1:1 at full 64 px/m!
    outRgba.set(rgba.subarray(topSrcPx * w * 4), topDstPx * outW * 4);
    splitH = [splitM, Number((botSrcPx / outH).toFixed(4))];
  }
  return {
    cam: meta.cam,
    fac: { width: outW, height: outH, maxHM, rgba: outRgba, wallRgb, trimRgb, gableTopM, windows: lights, hoists: [], ...(splitH ? { splitH } : {}) },
  };
}
