// The kinds of shop a city's shops.json places along its fronts (scripts/city-map-bake-shops.ts), and how the renderer
// writes them into its map of shops (three/shop-surface.ts).

import { placeAffordances, visitorWindows } from "@noopolis/model";
import { facadeRand } from "./window-room-kinds.ts";

/** What a shop's window shows, in the file's order from 1 on. */
export const SHOP_KINDS = ["cafe", "restaurant", "bar", "salon", "pharmacy", "clothes", "grocer", "goods", "gallery", "office", "vacant"] as const;
export type ShopKind = (typeof SHOP_KINDS)[number];
/** How many shops of one kind can look unlike each other. */
export const SHOP_VARIANTS = 16;
/** The side of a cell of the map of shops, in units. */
export const SHOP_CELL = 1;

/** The cloths of the awnings, and up to which draw each is taken. */
export const AWNING_CLOTHS = [[.42, .075, .08, .085], [.68, .66, .58, .44], [.78, .52, .36, .19], [.9, .1, .17, .13], [1, .3, .075, .065]] as const;
/** How high on a wall an awning begins, in the units of its ground floor, and how much it falls for each unit it reaches out. */
export const AWNING_TOP = 1.42, AWNING_FALL = .5;
/** What is added to a draw of the shader's shopRand to have it from facadeRand. */
const SHOP_SALT = 300;
/** The awning the shader draws over a shop's windows (three/shop-front-chunks.ts shopCloth), or none. */
export function shopAwning(code: number): { tone: number; striped: boolean } | undefined {
  const kind = SHOP_KINDS[Math.floor(code / SHOP_VARIANTS) - 1], draw = (salt: number): number => facadeRand(code, 0, SHOP_SALT + salt);
  const share = kind === "cafe" || kind === "restaurant" ? .72 : kind === "bar" || kind === "grocer" ? .42 : kind === "office" || kind === "gallery" || kind === "vacant" || !kind ? 0 : .24;
  return draw(1) >= share ? undefined : { tone: AWNING_CLOTHS.findIndex(([upTo]) => draw(2) < upTo), striped: draw(3) < .22 };
}

/** Added to the code of a front whose awning stands on the pavement as a model of its own (scripts/city-map-bake-pavement-life.ts). */
export const SHOP_AWNING = 2 ** 15;
/** One front of shops.json: kind and variant plus 256 times its sign (SHOP_SIGNS, from 1 on, 0 for none) and SHOP_AWNING, then its two ends along the wall in tenths of a unit, the
 *  house to the left of the way from the first to the second. */
export type ShopFront = readonly [code: number, x0: number, z0: number, x1: number, z1: number];
export const shopCode = (kind: ShopKind, variant: number): number => (SHOP_KINDS.indexOf(kind) + 1) * SHOP_VARIANTS + variant;

/** How a sign is lettered: plain and bold, with serifs, narrow capitals, or slanting. */
export type SignLetters = "plain" | "serif" | "capitals" | "slanting";
/** What a board can say: the trade, never a name. shops.json counts them from 1 on, so new ones go to the end. */
export const SHOP_SIGNS: readonly (readonly [words: string, letters: SignLetters])[] = [
  ["Restaurant", "plain"], ["Restaurant", "serif"], ["Restaurant", "slanting"], ["Gasthaus", "serif"], ["Trattoria", "slanting"], ["Pizza", "plain"], ["Asia Küche", "plain"], ["Sushi", "capitals"],
  ["Burger", "capitals"], ["Döner", "plain"], ["Grill", "capitals"], ["Imbiss", "plain"], ["Indische Küche", "serif"], ["Steakhaus", "serif"], ["Bar", "capitals"], ["Bar", "slanting"],
  ["Kneipe", "serif"], ["Cocktails", "slanting"], ["Club", "capitals"], ["Café", "serif"], ["Café", "slanting"], ["Café", "plain"], ["Bäckerei", "serif"], ["Bäckerei", "plain"],
  ["Konditorei", "slanting"], ["Eis", "plain"], ["Feinkost", "serif"], ["Tee & Kaffee", "serif"], ["Friseur", "plain"], ["Friseur", "slanting"], ["Kosmetik", "serif"], ["Massage", "plain"],
  ["Tattoo", "capitals"], ["Apotheke", "plain"], ["Apotheke", "serif"], ["Drogerie", "plain"], ["Optiker", "capitals"], ["Optiker", "plain"], ["Parfümerie", "slanting"], ["Mode", "serif"],
  ["Mode", "capitals"], ["Schuhe", "plain"], ["Schmuck", "slanting"], ["Uhren", "serif"], ["Taschen", "serif"], ["Schneiderei", "slanting"], ["Sport", "capitals"], ["Späti", "plain"],
  ["Späti", "slanting"], ["Supermarkt", "plain"], ["Wein", "serif"], ["Tabak", "capitals"], ["Obst & Gemüse", "plain"], ["Blumen", "slanting"], ["Blumen", "serif"], ["Buchhandlung", "serif"],
  ["Geschenke", "slanting"], ["Fahrräder", "capitals"], ["Spielwaren", "plain"], ["Papeterie", "serif"], ["Technik", "capitals"], ["Galerie", "serif"], ["Galerie", "capitals"], ["Möbel", "capitals"],
  ["Reinigung", "plain"], ["Reisebüro", "plain"], ["Immobilien", "serif"], ["Bank", "capitals"],
];

/** The kind of place whose visiting hours a shop keeps, and how bright its display stays once it has shut. */
const KEEPS: Record<ShopKind, readonly [place: string, after: number]> = {
  cafe: ["cafe", .45], restaurant: ["restaurant", .45], bar: ["bar", .45], salon: ["market", .65], pharmacy: ["pharmacy", .65], clothes: ["mall", .65],
  grocer: ["grocery", .65], goods: ["mall", .65], gallery: ["museum", .65], office: ["office", .65], vacant: ["", 0],
};
/** For each kind of shop the minutes it opens and shuts, and the light of its display out of hours. A vacant one never opens. */
export const SHOP_HOURS: readonly (readonly [opens: number, shuts: number, after: number])[] = SHOP_KINDS.map((kind) => {
  const [place, after] = KEEPS[kind], [opens, shuts] = (place && visitorWindows(placeAffordances({ kind: place }))[0]) || [2000, 2001];
  return [opens, shuts, after];
});
/** From one o'clock to six the displays burn at half. */
export const SHOP_SMALL_HOURS = [60, 360] as const;
/** The minute the light on the pavement stands for: the evening after most shops have shut. */
const FIELD_MINUTE = 1320;

/** How bright a shop is at a minute of the night (three/shop-front-chunks.ts shopLight): 1 open, less with only the lamps of its display on. */
export function shopNight(code: number, minute = FIELD_MINUTE): number {
  const hours = SHOP_HOURS[Math.floor(code / SHOP_VARIANTS) - 1];
  if (!hours) return 0;
  const [opens, shuts, after] = hours;
  if (opens < shuts ? minute >= opens && minute < shuts : minute >= opens || minute < shuts) return 1;
  return minute >= SHOP_SMALL_HOURS[0] && minute < SHOP_SMALL_HOURS[1] ? after / 2 : after;
}
