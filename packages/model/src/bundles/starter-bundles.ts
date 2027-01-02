// The starter bundles (TOOLS_DESIGN.md section 2), and the wardrobe the Clothing package adds to homes. Data only:
// the eight verbs and the hearing rule are the only code, and every action here is carried out by the one generic `use`.
import { HOME_SURFACES, type Bundle } from "./bundle-schema.ts";
import { bankingBundles, byCard, inCash } from "./banking-bundles.ts";

const starters: Bundle[] = [
  {
    id: "open-space", name: "Open space", on: ["place"], space: "open",
    description: "Streets, squares, parks and platforms. Speech carries by distance; signs are read from where you stand.",
    params: {
      quiet: { type: "number", label: "Quiet (1 calm, 0.3 loud)", default: 0.7, min: 0.3, max: 1, step: 0.1 },
      signs: { type: "list", label: "Signs", default: [] },
    },
    quiet: "{quiet}", signs: ["{signs}"],
  },
  {
    id: "room-with-rules", name: "Room with rules", on: ["place"], space: "room",
    description: "Walls that cut sound, a house rules text, spots to stand at and signs.",
    params: {
      rules: { type: "text", label: "House rules", default: "", long: true },
      spots: { type: "list", label: "Spots", default: [] },
      signs: { type: "list", label: "Signs and notices", default: [] },
      entryItems: { type: "list", label: "Items to pick up by the door", default: [] },
      quiet: { type: "number", label: "Quiet (1 calm, 0.3 loud)", default: 1, min: 0.3, max: 1, step: 0.1 },
    },
    quiet: "{quiet}", rules: "{rules}", spots: ["{spots}"], signs: ["{signs}"], entryItems: "{entryItems}",
  },
  {
    id: "household-items", name: "Household items", on: ["place"], needs: ["room-with-rules"],
    description: "One portable item per line. Each starts on the named surface and stays where someone puts it.",
    params: Object.fromEntries(HOME_SURFACES.map(at => [at.replaceAll(" ", ""), { type: "list" as const, label: "On the " + at, default: [] }])),
    placedItems: HOME_SURFACES.map(at => ({ at, items: "{" + at.replaceAll(" ", "") + "}" })),
  },
  {
    id: "counter-service", name: "Counter service", on: ["place"], needs: ["room-with-rules"],
    description: "Staff, a menu with prices, the order rule and a machine staff make the menu's items with. While Banking is installed, customers pay each item's price into the till as its Payment says: by card at the card reader, in cash at the till, or either.",
    params: {
      rules: { type: "text", label: "Order rule", default: "Customers order in turn at the counter and wait for staff to call their name.", long: true },
      menu: { type: "menu", label: "Menu", default: [{ item: "flat white", price: 4, use: "drink" }, { item: "espresso", price: 3, use: "drink" }] },
      staff: { type: "people", label: "Staff" },
      machine: { type: "text", label: "Machine", default: "espresso machine" },
      payment: { type: "choice", label: "Payment", default: "card", options: [{ value: "card", label: "Card" }, { value: "cash", label: "Cash" }, { value: "both", label: "Card or cash" }] },
    },
    roles: { staff: "staff, serves customers by taking orders and preparing menu items", visitor: "customer, here to order or be served" },
    rules: "{rules} Staff offer customers an item from the menu. To serve it, staff go to the counter, use the {machine} to make the item, and call the customer to collect it.", staff: "{staff}", spots: ["counter"],
    signs: [{ text: "Menu: {menu}", at: "counter", big: true }],
    things: {
      machine: { label: "{machine}", at: "counter", actions: { "make {menu.item}": { who: "staff", takes: "1m", gives: { label: "{menu.item}", kind: "goods", use: "{menu.use}" } } } },
      reader: { label: "card reader", at: "counter", actions: byCard("pay for {menu.item}", "{menu.price}", undefined, { payment: ["card", "both"] }) },
      till: { label: "till", at: "counter", actions: inCash("pay for {menu.item}", "{menu.price}", { payment: ["cash", "both"] }) },
    },
  },
  {
    id: "work-stock", name: "Work stock", on: ["place"], needs: ["room-with-rules"],
    description: "Supplies on a work desk and what the staff make from them. A job uses supplies up and leaves the result on the desk. It is open only while supplies last and there is room.",
    params: {
      at: { type: "text", label: "Work desk", default: "work desk" },
      stock: { type: "list", label: "Supplies, with a count each", default: [] },
      jobs: { type: "list", label: "Jobs (pack a kit: mask 2, soap 1 = kit 1, room for 3, 2m)", default: [] },
    },
    spots: ["{at}"], work: { at: "{at}", stock: "{stock}", jobs: "{jobs}" },
  },
  {
    id: "seating", name: "Seating", on: ["place"],
    description: "Tables to sit at inside, and terrace tables past an open wall.",
    params: {
      tables: { type: "number", label: "Tables inside", default: 2, min: 0, max: 24, step: 1 },
      terrace: { type: "number", label: "Terrace tables", default: 0, min: 0, max: 24, step: 1 },
    },
    spots: [{ name: "table", count: "{tables}" }, { name: "terrace", count: "{terrace}", outside: true }],
    things: { chair: { label: "chair", actions: { sit: {}, stand: {} } } },
  },
  {
    id: "transit-stop", name: "Transit stop", on: ["place"],
    description: "The city's nearest bus and train stops serve this place: agents here board a line with go, and riders get off for it with leave.",
    stop: true,
  },
  {
    id: "boardable-vehicle", name: "Boardable vehicle", on: ["place"], space: "vehicle",
    description: "A room that moves along its line. Riders hear each other as in a room and leave only at stops; seats come from the line.",
    quiet: 0.8, rules: "Leave at a stop.",
    auto: "Every bus and train of the city carries it.",
  },
  {
    id: "network-access", name: "Network access", on: ["place", "item"],
    description: "Networks reached here (on a place) or anywhere (on an item, like a phone): the internet, an intranet or a household network.",
    params: { networks: { type: "networks", label: "Networks", default: ["internet"] } },
    networks: "{networks}",
  },
  {
    id: "machine", name: "Machine", on: ["place"],
    description: "Self-service: pay cash, or by card while Banking is installed, and get an item such as a ticket or a snack.",
    params: {
      machine: { type: "text", label: "Machine", default: "ticket machine" },
      menu: { type: "menu", label: "Sells", default: [{ item: "ticket", price: 3 }] },
    },
    things: { machine: { label: "{machine}", actions: { "buy {menu.item}": { needs: "cash {menu.price}", gives: { label: "{menu.item}", use: "{menu.use}" } }, ...byCard("buy {menu.item}", "{menu.price}", { label: "{menu.item}", use: "{menu.use}" }) } } },
  },
  {
    id: "wardrobe", name: "Wardrobe", on: ["place"],
    description: "Clothes to change into: wear a garment (it replaces what is in its slot) or take one off.",
    params: { garments: { type: "list", label: "Garments", default: ["coat", "cloak", "raincoat", "sweater", "hat", "umbrella"] } },
    things: { wardrobe: { label: "wardrobe", actions: { "wear {garments.item}": { wears: "{garments.item}" }, "take off {garments.item}": { takesOff: "{garments.item}" } } } },
    auto: "Every home carries it while the Clothing package is installed.",
  },
];

/** The built-in bundles, checked against the format in place-setup.test.ts. */
export const starterBundles: ReadonlyMap<string, Bundle> = new Map([...starters, ...bankingBundles].map((bundle) => [bundle.id, bundle]));

export const bundleById = (id: string): Bundle | undefined => starterBundles.get(id);

/** The bundles the editor offers for a place or an item: none that the run cannot carry out yet, and those a package
 * provides only while it is installed (`packages`). */
export const offeredBundles = (on: "place" | "item", packages: readonly string[] = []): Bundle[] =>
  [...starterBundles.values()].filter((bundle) => bundle.on.includes(on) && !bundle.auto && (!bundle.package || packages.includes(bundle.package)));
