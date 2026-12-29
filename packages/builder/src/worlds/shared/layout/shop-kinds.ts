// The kinds of shop a city's shops.json places along its fronts (scripts/city-map-bake-shops.ts), and how the renderer
// writes them into its map of shops (three/shop-surface.ts).

/** What a shop's window shows, in the file's order from 1 on. */
export const SHOP_KINDS = ["cafe", "restaurant", "bar", "salon", "pharmacy", "clothes", "grocer", "goods", "gallery", "office", "vacant"] as const;
export type ShopKind = (typeof SHOP_KINDS)[number];
/** How many shops of one kind can look unlike each other. */
export const SHOP_VARIANTS = 16;
/** The side of a cell of the map of shops, in units. */
export const SHOP_CELL = 1;

/** One front of shops.json: kind and variant plus 256 times its sign (SHOP_SIGNS, from 1 on, 0 for none), then its two ends along the wall in tenths of a unit, the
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
