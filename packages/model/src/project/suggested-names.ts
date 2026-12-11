// Names the add forms start from: a person's name, a group's name and purpose, and a person's role, each fitting the
// city the project is laid out in (Dutch names in Amsterdam, Latin ones in Pompeii) and the kind of group. Every
// suggestion is only a starting point the user types over.

export type AddedGroupType = "Team" | "Organization" | "Household" | "Circle";
export const ADDED_GROUP_TYPES: readonly AddedGroupType[] = ["Household", "Organization", "Team", "Circle"];

interface Names { given: readonly string[]; family: readonly string[]; join?: (given: string, family: string) => string; house?: (family: string) => string }

const locales: Record<string, Names> = {
  en: {
    given: ["Maya", "James", "Olivia", "Ethan", "Ava", "Noah", "Grace", "Leo", "Zoe", "Sam", "Nina", "Owen", "Ruby", "Isaac", "Clara",
      "Felix", "Iris", "Theo", "Hazel", "Miles", "Elena", "Jonah", "Priya", "Marcus"],
    family: ["Johnson", "Garcia", "Smith", "Chen", "Patel", "Williams", "Brown", "Rivera", "Okafor", "Kim"],
  },
  nl: {
    given: ["Daan", "Sanne", "Lieke", "Jeroen", "Femke", "Bram", "Noor", "Pieter", "Anouk", "Thijs", "Maartje", "Joris", "Sem", "Fleur",
      "Ruben", "Iris", "Wouter", "Esther", "Koen", "Marit", "Gijs", "Floor", "Stijn", "Hanneke"],
    family: ["de Vries", "Jansen", "Bakker", "Visser", "Smit", "Meijer", "de Boer", "Mulder", "Bos", "Vos"],
  },
  de: {
    given: ["Lukas", "Anna", "Jonas", "Lea", "Felix", "Marie", "Paul", "Sophie", "Jan", "Hannah", "Moritz", "Clara", "Tobias", "Greta",
      "Niklas", "Ida", "Emil", "Frieda"],
    family: ["Müller", "Schmidt", "Schneider", "Fischer", "Weber", "Becker", "Wagner", "Hoffmann"],
  },
  fr: {
    given: ["Camille", "Louis", "Léa", "Hugo", "Chloé", "Jules", "Manon", "Lucas", "Inès", "Arthur", "Margaux", "Théo", "Zoé", "Gabriel"],
    family: ["Martin", "Bernard", "Dubois", "Moreau", "Laurent", "Lefèvre", "Roux", "Fournier"],
  },
  it: {
    given: ["Giulia", "Marco", "Chiara", "Luca", "Sofia", "Matteo", "Elena", "Andrea", "Francesca", "Lorenzo", "Alessia", "Davide"],
    family: ["Rossi", "Bianchi", "Romano", "Ricci", "Conti", "Gallo", "Esposito", "Marino"],
  },
  es: {
    given: ["Valentina", "Mateo", "Martina", "Santiago", "Lucía", "Thiago", "Camila", "Joaquín", "Florencia", "Tomás", "Sofía", "Benjamín"],
    family: ["González", "Rodríguez", "Fernández", "López", "Martínez", "Pérez", "Gómez", "Díaz"],
  },
  ja: {
    given: ["Haruto", "Yui", "Sota", "Hina", "Ren", "Aoi", "Yuto", "Mio", "Kaito", "Sakura", "Riku", "Yuna"],
    family: ["Sato", "Suzuki", "Takahashi", "Tanaka", "Watanabe", "Ito", "Yamamoto", "Nakamura"],
  },
  la: {
    given: ["Marcus", "Julia", "Gaius", "Livia", "Lucius", "Cornelia", "Titus", "Octavia", "Quintus", "Claudia", "Sextus", "Valeria"],
    family: ["Valerius", "Cornelius", "Fabius", "Julius", "Claudius", "Aemilius", "Caecilius", "Popidius"],
    house: (family) => "House of " + family,
  },
  grc: {
    given: ["Nikias", "Theano", "Kleon", "Myrto", "Lysias", "Aspasia", "Demeas", "Phila", "Hermon", "Glyke", "Philon", "Lysistrate"],
    family: ["Melite", "Kollytos", "Kydathenaion", "Skambonidai", "Alopeke", "Kerameis"],
    join: (given, family) => given + " of " + family,
    house: (family) => "House in " + family,
  },
};

// The layout ids each name list fits, by their start; anything else speaks English.
const localeOf: [prefix: string, locale: string][] = [
  ["amsterdam", "nl"], ["berlin", "de"], ["paris", "fr"], ["evian", "fr"], ["florence", "it"], ["tokyo", "ja"],
  ["buenos-aires", "es"], ["rome", "la"], ["imperial-rome", "la"], ["pompeii", "la"], ["athens", "grc"], ["classical-athens", "grc"],
];

const namesFor = (layout: string | undefined): Names =>
  locales[localeOf.find(([prefix]) => layout?.startsWith(prefix))?.[1] ?? "en"] ?? (locales["en"] as Names);

type Random = () => number;
const pick = <T>(list: readonly T[], random: Random): T => list[Math.floor(random() * list.length) % list.length] as T;

// The first of `make`'s tries not already taken, else the first with a number after it.
function fresh(taken: readonly string[], make: () => string): string {
  const used = new Set(taken.map((name) => name.trim().toLowerCase()));
  let first = "";
  for (let i = 0; i < 24; i++) {
    const name = make();
    first ||= name;
    if (!used.has(name.toLowerCase())) return name;
  }
  for (let n = 2; ; n++) if (!used.has((first + " " + n).toLowerCase())) return first + " " + n;
}

// A first name nobody in `taken` has yet, while the city has one left.
function freshGiven(names: Names, taken: readonly string[], random: Random): string {
  const used = new Set(taken.map((name) => name.trim().split(/\s+/)[0]?.toLowerCase()));
  const free = names.given.filter((given) => !used.has(given.toLowerCase()));
  return pick(free.length ? free : names.given, random);
}

/** A person's full name fitting the city of `layout`, not one of `taken`, with a first name nobody there has yet. */
export function suggestPersonName(taken: readonly string[], layout?: string, random: Random = Math.random): string {
  const names = namesFor(layout), join = names.join ?? ((given: string, family: string) => given + " " + family);
  return fresh(taken, () => join(freshGiven(names, taken, random), pick(names.family, random)));
}

/** A person's name for a household: someone of that family when the household is named for one. */
export function suggestMemberName(taken: readonly string[], household: string | undefined, layout?: string, random: Random = Math.random): string {
  const names = namesFor(layout), join = names.join ?? ((given: string, family: string) => given + " " + family);
  const family = householdFamily(household, layout);
  return family ? fresh(taken, () => join(freshGiven(names, taken, random), family)) : suggestPersonName(taken, layout, random);
}

/** The family a household is named for: one of the city's ("de Vries family", "House of Valerius"), or any name the
 *  user gave it in the same form ("Okafor family"). */
export function householdFamily(household: string | undefined, layout?: string): string | undefined {
  const names = namesFor(layout), name = household?.trim() ?? "";
  if (!name) return undefined;
  const known = names.family.find((each) => (names.house?.(each) ?? each + " family") === name);
  if (known) return known;
  const own = /^(?:house (?:of|in) (.+)|(.+?) family)$/i.exec(name);
  return own?.[1] ?? own?.[2];
}

/** `person` with the family name of `household`, keeping their first name: someone who moves into a family's home. */
export function familyMemberName(person: string, household: string | undefined, layout?: string): string {
  const names = namesFor(layout), join = names.join ?? ((given: string, family: string) => given + " " + family);
  const family = householdFamily(household, layout), given = person.trim().split(/\s+/)[0];
  return family && given ? join(given, family) : person;
}

const teams = ["Harbour Crew", "Night Desk", "Field Team", "Studio Team", "Repair Crew", "Kitchen Crew", "Research Desk", "Delivery Team"];
const circles = ["Book Club", "Neighbours' Circle", "Chess Club", "Choir", "Running Club", "Garden Club", "Card Night", "Supper Club"];
const businesses = ["Bakery", "Books", "Bicycle Repair", "Design Studio", "Trading Co.", "Grocers", "Print Shop", "Tailors"];

/** A group's name for its type, fitting the city of `layout`, not one of `taken`. */
export function suggestGroupName(type: string, taken: readonly string[], layout?: string, random: Random = Math.random): string {
  const names = namesFor(layout);
  switch (type) {
    case "Household": return fresh(taken, () => { const family = pick(names.family, random); return names.house?.(family) ?? family + " family"; });
    case "Organization": return fresh(taken, () => pick(names.family, random) + " " + pick(businesses, random));
    case "Circle": return fresh(taken, () => pick(circles, random));
    default: return fresh(taken, () => pick(teams, random));
  }
}

/** A place's name for its kind ("Bakery", "School"), fitting the city of `layout`, not one of `taken`. */
export function suggestPlaceName(kind: string, taken: readonly string[], layout?: string, random: Random = Math.random): string {
  const names = namesFor(layout);
  return fresh(taken, () => pick(names.family, random) + " " + kind);
}

const purposes: Record<AddedGroupType, string> = {
  Household: "A home. The people here live, eat and sleep under one roof.",
  Organization: "A workplace. Its people come here each day to work together.",
  Team: "A small group that works side by side on shared tasks.",
  Circle: "Friends and neighbours who meet up now and then.",
};
/** The purpose a new group of `type` starts with. */
export const groupPurpose = (type: string): string => purposes[type as AddedGroupType] ?? purposes.Team;

const roles: Record<AddedGroupType, readonly string[]> = {
  Household: ["Resident"],
  Organization: ["Manager", "Clerk", "Bookkeeper", "Analyst"],
  Team: ["Team member"],
  Circle: ["Member"],
};
// A workplace's roles by what it is, found in its building's use, else its name: the first is the one who runs it.
const workRoles: [RegExp, readonly string[]][] = [
  [/bak/i, ["Head baker", "Baker", "Shop assistant"]],
  [/school|college|universit|academy|kindergarten|nursery/i, ["Head teacher", "Teacher", "Teaching assistant"]],
  [/pharmac/i, ["Pharmacist", "Pharmacy assistant", "Cashier"]],
  [/gym/i, ["Gym manager", "Trainer", "Receptionist"]],
  [/cinema/i, ["Cinema manager", "Projectionist", "Usher"]],
  [/community/i, ["Centre manager", "Youth worker", "Volunteer"]],
  [/librar|archive/i, ["Head librarian", "Librarian", "Archivist"]],
  [/book/i, ["Bookseller", "Shop assistant", "Buyer"]],
  [/bicycle|repair|depot|mechanic/i, ["Head mechanic", "Mechanic", "Apprentice"]],
  [/press|news/i, ["Editor", "Reporter", "Photographer"]],
  [/design|studio/i, ["Studio lead", "Designer", "Illustrator"]],
  [/print/i, ["Master printer", "Printer", "Typesetter"]],
  [/tailor|textile/i, ["Master tailor", "Tailor", "Cutter"]],
  [/cafe|restaurant|kitchen|bar\b/i, ["Owner", "Cook", "Barista", "Waiter"]],
  [/clinic|hospital/i, ["Doctor", "Nurse", "Receptionist"]],
  [/grocer|market|shop|mall|store/i, ["Shopkeeper", "Shop assistant", "Cashier", "Stock clerk"]],
  [/workshop|works|granary/i, ["Foreman", "Craftsperson", "Apprentice"]],
];
// Map uses too broad to name a trade by: the group's name tells more.
const broadUses = new Set(["house", "shop", "works", "civic"]);
const rolesOf = (text: string): readonly string[] | undefined =>
  text ? workRoles.find(([test]) => test.test(text))?.[1] : undefined;

/** Where a person works, as far as their role goes: the building's use (an office, a cafe, a map "shop") and the
 *  group's name. */
export interface RolePlace { use?: string | undefined; name?: string | undefined }

/** The roles people in a group of `type` take, fitting its building and name, the one who runs it first. */
export function placeRoles(type: string, place: RolePlace = {}): readonly string[] {
  const own = roles[type as AddedGroupType] ?? roles.Team, use = place.use ?? "";
  // A building of a known kind (an office, a cafe) decides; a broad one or none leaves it to the name.
  return type !== "Organization" ? own
    : use && !broadUses.has(use) ? rolesOf(use) ?? own : rolesOf(place.name ?? "") ?? rolesOf(use) ?? own;
}

/** The role a new person in a group of `type` starts with, fitting its building and name; none outside a group. The
 *  first person in a workplace runs it, the others take roles not in `taken` while any are left. */
export function suggestRole(type: string | undefined, place: RolePlace = {}, taken: readonly string[] = [], random: Random = Math.random): string {
  if (!type) return "";
  const list = placeRoles(type, place);
  if (list.length === 1 || !taken.length) return list[0] as string;
  const rest = list.slice(1), free = rest.filter((role) => !taken.includes(role));
  return pick(free.length ? free : rest, random);
}
