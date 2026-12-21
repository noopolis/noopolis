// The colours a city paints its ground, street details, walls, roofs and trees with (city.json `palette`).
import { z } from "zod";

export const hexColor = z.string().regex(/^#[0-9a-f]{6}$/i, "Use a #rrggbb hex colour.");
export const hexList = z.array(hexColor).min(1);
const cityGroundPaletteSchema = z.strictObject({
  land: hexColor,
  water: hexColor,
  quayShadow: hexColor,
  coping: hexColor,
  cover: z.strictObject({
    square: hexColor, parking: hexColor, grass: hexColor, garden: hexColor, trees: hexColor,
    flowerbed: hexColor, playground: hexColor, pitch: hexColor, platform: hexColor, pier: hexColor,
    bridge: hexColor, construction: hexColor,
  }),
  sidewalk: hexColor, kerb: hexColor, footway: hexColor, parkPath: hexColor, steps: hexColor, cycle: hexColor,
  clinker: hexColor, service: hexColor, pedestrian: hexColor, asphalt: hexColor, busway: hexColor, deck: hexColor,
  tramBed: hexColor, ballast: hexColor, pit: hexColor, paint: hexColor,
  // Optional surface overrides for cities whose squares or carriageways use beaten earth, polygonal basalt or ashlar flagstones.
  squareSurface: z.enum(["slabs", "setts", "gravel", "ashlar"]).optional(),
  roadSurface: z.enum(["asphalt", "setts", "gravel", "basalt"]).optional(),
});
const cityDetailPaletteSchema = z.strictObject({
  style: z.enum(["amsterdam", "tokyo", "classical"]),
  bollard: hexColor, bollardCap: hexColor, wood: hexColor, iron: hexColor, bin: hexColor, binLid: hexColor,
  hoop: hexColor, signalPole: hexColor, signalHead: hexColor, fence: hexColor, railing: hexColor,
  wall: hexColor, wallCap: hexColor, kerb: hexColor, kerbFace: hexColor, coping: hexColor,
  quayWall: hexColor, quayBollards: z.boolean(), platform: hexColor, platformSide: hexColor, tactile: hexColor,
});
export const cityPaletteSchema = z.strictObject({
  ground: cityGroundPaletteSchema,
  parapet: hexColor,
  trunk: hexColor,
  trees: hexList,
  cypress: hexList.optional(),
  treeStyle: z.enum(["broad", "mediterranean"]).optional(),
  walls: z.strictObject({
    brick: hexList, plaster: hexList, stone: hexList, marble: hexList, ruin: hexList, trim: hexColor,
    // The share of houses and shops in bare brick (the rest plaster); unset keeps three in five houses and half the shops.
    brickShare: z.number().min(0).max(1).optional(),
  }),
  roofs: z.strictObject({
    pitched: hexList, flat: hexList, temple: hexList.optional(), lowPitch: z.boolean().optional(), pitchAreaLimit: z.number().positive().optional(),
  }),
  lampStyle: z.enum(["torch", "brazier"]).optional(),
  crossingStyle: z.enum(["zebra", "stepping-stones"]).optional(),
  detail: cityDetailPaletteSchema,
});
export type CityPaletteConfig = z.infer<typeof cityPaletteSchema>;
