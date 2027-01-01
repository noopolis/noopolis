import { smooth } from "../../core/index.ts";
import { bell, lerp, white, type Vertex } from "./linen-geometry.ts";
import { alignment, type Night } from "./sleep-poses.ts";

// Three more stitches around the top edge of each strip: the underside, the
// rounded binding and the turn back onto the top. They share the cover's mesh.
// A folded band resists bending more than the rest of the sheet. Carry the
// load towards both edges of the band without pressing through a raised arm.
export const bandRows = 8;
export function foldedBand(write: Vertex): Vertex {
  const band = Array.from({ length: bandRows }, () => ({ x: 0, y: 0, z: 0, rgb: white, shade: 1, breathing: 0 }));
  let index = 0;
  return (x, y, z, rgb, shade = 1, breathing = 0) => {
    const row = index++ % bandRows;
    const v = band[row]!;
    v.x = x; v.y = y; v.z = z; v.rgb = rgb; v.shade = shade; v.breathing = breathing;
    if (row < band.length - 1) return;
    for (let i = row - 1; i >= 0; i--) {
      const a = band[i]!, b = band[i + 1]!;
      a.y = Math.max(a.y, b.y - 1.15 * (b.z - a.z));
    }
    for (let i = 1; i <= row; i++) {
      const a = band[i - 1]!, b = band[i]!;
      b.y = Math.max(b.y, a.y - 1.15 * (b.z - a.z));
    }
    for (const q of band) write(q.x, q.y, q.z, q.rgb, q.shade, q.breathing);
  };
}

export function turnedHem(write: Vertex, loft: number): Vertex {
  let index = 0;
  return (x, y, z, rgb, shade = 1, breathing = 0) => {
    if (index++ % bandRows === 0) {
      write(x, y - .021 * loft, z + .016 * loft, rgb, shade * .65, breathing);
      write(x, y - .019 * loft, z - .003 * loft, rgb, shade * .74, breathing);
      write(x, y - .011 * loft, z - .009 * loft, rgb, shade * .92, breathing);
    }
    write(x, y, z, rgb, shade, breathing);
  };
}

export interface Weight { body?: ReturnType<typeof sleepingWeight> | undefined; x: number; scale: number; roll: number; head: number; hips: number; fold: number; side: number; clear?: number; metre?: number }

export function sleepingWeight(n: Night) {
  const a = alignment(n);
  const side = Math.abs(Math.sin(a.chest)), bend = Math.abs(Math.sin(a.roll));
  const across = a.x - n.side * .083 * a.lean;
  const knee = (i: number) => {
    const { thigh, shin } = a.limb(i);
    const x = a.x + (.103 * i * Math.cos(a.roll) + .408 * Math.sin(thigh)) * n.size;
    const z = a.z + (.718 + .408 * Math.cos(thigh)) * n.size;
    return { x, z, foot: x + .401 * Math.sin(shin) * n.size, toe: z + .40 * Math.cos(shin) * n.size };
  };
  const supports = n.supports;
  const shoulderY = supports ? .351 + .014 * side : .346 + .152 * side + .044 * a.lean;
  const hipY = .282 + .105 * bend, kneeY = .246 + .081 * bend;
  return { ...a, shoulderY, hipY, kneeY, supports, peaks: supports?.filter(v => v.height > 0), reach: a.limb(1).reach,
    side, bend, across, left: knee(-1), right: knee(1), size: n.size, amount: n.strength };
}

const tent = (d: number) => 1 / (1 + d * d * (1.25 + .8 * d * d));

// Each raised area pulls the fabric towards its neighbour. Between partners,
// use a bow with a horizontal tangent at each shoulder, even as the gap closes.
export function coverProfile(people: Weight[], x: number, along: Float64Array, loose: Float64Array,
  heights: Float64Array, peaks: number[]): void {
  const a = people[0]!.body!, b = people[1]?.body, metre = people[0]!.metre ?? 1;
  heights.fill(-Infinity);
  if (b) {
    const dx = b.across - a.across;
    const t = dx ? (x / metre - a.across) / dx : 0;
    if (t > 0 && t < 1) {
      const bow = 4 * t * (1 - t);
      const sag = (.036 + .249 * smooth(.29, 1.15, dx)) * bow * bow;
      const blend = smooth(0, 1, t);
      const shoulders = lerp(a.shoulderY, b.shoulderY, blend);
      const hips = lerp(a.hipY, b.hipY, blend), knees = lerp(a.kneeY, b.kneeY, blend);
      for (let j = 0; j < along.length; j++) {
        const d = (along[j]! - .064) / metre;
        const span = d < .77 ? lerp(shoulders, hips, smooth(.36, .76, d))
          : d >= 1.22 ? knees : lerp(hips, knees, smooth(.77, 1.22, d));
        heights[j] = (span - sag) * (d <= 1.38 ? 1 : 1 - smooth(1.38, 1.71, d));
      }
    }
  }
  // Sample the nearer sleeper first. The second can skip stitches already
  // above its highest possible support.
  const reverse = b && Math.abs(x / metre - b.across) < Math.abs(x / metre - a.across);
  for (let k = 0; k < (b ? 2 : 1); k++) {
    const p = people[reverse ? 1 - k : k]!, body = p.body!, unit = p.metre ?? 1;
    const { size, left, right } = body, width = unit * size, pos = x / unit;
    // Each peak stores distance along the bed, height and lateral falloff.
    let count = 0;
    let highest = 0;
    for (const support of body.peaks ?? []) {
      const offset = (pos - support.x) ** 2;
      const height = support.height - 3.35 * offset;
      if (height > .02) {
        highest = Math.max(highest, height);
        peaks[count++] = support.z;
        peaks[count++] = height;
        peaks[count++] = offset * 4;
      }
    }
    const rel = (pos - body.across) / size;
    const hip = (pos - body.x) / size;
    const rib = tent(Math.max(0, Math.abs(rel) - .091) / (.209 - .027 * body.side));
    const reach = body.reach;
    const shoulder = Math.max(rib, tent((rel - .24 * reach) / .245) * (.63 + Math.abs(reach) * .19));
    const pelvis = tent(Math.max(0, Math.abs(hip) - .093) / .193);
    const { shoulderY, hipY, kneeY } = body;
    const knee = .213 * width, ankle = .195 * width;
    const leftKnee = tent((x - left.x * unit) / knee) * kneeY, rightKnee = tent((x - right.x * unit) / knee) * kneeY;
    const leftFoot = tent((x - left.foot * unit) / ankle) * .259, rightFoot = tent((x - right.foot * unit) / ankle) * .259;
    // If both legs bend the same way, their lengths coincide. The higher
    // of the two weights then wins at every stitch in this column.
    const paired = left.z === right.z && left.toe === right.toe;
    const kneePeak = paired ? Math.max(leftKnee, rightKnee) : leftKnee;
    const anklePeak = paired ? Math.max(leftFoot, rightFoot) : leftFoot;
    const thigh = 1 / (.323 * size), shin = 1 / (.34 * size);
    const diagonal = Math.abs(rel);
    const folds = .013 * Math.sin(31 * rel + 1.1) * smooth(.09, .27, diagonal);
    const bias = .34 * diagonal, z0 = body.z;
    const arm = shoulder * shoulderY, waist = pelvis * hipY;
    const peak = Math.max(arm, waist, leftKnee, rightKnee, leftFoot, rightFoot) * size + Math.abs(folds);
    const ceiling = Math.max(peak, highest);
    for (let j = 0; j < along.length; j++) {
      if (heights[j]! >= ceiling) continue;
      const foot = (along[j]! - .064) / unit, d = (foot - z0) / size;
      const bust = d <= .354 ? arm : d >= .827 ? 0 : arm * (1 - smooth(.354, .827, d));
      let h = Math.max(bust, waist * tent((d - .71) / .372),
        kneePeak * tent((foot - left.z) * thigh), anklePeak * tent((foot - left.toe) * shin));
      if (!paired) h = Math.max(h, rightKnee * tent((foot - right.z) * thigh), rightFoot * tent((foot - right.toe) * shin));
      const pull = folds ? folds * bell((d - .45 - bias) / .24) : 0;
      let y = h * size + pull;
      if (highest > y) {
        const slack = loose[j]!, tension = 2.86 + 2.5 * slack;
        for (let i = 0; i < count; i += 3) {
          const distance = foot - peaks[i]!;
          y = Math.max(y, peaks[i + 1]! - slack * peaks[i + 2]! - tension * distance * distance);
        }
      }
      heights[j] = Math.max(heights[j]!, y);
    }
  }
}
