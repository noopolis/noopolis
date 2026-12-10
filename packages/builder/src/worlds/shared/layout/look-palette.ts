// A body look's own colours: up to eight per body (a person's skin, hair, clothes and shoes; a dog's coat markings),
// so one shared model draws a whole crowd of different people. A model paints a face with a slot's marker colour;
// the mesh then carries the slot and the face's light, and each instance carries its eight colours, each packed
// as one 24-bit integer, which the shader and the software painter unpack. Looks only.
import { materialRgb } from "./city-solids.ts";

export type Palette = readonly number[];
export const paletteSlots = 8;

// The marker of slot k (1 to 8): red 200, no green and a blue of 20 k. Lit faces keep the ratio of blue to red,
// so the slot survives any face light (0.55 to 1.12), and no marker can be taken for the magenta of an instance paint.
export const slotMarker = (slot: number): string => "#c800" + (20 * slot).toString(16).padStart(2, "0");

/** The slot and light of a face or vertex colour painted with a slot marker, or undefined for any other colour. */
export function markedSlot(red: number, green: number, blue: number): { slot: number; light: number } | undefined {
  if (green !== 0 || red <= 0 || blue <= 0 || red === blue) return undefined;
  const slot = Math.round(blue / red * 10);
  return slot >= 1 && slot <= paletteSlots ? { slot, light: red * 255 / 200 } : undefined;
}

/** A colour packed as one 24-bit integer (exact in a 32-bit float). */
export function packRgb(hex: string): number {
  const [r = 0, g = 0, b = 0] = materialRgb(hex);
  return Math.round(r * 255) * 65536 + Math.round(g * 255) * 256 + Math.round(b * 255);
}

/** A packed colour back as red, green and blue from 0 to 1. */
export const unpackRgb = (packed: number): [number, number, number] =>
  [Math.floor(packed / 65536) / 255, (Math.floor(packed / 256) % 256) / 255, (packed % 256) / 255];
