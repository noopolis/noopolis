// Named finishes are independent of pigment. A face can override its building's choice.
export const ancientFinishId = {
  basalt: 1, sarno: 2, greyTuff: 3, yellowTuff: 4, incertum: 5, reticulatum: 6, latericium: 7,
  whiteMarble: 8, colouredMarble: 9, plaster: 10, terracotta: 11, bronze: 12, timber: 13, limestone: 14, marbledStucco: 15, cocciopesto: 16, tesserae: 17, sectile: 18, brownTuff: 19,
  // Walls round gardens and yards: only the Detailed look of Rome draws these, elsewhere they keep their plain paint.
  gardenPlaster: 20, gardenTufa: 21, gardenBrick: 22, gardenCoping: 23,
} as const;
export type GardenFinish = `garden${string}` & keyof typeof ancientFinishId;
export type AncientFinish = Exclude<keyof typeof ancientFinishId, GardenFinish>;
export type AncientPalette = Readonly<Record<string, AncientFinish | AncientPaint>>;
/** `way`: the grain runs that way over the ground, in steps of `WAYS` round; without it along the axes of the city. */
export interface AncientPaint { hex: string; emissive: false; finish: AncientFinish; way?: number }
export const WAYS = 256;
/** A paint whose grain runs along `x`, `z`. */
export const grained = (paint: AncientPaint, x: number, z: number): AncientPaint => ({ ...paint, way: Math.round((Math.atan2(z, x) / (2 * Math.PI) + 1) * WAYS) % WAYS });
export const ancientPaint = (finish: AncientFinish, hex: string): AncientPaint => ({ finish, hex, emissive: false });
export type AncientPart = "wall" | "facing" | "column" | "floor" | "roof" | "dado" | "trim" | "door" | "fitting";
export interface BuildingFinishes {
  palette: AncientPalette;
  address?: string;
  parts?: Readonly<Partial<Record<AncientPart, AncientPaint>>>;
}
