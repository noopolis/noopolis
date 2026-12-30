// The lamps inside a tram or a bus after dusk, Detailed look only. The models are bare shells round seats and poles, so the
// night has a variant of each: its faces say whether they stand in the lit cabin or are its shell, whose back is the lining.
import type { Vec3 } from "../layout/index.ts";
import type { GlbMesh } from "./body-glb.ts";

/** The vehicles that carry it. Line 6 of the Paris metro has a lit room of its own in its model. */
export const LIT_CABINS: ReadonlySet<string> = new Set(["bus", "colectivo", "at-bus", "at-minibus", "double-decker-bus", "ratp-bus", "sirio-tram", "gvb-15g", "bvg-flexity"]);

/** What a face shows at night: 0 its paint, 1 its paint outside and the lit lining on its back, 2 a thing in the light, 3 the
 * ceiling, 4 a
 * pane, which the light behind it veils: from the dark street one hardly sees through to the other side. */
export type CabinFace = 0 | 1 | 2 | 3 | 4;
export type CabinFaces = (a: number, b: number, c: number) => CabinFace;
/** The room of a car in metres of its model: from and to along it, half its width, its floor, the top of its windows, its ceiling and the nose of the car. */
export interface CabinRoom { readonly from: number; readonly to: number; readonly side: number; readonly floor: number; readonly head: number; readonly ceiling: number; readonly nose: number }

/** Added to the blue of a colour, below every lamp's mark (shader-chunks.ts sceneInk). */
const LINED = -11, LIT = -9;
const OWN: Partial<Record<CabinFace, Vec3>> = { 3: [1, .98, .94], 4: [.62, .60, .55] };

/** The panes of a car: glass near by, dark panels in its far model. */
const FAR_PANES: ReadonlySet<string> = new Set(["#20323f", "#304656"]);
export const farPane = (paint: string): boolean => FAR_PANES.has(paint);

/** The room behind the windows of a car; the driver's cab has none and stays dark. */
export function cabinRoom({ parts, partOf, positions, indices }: GlbMesh, width: number | undefined, floor: number | undefined): CabinRoom | undefined {
  if (!width || floor === undefined) return undefined;
  let from = Infinity, to = -Infinity, head = -Infinity, nose = -Infinity;
  for (let i = 0; i < partOf.length; i++) {
    nose = Math.max(nose, positions[i * 3]!);
    const paint = parts[partOf[i]!]!.split("|")[0]!;
    if (paint !== "glass" && !farPane(paint)) continue;
    from = Math.min(from, positions[i * 3]!); to = Math.max(to, positions[i * 3]!); head = Math.max(head, positions[i * 3 + 1]!);
  }
  if (to <= from) return undefined;
  // The ceiling is the lowest large level face over the windows.
  let ceiling = Infinity;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i]! * 3, indices[i + 1]! * 3, indices[i + 2]! * 3] as const, y = positions[a + 1]!;
    if (y < head + .1 || y >= ceiling || Math.abs(positions[b + 1]! - y) + Math.abs(positions[c + 1]! - y) > .01) continue;
    const area = Math.abs((positions[b]! - positions[a]!) * (positions[c + 2]! - positions[a + 2]!) - (positions[c]! - positions[a]!) * (positions[b + 2]! - positions[a + 2]!)) / 2;
    if (area > .5) ceiling = y;
  }
  return { from: from - .1, to: to + .1, side: width / 2, floor, head, ceiling: ceiling < Infinity ? ceiling : head + .4, nose };
}

/** Tells the faces of a car apart by where they stand: its sheets are wound to the street, its boxes the other way round, so
 * only a sheet's winding tells its two sides. A door leaf has no room of its own: its inner half is lit. */
export function cabinFaces({ positions: p }: GlbMesh, room: CabinRoom | undefined): CabinFaces {
  return (a, b, c) => {
    const at = (k: number): number => (p[a * 3 + k]! + p[b * 3 + k]! + p[c * 3 + k]!) / 3, x = at(0), y = at(1), z = at(2);
    if (!room) return z < -.01 ? 2 : 0;
    if (x < room.from || x > room.to || y < room.floor - .02 || y > room.ceiling + .02) return 0;
    if (Math.abs(z) > room.side - .06) {
      const out = (p[b * 3]! - p[a * 3]!) * (p[c * 3 + 1]! - p[a * 3 + 1]!) - (p[b * 3 + 1]! - p[a * 3 + 1]!) * (p[c * 3]! - p[a * 3]!);
      return out * Math.sign(z) > 1e-6 ? 1 : 0;
    }
    return y > room.ceiling - .02 ? 3 : 2;
  };
}

/** A vertex colour with the mark of its face. Lamps, screens and panes keep their own. */
export function cabinInk(ink: Vec3, face: CabinFace): Vec3 {
  if (!face || ink[2] < 0) return ink;
  const [r, g, b] = OWN[face] ?? ink;
  return [r, g, (face === 1 ? LINED : LIT) - b];
}

/** Takes the mark off a colour again, in the vertex shader. */
export const cabinInkChunk = `
#ifndef STATIC_EXTERIOR
  cabin=color.b<-10.5?1.:color.b<-8.5?2.:0.;
  if(cabin>0.)color.b=(cabin<1.5?${LINED.toFixed(1)}:${LIT.toFixed(1)})-color.b;
#endif`;

/** The even white light of the ceiling lamps: brightest on what faces them, and on the ceiling itself. */
export const cabinLightChunk = `
#ifndef STATIC_EXTERIOR
  if(cabin>1.5||cabin>.5&&!gl_FrontFacing){
    vec3 lining=cabin>1.5?mix(vec3(nightLuma(ink)),ink,.85)*.86+.1:vec3(.76,.75,.71);
    c=mix(c,lining*vec3(1.,.97,.89)*(.7+.3*abs(N.y)),nightGlow);
  }
#endif`;
