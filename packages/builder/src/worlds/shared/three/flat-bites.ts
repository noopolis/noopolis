import { type BufferAttribute, type Mesh, Vector3 } from "three";
import { smooth } from "../../core/index.ts";

export const portions = 12;
export const biteHeight = .0084, biteCentre = .012 + biteHeight;
export interface Serving { removed: number; centre?: Vector3; scale?: number }

export function portionAt(clock: { elapsed: number; duration: number }, tall: boolean) {
  // Leave time for the walk, chair and handover. Pause over the plate between bites.
  const { elapsed, duration } = clock;
  const margin = Math.min(duration * .15, 16);
  const step = (duration - 2 * margin) / (portions - 1);
  const t = (elapsed - margin - (tall ? 0 : Math.min(2, step * .2))) / Math.min(1, step / 6);
  const spacing = Math.max(6, step);
  const piece = Math.min(portions - 1, Math.max(0, Math.floor(t / spacing)));
  const phase = Math.max(0, Math.min(5, t - piece * spacing));
  const open = smooth(2.15, 2.57, phase) - smooth(2.76, 3.08, phase);
  const chew = smooth(3.08, 3.18, phase) - smooth(4.65, 5, phase);
  const jaw = .62 * open + .095 * chew * (1 - Math.cos((phase - 3.08) * 11));
  // Stagger the drinks after the third and fifth bites. Short meals keep every bite.
  const drink = step >= 18 ? t - (tall ? 4 : 2) * spacing - 6 : undefined;
  return { drink, jaw, phase, piece: phase >= 3 ? Math.min(piece + 1, portions - 1) : piece,
    removed: piece + Number(phase >= .92), carried: phase >= .92 && phase < 2.85,
    scale: 1 - smooth(2.67, 2.85, phase) };
}

export function vegetable(i: number, radius: number, count: number) {
  const r = Math.sqrt(i / count) * radius;
  return new Vector3(r * Math.cos(i * 2.4), 0, r * Math.sin(i * 2.4));
}

// Keep the two servings at the ends of the table's index buffer. Each bite
// shortens one end. Only the piece on the fork changes its vertex positions.
export function servingEnd(mesh: Mesh, first: number, x: number, z: number, vertices: number) {
  const local = mesh.matrixWorld.clone().invert();
  const attr = mesh.geometry.getAttribute("position") as BufferAttribute;
  const rest = attr.array.slice(first * 3, (first + vertices) * 3);
  const count = vertices / portions, centre = new Vector3();
  let last = -1;
  function move(i: number, state?: Serving) {
    const start = (x < 0 ? i : portions - 1 - i) * count;
    const origin = vegetable(i, .066, portions).add(new Vector3(x, biteCentre, z));
    if (state?.centre) centre.copy(state.centre).applyMatrix4(local);
    else centre.copy(origin);
    const v = new Vector3();
    for (let k = start; k < start + count; k++) {
      v.fromArray(rest, k * 3).sub(origin).multiplyScalar(state?.scale ?? 1).add(centre);
      attr.setXYZ(first + k, v.x, v.y, v.z);
    }
    attr.addUpdateRange((first + start) * 3, count * 3);
    attr.needsUpdate = true;
  }
  return (state?: Serving) => {
    const current = state?.centre ? state.removed - 1 : -1;
    if (last >= 0 && current !== last) move(last);
    if (current >= 0) move(current, state);
    last = current;
    return current >= 0 ? current : state?.removed ?? 0;
  };
}
