// Colour corrections for the arrival drive, each measured against the same view in a photo.
// They multiply the finished material colour (linear), so the baked light and the scanned pictures stay as they are.
import type { MeshStandardMaterial } from "three";

const TONES: readonly (readonly [part: RegExp, material: RegExp, r: number, g: number, b: number])[] = [
  [/doral-arrival-details/, /creamstucco/, 1.42, 1.55, 2.00],
  [/doral-arrival-details/, /terracottaroof/, 2.10, 2.70, 2.70],
  [/doral-arrival-details/, /coralstone/, 4.02, 4.12, 4.58],
  [/doral-arrival-details/, /lawnblades/, 0.95, 0.98, 0.26],
  [/doral-arrival-details/, /bermudala/, 0.38, 0.43, 0.12],
  [/doral-arrival-details/, /lamppost_iron/, 1.00, 0.84, 0.60],
  [/doral-arrival-details/, /floralcurb/, 0.17, 0.28, 0.42],
  [/doral-arrival-details/, /goldhedge/, 1.10, 1.65, 1.10],
  [/doral-arrival-details/, /palmbark/, 1.02, 0.94, 0.82],
  [/doral-arrival-details/, /mulch/, 5.40, 3.00, 1.80],
  [/doral-arrival-details/, /roadhedge|hedgemicro/, 2.90, 2.10, 2.40],
  [/doral-arrival-houses/, /house_stucco_wing/, 5.43, 4.00, 3.20],
  [/doral-arrival-houses/, /house_stucco_gable/, 23.80, 24.70, 22.60],
  [/doral-arrival-houses/, /house_stucco_shop/, 12.20, 11.60, 14.20],
  [/doral-arrival-houses/, /house_stucco/, 13.80, 11.65, 10.20],
  [/doral-arrival-houses/, /house_tile/, 1.54, 1.59, 2.60],
  [/doral-arrival-houses/, /house_coral/, 9.35, 9.03, 8.40],
  [/doral-arrival-houses/, /house_trim/, 7.50, 6.20, 5.50],
  [/doral-arrival-houses/, /house_post/, 0.84, 0.78, 0.75],
  [/doral-arrival-houses/, /house_frame/, 6.10, 5.30, 3.80],
  [/doral-arrival-houses/, /house_eave/, 2.20, 1.90, 1.55],
  [/doral-arrival-houses/, /house_soffit/, 0.60, 0.50, 0.38],
  [/doral-arrival-houses/, /house_floor/, 0.80, 0.72, 0.65],
  [/doral-arrival-houses/, /house_shrub/, 1.25, 1.90, 1.10],
  [/doral-arrival-houses/, /house_dark/, 0.10, 0.10, 0.10],
  [/doral-arrival-houses/, /house_pane/, 6.10, 3.85, 3.45],
  [/doral-arrival-houses/, /house_wood/, 0.19, 0.27, 0.11],
  [/doral-arrival-houses/, /house_curtain/, 2.00, 2.00, 2.00],
  [/venue-porte-cochere/, /warm_stucco/, 1.45, 1.62, 2.20],
  [/venue-porte-cochere/, /terracotta/, 3.10, 4.50, 4.20],
  // Coconut trunks on the lawn are dark and mossy, royal trunks an even mid grey.
  // The stubs of a date palm shade its whole trunk in the baked light: it is grey brown all the same.
  [/date-palm/, /trunk/, 1.90, 1.55, 1.15],
  [/royal-palm-[cde]|coconut-palm|date-palm/, /trunk|bark|semhfc|icosphere/, 0.30, 0.27, 0.23],
  [/royal-palm-[abf]/, /trunk|bark/, 0.44, 0.42, 0.37],
  [/doral-hedge/, /leaf|core/, 0.062, 0.060, 0.30],
  // The crowns stand dark against the evening sky.
  [/date-palm/, /leafe|breanch/, 0.38, 0.27, 0.44],
  [/royal-palm|coconut-palm/, /lea[fv]|canopy|branch|stitch/, 0.49, 0.56, 0.46],
];

export function applyDoralPhotoTone(mat: MeshStandardMaterial, partId: string): void {
  const name = mat.name.toLowerCase();
  const tone = TONES.find(([part, material]) => part.test(partId) && material.test(name));
  if (!tone) return;
  const [, , r, g, b] = tone;
  mat.color.setRGB(mat.color.r * r, mat.color.g * g, mat.color.b * b);
}
