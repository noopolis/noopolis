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
export interface AncientPaint { hex: string; emissive: false; finish: AncientFinish }
export const ancientPaint = (finish: AncientFinish, hex: string): AncientPaint => ({ finish, hex, emissive: false });
export type AncientPart = "wall" | "facing" | "column" | "floor" | "roof" | "dado" | "trim" | "door" | "fitting";
export interface BuildingFinishes {
  palette: AncientPalette;
  address?: string;
  parts?: Readonly<Partial<Record<AncientPart, AncientPaint>>>;
}
