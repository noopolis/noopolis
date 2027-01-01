// The bundle format (TOOLS_DESIGN.md section 2): a named set of data a place or an item carries. A bundle adds a
// space type, rules, spots, signs, things with actions, networks, staff, a stop or a capacity. Text fields may name
// a param in braces ("{rules}", "{menu.item}"); a place's attached copy fills the params from the editor's form.
import { z } from "zod";

// The network recipes a place or an item may give (project/networks.ts).
export const NETWORK_RECIPES = ["internet", "intranet", "household"] as const;
export type NetworkRecipe = (typeof NETWORK_RECIPES)[number];

export const SPACES = ["open", "room", "vehicle"] as const;
export type Space = (typeof SPACES)[number];

export const ITEM_KINDS = ["goods", "money", "token", "tool"] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

export const GOODS_USES = ["drink", "eat"] as const;

const label = z.string().min(1);

/** One row of a menu: what is sold, its cash price, and how it is used up. */
export const menuRowSchema = z.object({ item: label, price: z.number().nonnegative(), use: z.enum(GOODS_USES).optional() });
export type MenuRow = z.infer<typeof menuRowSchema>;

/** One field of a bundle's params form. */
export const paramFieldSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("text"), label, default: z.string(), long: z.boolean().optional() }),
  z.object({ type: z.literal("number"), label, default: z.number(), min: z.number().optional(), max: z.number().optional(), step: z.number().optional() }),
  z.object({ type: z.literal("list"), label, default: z.array(z.string()) }),
  z.object({ type: z.literal("people"), label }),
  z.object({ type: z.literal("menu"), label, default: z.array(menuRowSchema) }),
  z.object({ type: z.literal("networks"), label, default: z.array(z.enum(NETWORK_RECIPES)) }),
  z.object({ type: z.literal("choice"), label, default: z.string(), options: z.array(z.object({ value: z.string(), label })).min(2) }),
]);
export type ParamField = z.infer<typeof paramFieldSchema>;

/** A count or a number that names a param ("{tables}"). */
const numberish = z.union([z.number(), z.string()]);

/** A spot: one name, `count` numbered copies ("table" x 3 is table 1 to table 3), or "{param}" for each list entry.
 * An outside spot (a terrace) is past an open wall: sound from inside reaches it 8 m further. */
export const spotSchema = z.union([z.string(), z.object({ name: label, count: numberish.optional(), outside: z.boolean().optional() })]);

/** A sign: printed signs read from 3 m, big ones from 20 m. "{param}" makes one sign per list entry. */
export const signSchema = z.union([z.string(), z.object({ text: label, at: z.string().optional(), big: z.boolean().optional() })]);

/** What an action gives: a goods label, or a full item. */
export const givesSchema = z.union([z.string(), z.object({ label, kind: z.enum(ITEM_KINDS).optional(), use: z.string().optional() })]);

/** Where money an action moves comes from: held cash, the actor's account (shown with `shows`), its debit card (the
 * account) or its credit card (the credit line). */
export const MONEY_SOURCES = ["cash", "account", "debit", "credit"] as const;
/** Where it goes: held cash, the actor's account, its credit card's debt, the person the action names, or this place's till. */
export const MONEY_TARGETS = ["cash", "account", "credit", "person", "place"] as const;
export type MoneySource = (typeof MONEY_SOURCES)[number];
export type MoneyTarget = (typeof MONEY_TARGETS)[number];

/** Money an action moves (docs/banking.md): `sum` is a number, a "{param}", "{menu.price}" or "{amount}", the sum the
 * agent names; `max` caps it. */
export const moneyMoveSchema = z.object({ from: z.enum(MONEY_SOURCES), to: z.enum(MONEY_TARGETS), sum: z.union([z.number(), z.string()]), max: z.union([z.number(), z.string()]).optional() });

/** One action on a thing. `who` is enforced (staff only); `needs` items are used up ("cash {menu.price}"), `shows`
 * items are only shown ("debit card"); `takes` is world time ("1m") before what it gives is ready. `wears` puts a
 * garment on (in its slot, replacing what was there) and `takesOff` takes one off (project/clothing.ts). A name, needs,
 * gives or garment naming "{menu.item}" repeats per row of that param; a list param repeats per entry
 * ("{garments.item}"). A name naming "{amount}" or "{person}" takes them from the agent ("withdraw 20"). `moves` moves
 * money, and with `gives` the item comes in the same action; `tells` reads the actor's account back. An action naming a
 * `package` runs only while that package is installed (a counter sells by card while Banking is), and one naming `when`
 * only while each choice param it names holds one of the values listed (a counter's payment: card, cash or both). */
export const actionSchema = z.object({
  who: z.enum(["staff", "anyone"]).optional(),
  takes: z.string().regex(/^\d+m$/).optional(),
  needs: z.string().optional(),
  shows: z.string().optional(),
  gives: givesSchema.optional(),
  moves: moneyMoveSchema.optional(),
  tells: z.literal("balance").optional(),
  wears: z.string().optional(),
  takesOff: z.string().optional(),
  package: z.string().optional(),
  when: z.record(z.string(), z.array(z.string())).optional(),
});

export const thingSchema = z.object({ label, at: z.string().optional(), actions: z.record(z.string(), actionSchema) });

/** Household surfaces where an author can leave portable items. Doors use entryItems. */
export const HOME_SURFACES = ["table", "fridge", "desk", "sofa", "bed", "sewing table"] as const;

export const bundleSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  name: label,
  description: z.string(),
  /** Exactly one bundle on a place gives its space. */
  space: z.enum(SPACES).optional(),
  /** Bundles that must be on the same place. */
  needs: z.array(z.string()).optional(),
  /** Where it can go: a place, an item, or both. */
  on: z.array(z.enum(["place", "item"])),
  params: z.record(z.string(), paramFieldSchema).optional(),
  /** How quiet the space is (calm room 1, street 0.7, bar 0.5); a number or "{param}". */
  quiet: numberish.optional(),
  rules: z.string().optional(),
  spots: z.array(spotSchema).optional(),
  signs: z.array(signSchema).optional(),
  /** A list parameter naming portable items present at the entrance on day one. */
  entryItems: z.string().optional(),
  placedItems: z.array(z.object({ at: z.enum(HOME_SURFACES), items: label })).optional(),
  things: z.record(z.string(), thingSchema).optional(),
  networks: z.union([z.array(z.enum(NETWORK_RECIPES)), z.string()]).optional(),
  staff: z.string().optional(),
  roles: z.object({ staff: label, visitor: label }).optional(),
  /** A transit stop: the city's bus and train lines board and let riders off for this place. */
  stop: z.boolean().optional(),
  /** Supplies at one spot and the jobs staff do with them, each a param ("{stock}"). */
  work: z.object({ at: label, stock: label, jobs: label }).optional(),
  capacity: numberish.optional(),
  /** What this place's till (its owner's account) holds when a run starts. */
  till: numberish.optional(),
  /** Wages: each day at hour `at` (0 to 23) the till pays every staff member `sum`. Staff are the counter's, else the
   * people who work here. */
  wages: z.object({ sum: numberish, at: numberish }).optional(),
  /** Set when the world adds it by itself (every city vehicle carries the vehicle bundle): the editor does not offer it. */
  auto: z.string().optional(),
  /** The simulation package that provides it ("banking"): offered and run only while that package is installed. */
  package: z.string().optional(),
});
export type Bundle = z.infer<typeof bundleSchema>;

export const paramValueSchema = z.union([z.string(), z.number(), z.array(z.string()), z.array(menuRowSchema)]);
export type ParamValue = z.infer<typeof paramValueSchema>;

/** A bundle as attached to a place or an item: its id and the params the form filled in. */
export const attachedBundleSchema = z.object({ bundle: z.string(), params: z.record(z.string(), paramValueSchema).optional() });
export type AttachedBundle = z.infer<typeof attachedBundleSchema>;

/** An item an agent holds (section 5). */
export const itemSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(ITEM_KINDS),
  label,
  count: z.number().int().positive(),
  /** A separate package, labelled with the person it was set aside for. */
  delivery: z.object({ agent: label, name: label }).optional(),
  /** How goods are used up: "drink" or "eat". */
  use: z.string().optional(),
  bundles: z.array(attachedBundleSchema).optional(),
});
export type Item = z.infer<typeof itemSchema>;

/** A body's senses: humans, dogs and robots run the same hearing rule with different numbers (section 3). */
export const BODY_KINDS = ["human", "dog", "robot"] as const;
export type BodyKind = (typeof BODY_KINDS)[number];
export const sensesSchema = z.object({
  body: z.enum(BODY_KINDS),
  /** A robot's hearing, from its model. Humans hear at 1, dogs at 2. */
  hearing: z.number().positive().max(5).optional(),
  /** A robot without gist hears exact words or nothing. */
  gist: z.boolean().optional(),
});
export type Senses = z.infer<typeof sensesSchema>;

/** A composed set of bundles saved to the library ("Cafe", "City bus"). */
export const bundleTemplateSchema = z.object({ name: label, bundles: z.array(attachedBundleSchema).min(1) });
export type BundleTemplate = z.infer<typeof bundleTemplateSchema>;
