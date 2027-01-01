// A place's attached bundles with their params filled in: the one resolved setup the run, the wake and the editor's
// preview read. Text naming "{param}" takes the param's value; an action naming "{menu.item}" repeats per menu row.
import {
  ITEM_KINDS, NETWORK_RECIPES, type AttachedBundle, type Bundle, type ItemKind, type MenuRow, type MoneySource, type MoneyTarget, type NetworkRecipe,
  type ParamField, type ParamValue, type Space,
} from "./bundle-schema.ts";
import { bundleById } from "./starter-bundles.ts";

export interface SpotSetup { name: string; outside: boolean }
export interface SignSetup { text: string; at?: string; big: boolean }
export interface ItemSpec { label: string; kind: ItemKind; use?: string }
export interface NeedSpec { label: string; count: number }
/** Money an action moves; `sum` "amount" is the sum the agent names. */
export interface MoveSetup { from: MoneySource; to: MoneyTarget; sum: number | "amount"; max?: number }
export interface ActionSetup {
  name: string; who: "staff" | "anyone"; takes: number; needs: NeedSpec[]; gives?: ItemSpec;
  /** Items shown, not used up ("debit card"). */
  shows?: NeedSpec[];
  moves?: MoveSetup;
  tells?: "balance";
  /** A garment this action puts on or takes off (project/clothing.ts). */
  wears?: string; takesOff?: string;
}
export interface ThingSetup { id: string; label: string; at?: string; actions: ActionSetup[] }

/** One job: `uses` is taken from the spot, `gives` is left there while there is `room` for it. */
export interface JobSetup { action: string; uses: NeedSpec[]; gives: NeedSpec; room: number; seconds: number }
export interface WorkSetup { at: string; stock: NeedSpec[]; jobs: JobSetup[] }

export interface PlaceSetup {
  space: Space;
  /** How quiet the space is: 1 calm, down to 0.3. */
  quiet: number;
  rules: string;
  spots: SpotSetup[];
  signs: SignSetup[];
  entryItems?: string[];
  placedItems?: { at: string; label: string }[];
  things: ThingSetup[];
  networks: NetworkRecipe[];
  staff: string[];
  roles?: NonNullable<Bundle["roles"]>;
  /** The city's lines board and let riders off for this place. */
  stop: boolean;
  capacity?: number;
  work?: WorkSetup;
  /** What the till (the owner's account) opens with, and the wage it pays each staff member daily at `hour`. */
  till?: number;
  wages?: { sum: number; hour: number };
  bundles: string[];
}

const QUIET: Record<Space, number> = { open: 0.7, room: 1, vehicle: 0.8 };

type Params = Record<string, ParamValue>;
const isRows = (value: ParamValue | undefined): value is MenuRow[] => Array.isArray(value) && value.some((row) => typeof row === "object");
const isList = (value: ParamValue | undefined): value is string[] => Array.isArray(value) && value.every((entry) => typeof entry === "string");

const fieldDefault = (field: ParamField): ParamValue => (field.type === "people" ? [] : field.default);

/** Every param of a bundle: the attached value where it has the right shape, else the form's default. */
export function bundleParams(bundle: Bundle, attached?: AttachedBundle): Params {
  const out: Params = {};
  for (const [name, field] of Object.entries(bundle.params ?? {})) {
    const given = attached?.params?.[name];
    const fits = given !== undefined && (field.type === "choice" ? field.options.some((option) => option.value === given)
      : field.type === "text" ? typeof given === "string"
      : field.type === "number" ? typeof given === "number"
        : field.type === "menu" ? Array.isArray(given) && (given.length === 0 || isRows(given))
          : isList(given));
    out[name] = fits ? given : fieldDefault(field);
  }
  return out;
}

const rowText = (rows: readonly MenuRow[]): string => rows.map((row) => row.item + " " + row.price).join(", ");
const valueText = (value: ParamValue | undefined): string =>
  value === undefined ? "" : typeof value === "string" ? value : typeof value === "number" ? String(value) : isRows(value) ? rowText(value) : value.join(", ");

const FIELD = /\{([a-z]+)(?:\.([a-z]+))?\}/gi;
/** What an agent fills in when it acts ("withdraw {amount}", "transfer {amount} to {person}"): never a param. */
export const ACTION_ARGS = ["amount", "person"] as const;

/** `text` with each "{param}" (or "{param.column}" of `row`) filled in; "{amount}" and "{person}" stay for the agent. */
export function fill(text: string, params: Params, row?: MenuRow): string {
  return text.replace(FIELD, (whole, name: string, column?: string) => {
    if (column) return row ? String(row[column as keyof MenuRow] ?? "") : "";
    if ((ACTION_ARGS as readonly string[]).includes(name) && !(name in params)) return whole;
    return valueText(params[name]);
  }).trim();
}

/** The rows param a text repeats over ("{menu.item}" repeats over menu), if any. */
const rowsParam = (texts: readonly (string | undefined)[]): string | undefined => {
  for (const text of texts) for (const match of (text ?? "").matchAll(FIELD)) if (match[2] && match[1]) return match[1];
  return undefined;
};

/** A list param named alone ("{spots}"), whose entries each become one spot or sign. */
const wholeList = (text: string, params: Params): string[] | undefined => {
  const name = /^\{([a-z]+)\}$/i.exec(text)?.[1];
  const value = name ? params[name] : undefined;
  return name && isList(value) ? value.map((entry) => entry.trim()).filter(Boolean) : undefined;
};

const numberOf = (value: number | string | undefined, params: Params): number | undefined => {
  if (value === undefined) return undefined;
  const n = typeof value === "number" ? value : Number(fill(value, params));
  return Number.isFinite(n) ? n : undefined;
};

/** "cash 4, ticket" as needs: a label and a count each. */
export function readNeeds(text: string): NeedSpec[] {
  return text.split(",").map((part) => part.trim()).filter(Boolean).map((part) => {
    const match = /^(.*?)\s+(\d+)$/.exec(part);
    return match?.[1] ? { label: match[1].trim(), count: Number(match[2]) } : { label: part, count: 1 };
  });
}

const JOB = /^(.+?):\s*(.+?)\s*=\s*(.+?)\s*,\s*room for (\d+)\s*,\s*(\d+)m$/;
/** "pack a kit: mask 2, paracetamol 1 = kit 1, room for 3, 2m": supplies, result, how many fit, and the time it takes. */
export function readJob(text: string): JobSetup | undefined {
  const [, action, uses, gives, room, minutes] = JOB.exec(text.trim()) ?? [];
  const made = gives ? readNeeds(gives) : [], [one] = made;
  if (!action || !uses || !one || made.length > 1 || !Number(minutes)) return undefined;
  return { action: action.trim(), uses: readNeeds(uses), gives: one, room: Number(room), seconds: Number(minutes) * 60 };
}

const isItemKind = (value: unknown): value is ItemKind => typeof value === "string" && (ITEM_KINDS as readonly string[]).includes(value);

const sumOf = (value: number | string, params: Params, row?: MenuRow): number | "amount" | undefined => {
  if (typeof value === "number") return value;
  const text = fill(value, params, row);
  if (text === "{amount}") return "amount";
  const n = Number(text);
  return text && Number.isFinite(n) ? n : undefined;
};

function moveOf(move: NonNullable<Bundle["things"]>[string]["actions"][string]["moves"], params: Params, row?: MenuRow): MoveSetup | undefined {
  if (!move) return undefined;
  const sum = sumOf(move.sum, params, row);
  const max = move.max === undefined ? undefined : sumOf(move.max, params, row);
  return sum === undefined ? undefined : { from: move.from, to: move.to, sum, ...(typeof max === "number" && { max }) };
}

/** Whether a package's part runs: always without a package, and with one only where it is installed (or where no
 * package list is given). */
const runs = (pkg: string | undefined, packages: readonly string[] | undefined): boolean => !pkg || !packages || packages.includes(pkg);

function actionsOf(bundle: Bundle, key: string, params: Params, packages?: readonly string[]): ActionSetup[] {
  const thing = bundle.things?.[key];
  if (!thing) return [];
  const chosen = (when: Record<string, string[]> | undefined): boolean =>
    !when || Object.entries(when).every(([param, values]) => values.includes(String(params[param] ?? "")));
  return Object.entries(thing.actions).filter(([, action]) => runs(action.package, packages) && chosen(action.when)).flatMap(([name, action]) => {
    const gives = typeof action.gives === "string" ? { label: action.gives } : action.gives;
    const over = rowsParam([name, action.needs, gives?.label, gives?.use, typeof action.moves?.sum === "string" ? action.moves.sum : undefined, action.wears, action.takesOff]);
    const rowsValue = over ? params[over] : undefined;
    // A list param repeats per entry, each entry the row's item.
    const rows: (MenuRow | undefined)[] = !over ? [undefined] : isRows(rowsValue) ? rowsValue
      : isList(rowsValue) ? rowsValue.map((item) => item.trim()).filter(Boolean).map((item) => ({ item, price: 0 })) : [];
    return rows.map((row): ActionSetup => {
      const use = gives?.use ? fill(gives.use, params, row) : "";
      const label = gives ? fill(gives.label, params, row) : "";
      const kind = isItemKind(gives?.kind) ? gives.kind : use ? "goods" : "token";
      const moves = moveOf(action.moves, params, row);
      return {
        name: fill(name, params, row), who: action.who ?? "anyone", takes: Number(action.takes?.slice(0, -1) ?? 0),
        needs: action.needs ? readNeeds(fill(action.needs, params, row)) : [],
        ...(label && { gives: { label, kind, ...(use && { use }) } }),
        ...(action.shows && { shows: readNeeds(fill(action.shows, params, row)) }),
        ...(moves && { moves }),
        ...(action.tells && { tells: action.tells }),
        ...(action.wears && { wears: fill(action.wears, params, row) }),
        ...(action.takesOff && { takesOff: fill(action.takesOff, params, row) }),
      };
    });
  });
}

/** The networks an attached bundle gives, from its own list or its networks param. */
const networksOf = (bundle: Bundle, params: Params): NetworkRecipe[] => {
  if (!bundle.networks) return [];
  const value = typeof bundle.networks === "string" ? wholeList(bundle.networks, params) ?? [] : bundle.networks;
  return value.filter((recipe): recipe is NetworkRecipe => (NETWORK_RECIPES as readonly string[]).includes(recipe));
};

export interface SetupOptions {
  /** Staff when a counter names none: the people who work at the place. */
  members?: readonly string[];
  /** The simulation packages installed; a bundle or action a package provides is skipped without it. Unset: all run. */
  packages?: readonly string[];
}

/** One place's setup from its attached bundles, in order. Unknown bundle ids are skipped (checks report them). */
export function placeSetup(attached: readonly AttachedBundle[], options: SetupOptions = {}): PlaceSetup {
  const setup: PlaceSetup = { space: "room", quiet: QUIET.room, rules: "", spots: [], signs: [], things: [], networks: [], staff: [], stop: false, bundles: [] };
  const rules: string[] = [];
  let staffed = false;
  for (const entry of attached) {
    const bundle = bundleById(entry.bundle);
    if (!bundle || !runs(bundle.package, options.packages)) continue;
    const params = bundleParams(bundle, entry);
    setup.bundles.push(bundle.id);
    if (bundle.space) {
      setup.space = bundle.space;
      setup.quiet = numberOf(bundle.quiet, params) ?? QUIET[bundle.space];
    }
    if (bundle.rules) { const text = fill(bundle.rules, params); if (text) rules.push(text); }
    for (const spot of bundle.spots ?? []) {
      if (typeof spot === "string") {
        for (const name of wholeList(spot, params) ?? [fill(spot, params)]) if (name) setup.spots.push({ name, outside: false });
        continue;
      }
      const count = numberOf(spot.count, params);
      const names = count === undefined ? [spot.name] : Array.from({ length: Math.max(0, Math.floor(count)) }, (_, i) => spot.name + " " + (i + 1));
      for (const name of names) setup.spots.push({ name, outside: spot.outside === true });
    }
    const items = bundle.entryItems && wholeList(bundle.entryItems, params);
    if (items?.length) setup.entryItems = [...setup.entryItems ?? [], ...items];
    for (const { at, items } of bundle.placedItems ?? []) {
      for (const label of wholeList(items, params) ?? []) (setup.placedItems ??= []).push({ at, label });
    }
    for (const sign of bundle.signs ?? []) {
      if (typeof sign === "string") for (const text of wholeList(sign, params) ?? [fill(sign, params)]) { if (text) setup.signs.push({ text, big: false }); }
      else { const text = fill(sign.text, params); if (text) setup.signs.push({ text, big: sign.big === true, ...(sign.at && { at: sign.at }) }); }
    }
    for (const [key, thing] of Object.entries(bundle.things ?? {})) {
      const actions = actionsOf(bundle, key, params, options.packages);
      // A thing whose every action belongs to a package not installed (a counter's card reader) or to a choice not made
      // (its cash till while it takes cards only) is not there.
      if (!actions.length && Object.keys(thing.actions).length) continue;
      let label = fill(thing.label, params) || key;
      for (let n = 2; setup.things.some((other) => other.label === label); n += 1) label = fill(thing.label, params) + " " + n;
      setup.things.push({ id: bundle.id + "/" + key, label, actions, ...(thing.at && { at: thing.at }) });
    }
    for (const recipe of networksOf(bundle, params)) if (!setup.networks.includes(recipe)) setup.networks.push(recipe);
    if (bundle.wages) {
      const sum = numberOf(bundle.wages.sum, params), hour = numberOf(bundle.wages.at, params);
      staffed = true;
      if (sum && sum > 0 && hour !== undefined && hour >= 0 && hour < 24) setup.wages = { sum: Math.round(sum), hour: Math.floor(hour) };
    }
    const till = numberOf(bundle.till, params);
    if (till !== undefined) setup.till = Math.max(0, Math.round(till));
    if (bundle.roles) setup.roles = bundle.roles;
    if (bundle.staff) { staffed = true; const value = params[bundle.staff.slice(1, -1)]; if (isList(value)) setup.staff.push(...value); }
    if (bundle.stop) setup.stop = true;
    if (bundle.work) {
      staffed = true;
      setup.work = { at: fill(bundle.work.at, params), stock: (wholeList(bundle.work.stock, params) ?? []).flatMap(readNeeds),
        jobs: (wholeList(bundle.work.jobs, params) ?? []).flatMap(text => readJob(text) ?? []) };
    }
    const capacity = numberOf(bundle.capacity, params);
    if (capacity !== undefined) setup.capacity = capacity;
  }
  if (staffed && !setup.staff.length) setup.staff.push(...(options.members ?? []));
  setup.rules = rules.join(" ");
  // Spots named twice (a counter from two bundles) are one spot.
  setup.spots = setup.spots.filter((spot, i) => setup.spots.findIndex((other) => other.name === spot.name) === i);
  return setup;
}

/** The bundles a place carries when its author attached none: open space outdoors, a plain room indoors. */
export const defaultBundles = (outdoor: boolean): AttachedBundle[] => [{ bundle: outdoor ? "open-space" : "room-with-rules" }];

/** A single "studio" or "open room" spot declares a shared living space. Its bed, seating and counter
 * are separate positions within earshot. An enclosed bathroom and the outside remain separate. */
export function openPlanHome(setup: Pick<PlaceSetup, "spots">): boolean {
  const inside = setup.spots.filter(s => !s.outside);
  return inside.length === 1 && /^(?:open room|studio)$/i.test(inside[0]?.name.trim() ?? "");
}

export function homeRoomForArea(area: string | undefined, openPlan: boolean) {
  return openPlan && (area === "living room" || area === "kitchen" || area === "bedroom") ? "open room" : area;
}

/** Physical areas represented in both household stock and actor positions. */
export function householdSurfaceArea(spot: string) {
  if (["fridge", "table", "counter", "kitchen table", "dining table"].includes(spot)) return "kitchen";
  if (["desk", "sofa", "sewing table", "doorway", "open room", "studio"].includes(spot)) return "living room";
  if (spot === "bed") return "bedroom";
  return undefined;
}
