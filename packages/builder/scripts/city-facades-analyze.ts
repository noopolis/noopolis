// Facade analysis helpers extracted from city-facades-rectify.ts:
// - true gable parapet silhouette detection above 3D BAG roof lines
// - per-plot brick/trim RGB measurement, window/door grid detection, and verified glass-pane masking.

export interface TargetFrontEdge {
  readonly buildingIndex: number;
  readonly edgeIndex: number;
  readonly leftPt: readonly [number, number];
  readonly rightPt: readonly [number, number];
  readonly outNormal: readonly [number, number];
  readonly flip: boolean;
  readonly widthM: number;
  readonly roofM: (t: number) => number;
}

export interface PlotStats {
  readonly wallRgb: readonly [number, number, number];
  readonly trimRgb: readonly [number, number, number];
  readonly windows: readonly (readonly [number, number, number, number, number])[];
  readonly hoistX: number | null;
}

export function medianOf(values: number[], fallback: number): number {
  if (!values.length) return fallback;
  values.sort((a, b) => a - b);
  return values[Math.floor(values.length * 0.5)]!;
}

/** Detects the true gable parapet top above the 3D BAG roof line and strips sky/twig fringes. */
export function detectGableTop(rgb: Float32Array, edge: TargetFrontEdge, w: number, h: number, maxHM: number): Float32Array {
  const raw = new Float32Array(w);
  const pxPerM = h / Math.max(1, maxHM);
  const needRun = Math.max(2, Math.round(0.22 * pxPerM));
  const erodePx = Math.max(1, Math.round(0.08 * pxPerM));
  for (let x = 0; x < w; x++) {
    const bagTop = Math.min(maxHM - 0.2, edge.roofM((x + 0.5) / w));
    const maxSearch = Math.min(maxHM - 0.2, bagTop + 2.7);
    const yStart = Math.max(0, Math.floor(h * (1 - maxSearch / maxHM)));
    const yBag = Math.min(h - 1, Math.floor(h * (1 - Math.max(2.0, bagTop - 0.4) / maxHM)));
    let hitY = Math.min(h - 1, Math.floor(h * (1 - bagTop / maxHM))), solidRun = 0;
    for (let y = yStart; y <= yBag; y++) {
      const m = (y * w + x) * 3;
      const r = rgb[m]!, g = rgb[m + 1]!, b = rgb[m + 2]!;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      // Strict sky detector: rejects pale blue, overcast white-grey, and twig-mixed sky pixels.
      const isSky = (b >= r - 6 && lum > 152) || (lum > 182 && b >= r - 14) || (b > r + 6 && lum > 115);
      if (!isSky) { if (++solidRun >= needRun) { hitY = y - needRun + 1; break; } } else solidRun = 0;
    }
    raw[x] = Math.max(bagTop + 0.04, maxHM * (1 - (hitY + erodePx) / h));
  }
  const rad = Math.max(3, Math.round(0.24 * (w / Math.max(1, edge.widthM))));
  const smooth = new Float32Array(w);
  const buf: number[] = [];
  for (let x = 0; x < w; x++) {
    const bagTop = Math.min(maxHM - 0.15, edge.roofM((x + 0.5) / w));
    buf.length = 0;
    for (let dx = -rad; dx <= rad; dx++) buf.push(raw[Math.max(0, Math.min(w - 1, x + dx))]!);
    buf.sort((a, b) => a - b);
    smooth[x] = Math.max(bagTop + 0.04, buf[Math.floor(buf.length * 0.42)]!);
  }
  // Prevent sudden corner-edge cliffs (e.g. a narrow BAG roof step at x=0 or x=w-1) from hanging a vertical cap down the wall.
  const medGable = medianOf(Array.from(smooth), 8);
  const minFloor = Math.max(3.5, medGable - 3.2);
  for (let x = 0; x < w; x++) if (smooth[x]! < minFloor) smooth[x] = minFloor;
  return smooth;
}

/** Flood-fills from the top sky down into any residual blue/white sky pockets trapped between ornate gable scrolls. */
export function buildSkyCutoutMask(rgb: Float32Array, gableTop: Float32Array, edge: TargetFrontEdge, w: number, h: number, maxHM: number): Uint8Array {
  const sky = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0, tail = 0;
  for (let x = 0; x < w; x++) {
    const yCut = Math.min(h - 1, Math.max(0, Math.floor(h * (1 - gableTop[x]! / maxHM))));
    for (let y = 0; y <= yCut; y++) {
      const idx = y * w + x;
      if (!sky[idx]) { sky[idx] = 1; queue[tail++] = idx; }
    }
  }
  // Flood only above the 3D BAG roof line (never cut below the real 3D BAG wall!)
  while (head < tail) {
    const cur = queue[head++]!;
    const cx = cur % w, cy = (cur - cx) / w;
    const bagFloor = edge.roofM((cx + 0.5) / w) + 0.05;
    const minYForCol = Math.min(h - 1, Math.floor(h * (1 - bagFloor / maxHM)));
    const nbs = [
      cx > 0 ? cur - 1 : -1,
      cx + 1 < w ? cur + 1 : -1,
      cy > 0 ? cur - w : -1,
      cy + 1 <= minYForCol ? cur + w : -1,
    ];
    for (const nb of nbs) {
      if (nb < 0 || sky[nb]) continue;
      const m = nb * 3;
      const r = rgb[m]!, g = rgb[m + 1]!, b = rgb[m + 2]!;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const skyLike = (b >= r - 4 && lum > 148) || (b > r + 6 && lum > 112) || (lum > 195 && b >= r - 12);
      if (skyLike) { sky[nb] = 1; queue[tail++] = nb; }
    }
  }
  // 1-pixel dilation of sky mask downward only where above BAG roof line
  const out = new Uint8Array(sky);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (sky[idx]) continue;
      const yM = maxHM * (1 - (y + 0.5) / h);
      if (sky[idx - w] && yM > edge.roofM((x + 0.5) / w) + 0.05) {
        const m = idx * 3;
        const r = rgb[m]!, g = rgb[m + 1]!, b = rgb[m + 2]!;
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        if (lum > 140 && b >= r - 12) out[idx] = 1;
      }
    }
  }
  return out;
}

/** Measures masonry/trim RGB and detects real window/door openings and verified glass pixels on one plot slice. */
export function analyzePlotSlice(
  rgb: Float32Array, gableTop: Float32Array, glassOut: Uint8Array,
  fullW: number, h: number, maxHM: number, pxPerM: number, px0: number, px1: number,
): PlotStats {
  const pw = px1 - px0;
  const widthM = pw / pxPerM;
  const rV: number[] = [], gV: number[] = [], bV: number[] = [];
  const tR: number[] = [], tG: number[] = [], tB: number[] = [];
  for (let y = 0; y < h; y++) {
    const yM = maxHM * (1 - (y + 0.5) / h);
    if (yM < 2.0) continue;
    for (let lx = 2; lx < pw - 2; lx++) {
      const gx = px0 + lx;
      if (yM > gableTop[gx]! - 1.1) continue;
      const m = (y * fullW + gx) * 3;
      const r = rgb[m]!, g = rgb[m + 1]!, b = rgb[m + 2]!;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const sat = (Math.max(r, g, b) - Math.min(r, g, b)) / Math.max(1, Math.max(r, g, b));
      if (lum > 182 && sat < 0.22) { tR.push(r); tG.push(g); tB.push(b); }
      else if (lum > 42 && lum < 178 && r >= b + 2 && r >= g - 2) { rV.push(r); gV.push(g); bV.push(b); }
    }
  }
  const wallRgb: readonly [number, number, number] = [Math.round(medianOf(rV, 118)), Math.round(medianOf(gV, 94)), Math.round(medianOf(bV, 76))];
  const trimRgb: readonly [number, number, number] = [Math.round(medianOf(tR, 232)), Math.round(medianOf(tG, 228)), Math.round(medianOf(tB, 214))];
  const wallLum = 0.299 * wallRgb[0] + 0.587 * wallRgb[1] + 0.114 * wallRgb[2];
  const wallWarmth = wallRgb[0] - wallRgb[2];

  const score = new Float32Array(pw * h);
  const glass = new Uint8Array(pw * h);
  for (let y = 0; y < h; y++) {
    const yM = maxHM * (1 - (y + 0.5) / h);
    if (yM < 0.3) continue;
    for (let lx = 0; lx < pw; lx++) {
      const gx = px0 + lx;
      if (yM > gableTop[gx]! - 0.9) continue;
      const m = (y * fullW + gx) * 3;
      const r = rgb[m]!, g = rgb[m + 1]!, b = rgb[m + 2]!;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const dWall = Math.hypot(r - wallRgb[0], g - wallRgb[1], b - wallRgb[2]);
      const warmth = r - b;
      const isBrick = dWall < 27 && lum > wallLum - 25 && lum < wallLum + 35 && (wallWarmth < 10 || warmth > wallWarmth * 0.52);
      if (!isBrick) {
        const dark = lum < wallLum - 20 ? 1.0 : 0;
        const brightFrame = lum > wallLum + 36 && Math.abs(r - b) < 28 ? 0.65 : 0;
        const coolGlass = wallWarmth >= 10 && warmth < wallWarmth * 0.55 && dWall > 22 && lum < 175 ? 0.9 : 0;
        score[y * pw + lx] = Math.max(dark, brightFrame, coolGlass, dWall > 38 && lum < 175 ? 0.7 : 0);
        if ((dark > 0 || (coolGlass > 0 && lum < 155)) && lum < 158) glass[y * pw + lx] = 1;
      }
    }
  }

  // Column projection
  const colProf = new Float32Array(pw);
  for (let lx = 0; lx < pw; lx++) {
    const gx = px0 + lx;
    const yTopM = Math.min(13.0, gableTop[gx]! - 1.6);
    const y0 = Math.max(0, Math.floor(h * (1 - yTopM / maxHM)));
    const y1 = Math.min(h - 1, Math.floor(h * (1 - 1.9 / maxHM)));
    let s = 0, c = 0;
    for (let y = y0; y <= y1; y++) { s += score[y * pw + lx]!; c++; }
    colProf[lx] = c > 0 ? s / c : 0;
  }
  const colS = new Float32Array(pw);
  for (let lx = 0; lx < pw; lx++) {
    let s = 0, c = 0;
    for (let dx = -2; dx <= 2; dx++) { const xx = lx + dx; if (xx >= 0 && xx < pw) { s += colProf[xx]!; c++; } }
    colS[lx] = s / c;
  }
  const cols: [number, number][] = [];
  const rawCols: [number, number][] = [];
  let inC = false, cs = 0;
  for (let lx = 1; lx < pw - 1; lx++) {
    const active = colS[lx]! > 0.28;
    if (!inC && active) { inC = true; cs = lx; }
    else if (inC && (!active || lx === pw - 2)) {
      inC = false;
      const ce = active ? lx : lx - 1;
      if ((ce - cs + 1) / pxPerM >= 0.55) rawCols.push([cs, ce]);
    }
  }
  for (const [a, b] of rawCols) {
    const stack: [number, number][] = [[a, b]];
    while (stack.length) {
      const [c0, c1] = stack.pop()!;
      const wM = (c1 - c0 + 1) / pxPerM;
      if (wM <= 2.35) { if (wM >= 0.55) cols.push([c0, c1]); continue; }
      const m0 = c0 + Math.floor((c1 - c0) * 0.22), m1 = c0 + Math.floor((c1 - c0) * 0.78);
      let minV = Infinity, minX = Math.floor((c0 + c1) / 2);
      for (let x = m0; x <= m1; x++) if (colS[x]! < minV) { minV = colS[x]!; minX = x; }
      stack.push([minX + 2, c1]); stack.push([c0, minX - 2]);
    }
  }
  cols.sort((a, b) => a[0] - b[0]);

  // Row projection
  const rowProf = new Float32Array(h);
  for (let y = 0; y < h; y++) {
    let s = 0, c = 0;
    for (const [c0, c1] of cols) for (let lx = c0; lx <= c1; lx++) { s += score[y * pw + lx]!; c++; }
    rowProf[y] = c > 0 ? s / c : 0;
  }
  const rowS = new Float32Array(h);
  for (let y = 0; y < h; y++) {
    let s = 0, c = 0;
    for (let dy = -2; dy <= 2; dy++) { const yy = y + dy; if (yy >= 0 && yy < h) { s += rowProf[yy]!; c++; } }
    rowS[y] = s / c;
  }
  const rows: [number, number][] = [];
  const rawRows: [number, number][] = [];
  let inR = false, rs = 0;
  for (let y = 0; y < h; y++) {
    const active = rowS[y]! > 0.34;
    if (!inR && active) { inR = true; rs = y; }
    else if (inR && (!active || y === h - 1)) {
      inR = false;
      const re = active ? y : y - 1;
      if ((re - rs + 1) / pxPerM >= 0.75) rawRows.push([rs, re]);
    }
  }
  for (const [a, b] of rawRows) {
    const stack: [number, number][] = [[a, b]];
    while (stack.length) {
      const [r0, r1] = stack.pop()!;
      const hM = (r1 - r0 + 1) / pxPerM;
      if (hM <= 3.7) { if (hM >= 0.75) rows.push([r0, r1]); continue; }
      const m0 = r0 + Math.floor((r1 - r0) * 0.25), m1 = r0 + Math.floor((r1 - r0) * 0.75);
      let minV = Infinity, minY = Math.floor((r0 + r1) / 2);
      for (let y = m0; y <= m1; y++) if (rowS[y]! < minV) { minV = rowS[y]!; minY = y; }
      stack.push([minY + 2, r1]); stack.push([r0, minY - 2]);
    }
  }
  rows.sort((a, b) => a[0] - b[0]);

  const windows: [number, number, number, number, number][] = [];
  const round2 = (n: number) => Math.round(n * 100) / 100;
  for (const [r0, r1] of rows) {
    for (const [c0, c1] of cols) {
      let s = 0, gCnt = 0, c = 0;
      for (let y = r0; y <= r1; y++) for (let lx = c0; lx <= c1; lx++) {
        s += score[y * pw + lx]!; gCnt += glass[y * pw + lx]!; c++;
      }
      if (c === 0 || s / c < 0.34 || gCnt / c < 0.22) continue;

      // Tighten each individual window's 4 borders directly onto its real dark inner glass opening
      // (trims loose brick or bright cream outer frame so the glass sits exact inside the real frame!).
      let wc0 = c0, wc1 = c1, wr0 = r0, wr1 = r1;
      const colGlassFrac = (lx: number): number => {
        let g = 0;
        for (let y = wr0; y <= wr1; y++) g += glass[y * pw + lx]!;
        return g / Math.max(1, wr1 - wr0 + 1);
      };
      const rowGlassFrac = (y: number): number => {
        let g = 0;
        for (let lx = wc0; lx <= wc1; lx++) g += glass[y * pw + lx]!;
        return g / Math.max(1, wc1 - wc0 + 1);
      };
      while (wc0 < wc1 && colGlassFrac(wc0) < 0.26) wc0++;
      while (wc1 > wc0 && colGlassFrac(wc1) < 0.26) wc1--;
      while (wr0 < wr1 && rowGlassFrac(wr0) < 0.26) wr0++;
      while (wr1 > wr0 && rowGlassFrac(wr1) < 0.26) wr1--;

      const wM = (wc1 - wc0 + 1) / pxPerM;
      const y0M = maxHM * (1 - (wr1 + 1) / h), y1M = maxHM * (1 - wr0 / h);
      const hM = y1M - y0M;
      const midGx = px0 + Math.floor((wc0 + wc1) / 2);
      if (wM < 0.44 || hM < 0.56 || y0M < 0.25 || y1M > gableTop[midGx]! - 0.75) continue;
      const isDoor = y0M < 0.95 && hM > 1.75 && wM < 1.55 && (wc0 < pw * 0.25 || wc1 > pw * 0.75);
      // Detect true arched windows by checking if top-left & top-right corners are solid wall/stone while top-centre is dark glass!
      const cw = Math.max(1, Math.floor((wc1 - wc0 + 1) * 0.18)), ch = Math.max(1, Math.floor((wr1 - wr0 + 1) * 0.16));
      let cornerGlass = 0, centerGlass = 0, cCnt = 0, mCnt = 0;
      for (let y = wr0; y < wr0 + ch; y++) {
        for (let lx = wc0; lx < wc0 + cw; lx++) { cornerGlass += glass[y * pw + lx]!; cCnt++; }
        for (let lx = wc1 - cw + 1; lx <= wc1; lx++) { cornerGlass += glass[y * pw + lx]!; cCnt++; }
        for (let lx = wc0 + cw; lx <= wc1 - cw; lx++) { centerGlass += glass[y * pw + lx]!; mCnt++; }
      }
      const cornerArched = cCnt > 0 && mCnt > 0 && (cornerGlass / cCnt) < 0.28 && (centerGlass / mCnt) > 0.55;
      const isArched = cornerArched || (wM > 1.45 && hM > 2.0);
      const barsX = wM > 1.35 ? 3 : 2;
      const barsY = hM > 2.2 ? 3 : hM > 1.25 ? 2 : 1;
      const flags = (isDoor ? 1 : 0) | (isArched ? 2 : 0) | ((barsX - 1) << 2) | ((barsY - 1) << 4);
      windows.push([round2((px0 + wc0) / pxPerM), round2((px0 + wc1 + 1) / pxPerM), round2(y0M), round2(y1M), flags]);
    }
  }
  void glassOut;

  const midTop = gableTop[Math.min(fullW - 1, px0 + Math.floor(pw / 2))]!;
  const hoistX = widthM < 7.8 && midTop > 10.5 ? round2((px0 + pw * 0.5) / pxPerM) : null;
  return { wallRgb, trimRgb, windows, hoistX };
}
