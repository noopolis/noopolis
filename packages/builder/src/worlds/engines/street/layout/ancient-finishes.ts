import type { AncientFinish, AncientPalette } from "../../../shared/layout/index.ts";
import { POMPEII_LM as C } from "./skin-pompeii-landmarks.ts";

interface BuildingFinishes {
  palette: AncientPalette;
  wall?: AncientFinish;
}

// Keys are the source pigments used by the existing model builders, before any face lighting.
// New models can instead pass ancientPaint(finish, pigment) for each element.
const civic: AncientPalette = {
  [C.travertine]: "limestone", [C.limestone]: "sarno", [C.tuff]: "greyTuff", [C.tuffDark]: "greyTuff",
  [C.marble]: "whiteMarble", [C.marbleShade]: "whiteMarble", [C.basalt]: "basalt",
  [C.brick]: "latericium", [C.brickDark]: "latericium", [C.terracotta]: "terracotta", [C.terracottaDark]: "terracotta",
  [C.pompeianRed]: "plaster", [C.pompeianRedDark]: "plaster", [C.ochre]: "plaster", [C.plaster]: "plaster",
  [C.timber]: "timber", [C.wood]: "timber", [C.bronze]: "bronze",
};

// Finish choices on reconstructed members, not a survey of surviving veneers. See ancient-materials.md.
const pompeii: Record<string, BuildingFinishes> = {
  "Basilica of Pompeii": { palette: {
    ...civic, [C.tuff]: "incertum", [C.travertine]: "plaster", [C.marble]: "plaster", [C.marbleShade]: "marbledStucco",
  } },
  "Building of Eumachia": { palette: { ...civic, [C.marbleShade]: "colouredMarble" } },
  "Temple of Jupiter": { palette: { ...civic, [C.marbleShade]: "colouredMarble" } },
  "Temple of Apollo": { palette: { ...civic, [C.travertine]: "greyTuff" } },
  "Temple of Fortuna Augusta": { palette: { ...civic, [C.travertine]: "whiteMarble" } },
  "Forum Baths": { palette: { ...civic, [C.tuff]: "incertum", [C.tuffDark]: "yellowTuff" } },
  "Casa del lupanare": { palette: civic, wall: "plaster" },
};

export interface AncientFinishes {
  profile: 1 | 2 | 3;
  cartGaugeM?: number;
  lavaFootStreets?: readonly string[];
  buildings?: Readonly<Record<string, BuildingFinishes>>;
  defaults?: BuildingFinishes;
  foundation?: AncientFinish;
}

const finishes: Readonly<Record<string, AncientFinishes>> = {
  rome: { profile: 1 },
  athens: { profile: 2 },
  pompeii: {
    profile: 3, cartGaugeM: 1.35, lavaFootStreets: ["Via Marina", "Via dell'Abbondanza", "Via del Foro"],
    buildings: pompeii, defaults: { palette: civic }, foundation: "incertum",
  },
};

export const ancientFinishes = (city: string): AncientFinishes | undefined => finishes[city];

export function buildingFinishes(city: string, name?: string): BuildingFinishes | undefined {
  const local = ancientFinishes(city);
  return local?.buildings?.[name ?? ""] ?? local?.defaults;
}
