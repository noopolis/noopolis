// Splits one cohort bucket into solo travellers and the travel groups (families, tours) its shares ask for,
// rounding by largest remainder so the slices always sum to the bucket.
import type { SimCohortGroupSize } from "../project/simfile.ts";
import type { TravelGroupShare } from "./schema.ts";

export interface TravelSlice {
  suffix?: string;
  count: number;
  spec?: TravelGroupShare;
  minSize?: number;
  maxSize?: number;
  groupSize?: SimCohortGroupSize;
}

export function splitBucketByTravelGroups(count: number, specs: readonly TravelGroupShare[] | undefined): TravelSlice[] {
  if (!specs?.length) return [{ count }];
  const shareSum = specs.reduce((acc, s) => acc + s.share, 0);
  const soloShare = Math.max(0, 1 - shareSum);
  const items = [
    ...specs.map((spec, index) => ({ id: spec.id, share: spec.share, spec, index })),
    ...(soloShare > 1e-6 ? [{ id: "__solo__", share: soloShare, spec: undefined as TravelGroupShare | undefined, index: specs.length }] : []),
  ];
  const exact = items.map((item) => {
    const raw = count * item.share;
    const whole = Math.floor(raw);
    return { ...item, whole, rem: raw - whole };
  });
  let left = count - exact.reduce((acc, item) => acc + item.whole, 0);
  for (const item of [...exact].sort((a, b) => b.rem - a.rem || a.index - b.index)) {
    if (left <= 0) break;
    item.whole += 1;
    left -= 1;
  }
  const slices: TravelSlice[] = [];
  let soloCount = 0;
  for (const item of exact) {
    if (!item.spec) {
      soloCount += item.whole;
      continue;
    }
    if (item.whole < 2) {
      soloCount += item.whole;
      continue;
    }
    const rawMin = typeof item.spec.size === "number" ? item.spec.size : item.spec.size.from;
    const rawMax = typeof item.spec.size === "number" ? item.spec.size : item.spec.size.to;
    if (item.whole < rawMin && item.spec.kind !== "tour") {
      soloCount += item.whole;
      continue;
    }
    const minSize = Math.min(rawMin, item.whole);
    const maxSize = Math.max(minSize, Math.min(rawMax, item.whole));
    const groupSize: SimCohortGroupSize = minSize === maxSize ? minSize : { uniform: [minSize, maxSize] };
    slices.push({ suffix: item.spec.id, count: item.whole, spec: item.spec, minSize, maxSize, groupSize });
  }
  if (soloCount > 0) slices.unshift({ count: soloCount });
  return slices;
}
