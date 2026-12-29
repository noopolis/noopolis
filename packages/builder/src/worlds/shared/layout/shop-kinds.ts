// The kinds of shop a city's shops.json places along its fronts (scripts/city-map-bake-shops.ts), and how the renderer
// writes them into its map of shops (three/shop-surface.ts).

/** What a shop's window shows, in the file's order from 1 on. */
export const SHOP_KINDS = ["cafe", "restaurant", "bar", "salon", "pharmacy", "clothes", "grocer", "goods", "gallery", "office", "vacant"] as const;
export type ShopKind = (typeof SHOP_KINDS)[number];
/** How many shops of one kind can look unlike each other. */
export const SHOP_VARIANTS = 16;
/** The side of a cell of the map of shops, in units. */
export const SHOP_CELL = 1;

/** One front of shops.json: kind and variant as one number, then its two ends along the wall in tenths of a unit, the
 *  house to the left of the way from the first to the second. */
export type ShopFront = readonly [code: number, x0: number, z0: number, x1: number, z1: number];
export const shopCode = (kind: ShopKind, variant: number): number => (SHOP_KINDS.indexOf(kind) + 1) * SHOP_VARIANTS + variant;
