// Names the add forms start from: a person's name, a group's name and purpose, and a person's role, each fitting the
// city the project is laid out in (Dutch names in Amsterdam, Latin ones in Pompeii) and the kind of group. Every
// suggestion is only a starting point the user types over.

export type AddedGroupType = "Team" | "Organization" | "Household" | "Circle";
export const ADDED_GROUP_TYPES: readonly AddedGroupType[] = ["Household", "Organization", "Team", "Circle"];

interface Names { given: readonly string[]; family: readonly string[]; join?: (given: string, family: string) => string; house?: (family: string) => string }

const locales: Record<string, Names> = {
  en: {
    given: ["Maya", "James", "Olivia", "Ethan", "Ava", "Noah", "Grace", "Leo", "Zoe", "Sam", "Nina", "Owen"],
    family: ["Johnson", "Garcia", "Smith", "Chen", "Patel", "Williams", "Brown", "Rivera", "Okafor", "Kim"],
  },
  nl: {
    given: ["Daan", "Sanne", "Lieke", "Jeroen", "Femke", "Bram", "Noor", "Pieter", "Anouk", "Thijs", "Maartje", "Joris"],
    family: ["de Vries", "Jansen", "Bakker", "Visser", "Smit", "Meijer", "de Boer", "Mulder", "Bos", "Vos"],
  },
  de: {
    given: ["Lukas", "Anna", "Jonas", "Lea", "Felix", "Marie", "Paul", "Sophie", "Jan", "Hannah"],
    family: ["Müller", "Schmidt", "Schneider", "Fischer", "Weber", "Becker", "Wagner", "Hoffmann"],
  },
  fr: {
    given: ["Camille", "Louis", "Léa", "Hugo", "Chloé", "Jules", "Manon", "Lucas", "Inès", "Arthur"],
    family: ["Martin", "Bernard", "Dubois", "Moreau", "Laurent", "Lefèvre", "Roux", "Fournier"],
  },
  it: {
    given: ["Giulia", "Marco", "Chiara", "Luca", "Sofia", "Matteo", "Elena", "Andrea"],
    family: ["Rossi", "Bianchi", "Romano", "Ricci", "Conti", "Gallo", "Esposito", "Marino"],
  },
  es: {
    given: ["Valentina", "Mateo", "Martina", "Santiago", "Lucía", "Thiago", "Camila", "Joaquín"],
    family: ["González", "Rodríguez", "Fernández", "López", "Martínez", "Pérez", "Gómez", "Díaz"],
  },
  ja: {
    given: ["Haruto", "Yui", "Sota", "Hina", "Ren", "Aoi", "Yuto", "Mio"],
    family: ["Sato", "Suzuki", "Takahashi", "Tanaka", "Watanabe", "Ito", "Yamamoto", "Nakamura"],
  },
  la: {
    given: ["Marcus", "Julia", "Gaius", "Livia", "Lucius", "Cornelia", "Titus", "Octavia"],
    family: ["Valerius", "Cornelius", "Fabius", "Julius", "Claudius", "Aemilius", "Caecilius", "Popidius"],
    house: (family) => "House of " + family,
  },
  grc: {
    given: ["Nikias", "Theano", "Kleon", "Myrto", "Lysias", "Aspasia", "Demeas", "Phila"],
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

/** A person's full name fitting the city of `layout`, not one of `taken`. */
export function suggestPersonName(taken: readonly string[], layout?: string, random: Random = Math.random): string {
  const names = namesFor(layout), join = names.join ?? ((given: string, family: string) => given + " " + family);
  return fresh(taken, () => join(pick(names.given, random), pick(names.family, random)));
}

/** A person's name for a household: someone of that family when the household is named for one. */
export function suggestMemberName(taken: readonly string[], household: string | undefined, layout?: string, random: Random = Math.random): string {
  const names = namesFor(layout), join = names.join ?? ((given: string, family: string) => given + " " + family);
  const family = names.family.find((each) => household && (names.house?.(each) ?? each + " family") === household);
  return family ? fresh(taken, () => join(pick(names.given, random), family)) : suggestPersonName(taken, layout, random);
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
  Organization: ["Shop assistant", "Manager", "Clerk", "Craftsperson", "Bookkeeper"],
  Team: ["Team member"],
  Circle: ["Member"],
};
/** The role a new person in a group of `type` starts with; none outside a group. */
export const suggestRole = (type: string | undefined, random: Random = Math.random): string =>
  type ? pick(roles[type as AddedGroupType] ?? roles.Team, random) : "";
