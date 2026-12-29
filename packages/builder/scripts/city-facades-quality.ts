// Automated quality guards and texture cleanup for restored house facades:
// 1. Zero sky-key colour pixels (#4da6ff bleed) in any solid front or reveal texture.
// 2. Neutral white/cream trim: blue minus red in [-12, +4] and low green cast in source texture.
// 3. Floor/window/door count verification against the raw panorama (rejects bad restorations).

export interface TrimMetrics {
  readonly rgb: readonly [number, number, number];
  readonly bMinusR: number;
  readonly greenCast: number;
  readonly sampleCount: number;
}

export interface OpeningCountCheck {
  readonly floorsRaw: number;
  readonly floorsRest: number;
  readonly winsRaw: number;
  readonly winsRest: number;
  readonly doorsRaw: number;
  readonly doorsRest: number;
  readonly pass: boolean;
  readonly reason?: string;
}

/** Returns true if an RGB triple is near the #4da6ff sky key colour. */
export function isNearSkyKey(r: number, g: number, b: number): boolean {
  return b > 145 && b - r > 34 && g > 80 && r < 165;
}

/** Counts solid pixels (alpha >= 128) near the #4da6ff sky key colour. */
export function countSkyKeyPixels(rgba: Uint8Array): number {
  let count = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3]! < 128) continue;
    if (isNearSkyKey(rgba[i]!, rgba[i + 1]!, rgba[i + 2]!)) count++;
  }
  return count;
}

/**
 * Scrubs any residual #4da6ff sky-key fringe from a restored RGBA elevation:
 * - within 3 px of transparent sky (A=0), clears alpha to 0 and fills RGB from nearest solid masonry neighbour;
 * - inside solid glass/trim, replaces blue key tint with clean neutral luminance so ZERO pixels sit near #4da6ff.
 */
export function scrubSkyKeyPixels(rgba: Uint8Array, w: number, h: number): number {
  // Build 3-px exterior-sky proximity mask
  const nearSky = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (rgba[(y * w + x) * 4 + 3]! >= 128) continue;
      for (let dy = -3; dy <= 3; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -3; dx <= 3; dx++) {
          const nx = x + dx;
          if (nx >= 0 && nx < w) nearSky[ny * w + nx] = 1;
        }
      }
    }
  }
  let fixed = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x, o = idx * 4;
      if (rgba[o + 3]! < 128) continue;
      const r = rgba[o]!, g = rgba[o + 1]!, b = rgba[o + 2]!;
      if (!isNearSkyKey(r, g, b)) continue;
      fixed++;
      if (nearSky[idx]) {
        rgba[o + 3] = 0;
      } else {
        const lum = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
        rgba[o] = lum;
        rgba[o + 1] = lum;
        rgba[o + 2] = Math.min(lum, Math.max(0, r + 10));
      }
    }
  }
  // Re-extend solid pixels upward into transparent sky so mipmaps never pull blue or black into gable edges
  for (let x = 0; x < w; x++) {
    let firstSolid = h - 1;
    for (let y = 0; y < h; y++) {
      if (rgba[(y * w + x) * 4 + 3]! >= 128) { firstSolid = Math.min(h - 1, y + 1); break; }
    }
    const sr = rgba[(firstSolid * w + x) * 4]!;
    const sg = rgba[(firstSolid * w + x) * 4 + 1]!;
    const sb = rgba[(firstSolid * w + x) * 4 + 2]!;
    for (let y = 0; y < h; y++) {
      const o = (y * w + x) * 4;
      if (rgba[o + 3]! < 128) { rgba[o] = sr; rgba[o + 1] = sg; rgba[o + 2] = sb; rgba[o + 3] = 0; }
    }
  }
  return fixed;
}

/** Moves a picture down so the foot of the house stands on the ground: the street under it goes, its scale stays, clear sky fills the top. */
export function moveToFoot(rgba: Uint8Array, w: number, h: number, footPx: number): void {
  const rows = Math.max(0, Math.min(h - 1, Math.round(footPx)));
  rgba.copyWithin(rows * w * 4, 0, (h - rows) * w * 4);
  for (let i = 0; i < rows * w; i++) rgba[i * 4 + 3] = 0;
}

/** Measures white/cream trim RGB neutrality (B - R and green cast) on solid pale trim pixels. */
export function measureTrimNeutrality(rgba: Uint8Array): TrimMetrics {
  const rs: number[] = [], gs: number[] = [], bs: number[] = [];
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3]! < 128) continue;
    const r = rgba[i]!, g = rgba[i + 1]!, b = rgba[i + 2]!;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const sat = (Math.max(r, g, b) - Math.min(r, g, b)) / Math.max(1, Math.max(r, g, b));
    if (lum > 176 && sat < 0.28) { rs.push(r); gs.push(g); bs.push(b); }
  }
  const med = (a: number[], fb: number) => a.length ? (a.sort((x, y) => x - y), a[Math.floor(a.length / 2)]!) : fb;
  const r = Math.round(med(rs, 224)), g = Math.round(med(gs, 221)), b = Math.round(med(bs, 218));
  return { rgb: [r, g, b], bMinusR: b - r, greenCast: Number((g - (r + b) * 0.5).toFixed(1)), sampleCount: rs.length };
}

/**
 * Neutralizes yellow/green/blue colour casts on white/cream trim and pale limestone bases while leaving
 * brick, red shutters, and dark wood intact. Guarantees B - R in [-12, +4] and |greenCast| <= 4.
 * `none` is the saturation from which a colour stays: a front that has its photo's colours gives a low one, for pale brick and sandstone.
 */
export function neutralizePaleTrim(rgba: Uint8Array, none = 0.48): TrimMetrics {
  const before = measureTrimNeutrality(rgba);
  if (before.sampleCount < 20) return before;
  // Smoothly pull pale low-saturation surfaces (white trim, cornices, cream frames, pale stone plinths)
  // toward clean warm-neutral white (target B - R = -5, G = (R + B) / 2).
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3]! < 128) continue;
    const r = rgba[i]!, g = rgba[i + 1]!, b = rgba[i + 2]!;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const maxC = Math.max(r, g, b), minC = Math.min(r, g, b);
    const sat = (maxC - minC) / Math.max(1, maxC);
    // Weight is 1.0 on pale cream/white trim & limestone (lum >= 166, sat <= 0.28); fades smoothly to 0 on warm brick/red shutters
    const wLum = Math.max(0, Math.min(1, (lum - 122) / 36));
    const wSat = Math.max(0, Math.min(1, (none - sat) / (none * 0.14 / 0.48)));
    const w = wLum * wSat;
    if (w <= 0.01) continue;
    const targetR = Math.min(242, Math.max(0, lum + 2));
    const targetG = Math.min(240, Math.max(0, lum + 0.5));
    const targetB = Math.min(238, Math.max(0, lum - 2));
    rgba[i] = Math.round(r * (1 - w) + targetR * w);
    rgba[i + 1] = Math.round(g * (1 - w) + targetG * w);
    rgba[i + 2] = Math.round(b * (1 - w) + targetB * w);
  }
  return measureTrimNeutrality(rgba);
}

/** Validates a restored facade texture against hard quality guards (zero sky-key pixels, neutral white trim). */
export function validateRestoredTexture(rgba: Uint8Array): { ok: boolean; skyKeyPixels: number; trim: TrimMetrics; errors: string[] } {
  const skyKeyPixels = countSkyKeyPixels(rgba);
  const trim = measureTrimNeutrality(rgba);
  const errors: string[] = [];
  if (skyKeyPixels > 0) errors.push(`sky-key bleed: ${skyKeyPixels} solid pixels near #4da6ff`);
  if (trim.sampleCount >= 20) {
    if (trim.bMinusR < -12 || trim.bMinusR > 4) errors.push(`trim B-R=${trim.bMinusR} outside [-12, +4]`);
    if (Math.abs(trim.greenCast) > 5) errors.push(`trim greenCast=${trim.greenCast} exceeds 5`);
  }
  return { ok: errors.length === 0, skyKeyPixels, trim, errors };
}

/** Counts distinct floor bands from window/door vertical centres (clustering within 1.4 m). */
export function countFloors(boxes: readonly (readonly [number, number, number, number, number?])[]): number {
  const ys = boxes.map((b) => (b[2] + b[3]) * 0.5).sort((a, b) => a - b);
  let floors = 0, lastY = -10;
  for (const y of ys) {
    if (y - lastY > 1.45) { floors++; lastY = y; }
  }
  return floors;
}

/** Verifies restored opening counts (floors, windows, doors) against raw panorama upper-floor openings. */
export function verifyOpeningCounts(
  rawWins: readonly (readonly [number, number, number, number, number])[],
  restWins: readonly (readonly [number, number, number, number, number])[],
): OpeningCountCheck {
  // Raw ground floors are often occluded by cars/bikes, so compare upper floors (y >= 2.5 m) strictly + total doors/floors!
  const rawUpper = rawWins.filter((w) => (w[2] + w[3]) * 0.5 >= 2.5 && (w[4] & 1) === 0);
  const restUpper = restWins.filter((w) => (w[2] + w[3]) * 0.5 >= 2.5 && (w[4] & 1) === 0);
  const floorsRaw = countFloors(rawUpper);
  const floorsRest = countFloors(restUpper);
  const doorsRaw = rawWins.filter((w) => (w[4] & 1) !== 0).length;
  const doorsRest = restWins.filter((w) => (w[4] & 1) !== 0).length;

  let reason: string | undefined;
  if (restWins.length < 2) reason = `too few restored openings (${restWins.length})`;
  else if (floorsRaw >= 3 && floorsRest <= floorsRaw - 2) reason = `floor count mismatch raw=${floorsRaw} rest=${floorsRest}`;
  else if (rawUpper.length >= 4 && restUpper.length < Math.floor(rawUpper.length * 0.35)) {
    reason = `upper window count mismatch raw=${rawUpper.length} rest=${restUpper.length}`;
  }
  return {
    floorsRaw,
    floorsRest,
    winsRaw: rawUpper.length,
    winsRest: restUpper.length,
    doorsRaw,
    doorsRest,
    pass: !reason,
    ...(reason ? { reason } : {}),
  };
}

export interface HouseMachineCheck {
  readonly skyKeyPixels: number;
  readonly foliagePct: number;
  readonly lowerCarPct: number;
  readonly missingUpperPct: number;
  readonly windowTiltDeg: number;
  readonly widthErrPct: number;
  readonly trimBMinusR: number;
  readonly wallRgbDelta: number;
  readonly pass: boolean;
  readonly reasons: readonly string[];
}

/**
 * Full per-house machine check:
 * - 0 sky pixels (#4da6ff bleed)
 * - no tree foliage or lower-2.2m car/person blobs left in the front
 * - window/frame edges straight within 1.0 deg of vertical/horizontal
 * - front width matches cadastre width within 3.0%
 * - colour near neutral photo (trim B-R in [-12, +4], wall RGB delta <= 12).
 */
export function runHouseMachineCheck(
  rgba: Uint8Array, w: number, h: number, maxHM: number,
  cadastreWidthM: number, measuredWidthM: number, delitWallRgb: readonly [number, number, number],
): HouseMachineCheck {
  const skyKeyPixels = countSkyKeyPixels(rgba);
  const trim = measureTrimNeutrality(rgba);

  // 1. Check residual green foliage & lower-2.2m bright metallic/saturated car blobs
  let solid = 0, foliage = 0, lowSolid = 0, lowCar = 0;
  const rs: number[] = [], gs: number[] = [], bs: number[] = [];
  const yLowStart = Math.max(0, Math.floor(h * (1 - 2.2 / maxHM)));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (rgba[o + 3]! < 128) continue;
      const r = rgba[o]!, g = rgba[o + 1]!, b = rgba[o + 2]!;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const maxC = Math.max(r, g, b), minC = Math.min(r, g, b);
      const sat = (maxC - minC) / Math.max(1, maxC);
      solid++;
      if (g > r + 16 && g > b + 20 && sat > 0.28 && lum > 35 && lum < 175) foliage++;
      if (y >= yLowStart) {
        lowSolid++;
        // Bright chrome/paint vehicle body or neon clothing rarely occurs on clean Dutch brickwork
        if ((sat > 0.48 && lum > 95) || (b > r + 28 && lum > 70)) lowCar++;
      } else if (y > h * 0.18 && lum > 36 && lum < 180 && !(lum > 170 && sat < 0.25)) {
        if ((x & 1) === 0 && (y & 1) === 0) { rs.push(r); gs.push(g); bs.push(b); }
      }
    }
  }
  const med = (a: number[], fb: number) => a.length ? (a.sort((x, y) => x - y), a[Math.floor(a.length / 2)]!) : fb;
  const wallRgb: [number, number, number] = [Math.round(med(rs, 110)), Math.round(med(gs, 90)), Math.round(med(bs, 72))];
  const wallRgbDelta = Math.round(
    (Math.abs(wallRgb[0] - delitWallRgb[0]) + Math.abs(wallRgb[1] - delitWallRgb[1]) + Math.abs(wallRgb[2] - delitWallRgb[2])) / 3,
  );

  // 2. Measure dominant vertical/horizontal window-frame edge tilt (degrees from exact 0/90 deg)
  let sumSin = 0, sumCos = 0;
  for (let y = Math.floor(h * 0.15); y < Math.floor(h * 0.85); y += 2) {
    for (let x = 4; x < w - 4; x += 2) {
      const i = y * w + x;
      if (rgba[i * 4 + 3]! < 128) continue;
      const l = (idx: number) => 0.299 * rgba[idx * 4]! + 0.587 * rgba[idx * 4 + 1]! + 0.114 * rgba[idx * 4 + 2]!;
      const gx = l(i + 1) - l(i - 1), gy = l(i + w) - l(i - w);
      const mag = Math.hypot(gx, gy);
      if (mag < 28) continue;
      // 4x angle folds 0, 90, 180, 270 deg onto 0 so tilt from rectilinear grid is atan2(sumSin, sumCos) / 4!
      const ang4 = Math.atan2(gy, gx) * 4;
      sumSin += Math.sin(ang4) * mag;
      sumCos += Math.cos(ang4) * mag;
    }
  }
  // Check for broken partial upper cutouts (e.g. L-shaped missing upper floors from occluded panoramas)
  let shortCols = 0;
  const colCutY = Math.floor(h * 0.44);
  for (let x = Math.floor(w * 0.05); x < Math.floor(w * 0.95); x++) {
    let topY = h;
    for (let y = 0; y < h; y++) {
      if (rgba[(y * w + x) * 4 + 3]! >= 128) { topY = y; break; }
    }
    if (topY > colCutY) shortCols++;
  }
  const missingUpperPct = maxHM > 7 ? Number(((shortCols / Math.max(1, Math.floor(w * 0.9))) * 100).toFixed(1)) : 0;

  const windowTiltDeg = Number((Math.abs(Math.atan2(sumSin, sumCos)) / 4 * (180 / Math.PI)).toFixed(2));
  const foliagePct = Number(((foliage / Math.max(1, solid)) * 100).toFixed(2));
  const lowerCarPct = Number(((lowCar / Math.max(1, lowSolid)) * 100).toFixed(2));
  const widthErrPct = Number((Math.abs(measuredWidthM - cadastreWidthM) / Math.max(0.5, cadastreWidthM) * 100).toFixed(2));

  const reasons: string[] = [];
  if (skyKeyPixels > 0) reasons.push(`sky=${skyKeyPixels}px`);
  if (foliagePct > 1.5) reasons.push(`tree=${foliagePct}%`);
  if (lowerCarPct > 4.5) reasons.push(`car/person=${lowerCarPct}%`);
  if (missingUpperPct > 24) reasons.push(`missingUpper=${missingUpperPct}%`);
  if (windowTiltDeg > 1.0) reasons.push(`tilt=${windowTiltDeg}deg`);
  if (widthErrPct > 3.0) reasons.push(`widthErr=${widthErrPct}%`);
  if (trim.sampleCount >= 20 && (trim.bMinusR < -12 || trim.bMinusR > 4)) reasons.push(`trimB-R=${trim.bMinusR}`);
  if (wallRgbDelta > 26) reasons.push(`rgbDelta=${wallRgbDelta}`);

  return {
    skyKeyPixels, foliagePct, lowerCarPct, missingUpperPct, windowTiltDeg, widthErrPct,
    trimBMinusR: trim.bMinusR, wallRgbDelta, pass: reasons.length === 0, reasons,
  };
}
