// Amsterdam's five districts and the places in them, as world-agnostic data: each place names its district, what it
// is for (building use and multi-function affordances with opening hours) and never where it stands. The layout a
// world preset chooses decides the geometry; the same table relocates unchanged into any other street world.
import { minuteOf, type PlaceAffordance } from "@noopolis/model";

export interface AmsterdamDistrict { id: string; name: string; streets: string; description: string }
export interface AmsterdamPlace {
  id: string;
  name: string;
  district: string;
  // The building use (a place kind); an outdoor place (a square, garden or courtyard) is laid out as a park.
  use: string;
  outdoor?: true;
  school?: true;
  description: string;
  affordances: PlaceAffordance[];
  frontage?: {
    window?: { tone: "red-light"; from: string; to: string; slots?: number };
    terrace?: { seats: number; from: string; to: string };
  };
}

export const amsterdamDistricts: readonly AmsterdamDistrict[] = [
  { id: "de-wallen", name: "De Wallen", streets: "Oudezijds Voorburgwal and the Zeedijk",
    description: "The oldest quarter, around the Oude Kerk, with printers, a corner café and the care post." },
  { id: "centrum", name: "Centrum & Dam", streets: "the Singel and the Spuistraat",
    description: "The civic heart: the Stadhuis on the Dam, the transit dispatch and the Kalverstraat market." },
  { id: "negen-straatjes", name: "De Negen Straatjes", streets: "the Herengracht, Keizersgracht and Prinsengracht",
    description: "Canal houses between the three main canals, with a guild bank, a filmhuis, a bakery and a school." },
  { id: "jordaan", name: "Jordaan", streets: "the Brouwersgracht, Egelantiersgracht and Bloemstraat",
    description: "Artisans' streets around the Noordermarkt, a bicycle workshop, a primary school and a hofje." },
  { id: "plantage", name: "Plantage", streets: "the Plantage Middenlaan and the Entrepotdok",
    description: "Garden district with the Hortus Botanicus, the library and archive, a cultural hall and a clinic." },
];

const hours = (open: string, close: string): [number, number] => [minuteOf(open), minuteOf(close)];
type Hours = readonly [string, string];
const offer = (kind: string, satisfies: string[], [open, close]: Hours, apparatus?: string): PlaceAffordance =>
  ({ kind, satisfies, hours: hours(open, close), ...(apparatus && { apparatus }) });
const work = (open: Hours, apparatus: string): PlaceAffordance => offer("work", ["work"], open, apparatus);

const day: Hours = ["08:00", "18:00"];
const shop: Hours = ["07:00", "19:00"];

export const amsterdamPlaces: readonly AmsterdamPlace[] = [
  // De Wallen
  { id: "oude-kerk", name: "Oude Kerk", district: "de-wallen", use: "temple",
    description: "The oldest church in the city: services, organ recitals and a quiet nave open to all.",
    affordances: [offer("worship", ["worship"], ["09:00", "21:00"], "ideological"),
      offer("social", ["social", "leisure"], ["10:00", "22:00"], "ideological"), work(["08:00", "21:00"], "ideological")] },
  { id: "cafe-t-mandje", name: "Café 't Mandje", district: "de-wallen", use: "cafe",
    description: "A tiny brown café on the Zeedijk where the neighborhood gathers in the evening. Terrace: Zeedijk 63, amenity=cafe with outdoor seating (OpenStreetMap key outdoor_seating, https://wiki.openstreetmap.org/wiki/Key:outdoor_seating).",
    frontage: { terrace: { seats: 16, from: "16:00", to: "01:00" } },
    affordances: [offer("eating", ["eating", "hunger", "social"], ["16:00", "24:00"], "economic"),
      offer("social", ["social", "leisure"], ["16:00", "24:00"], "economic"), work(["15:00", "24:00"], "economic")] },
  { id: "raam-achterburgwal", name: "Achterburgwal windows", district: "de-wallen", use: "window",
    description: "Street-facing windows on Oudezijds Achterburgwal, one of De Wallen's window streets. People stand in the lit glass as a passer-by sees them. Streets listed on the city's night windows, which follow the published window streets.",
    frontage: { window: { tone: "red-light", from: "11:00", to: "03:00", slots: 4 } },
    affordances: [work(["11:00", "03:00"], "economic")] },
  { id: "raam-molensteeg", name: "Molensteeg windows", district: "de-wallen", use: "window",
    description: "Street-facing windows on Molensteeg, a short window alley off the Oudezijds Achterburgwal. The same lit-window shift as the canal, late morning until about three.",
    frontage: { window: { tone: "red-light", from: "11:00", to: "03:00", slots: 3 } },
    affordances: [work(["11:00", "03:00"], "economic")] },
  { id: "cafe-t-loosje", name: "Café 't Loosje", district: "de-wallen", use: "cafe",
    description: "A pub on the Nieuwmarkt with chairs on the pavement. OpenStreetMap node 251168509, amenity=pub, outdoor_seating=yes (https://wiki.openstreetmap.org/wiki/Key:outdoor_seating).",
    frontage: { terrace: { seats: 12, from: "12:00", to: "01:00" } },
    affordances: [offer("eating", ["eating", "hunger", "social"], ["12:00", "24:00"], "economic"),
      offer("social", ["social", "leisure"], ["12:00", "24:00"], "economic"), work(["12:00", "24:00"], "economic")] },
  { id: "cafe-de-zon", name: "Cafe de Zon", district: "de-wallen", use: "cafe",
    description: "A pub at Nieuwmarkt 2 with outdoor seating. OpenStreetMap node 866516424, amenity=pub, outdoor_seating=yes.",
    frontage: { terrace: { seats: 16, from: "11:00", to: "01:00" } },
    affordances: [offer("eating", ["eating", "hunger", "social"], ["11:00", "24:00"], "economic"),
      offer("social", ["social", "leisure"], ["11:00", "24:00"], "economic"), work(["11:00", "24:00"], "economic")] },
  { id: "villa-nieuwmarkt", name: "Villa Nieuwmarkt", district: "de-wallen", use: "cafe",
    description: "A pub at Nieuwmarkt 25. Open until 01:00, later on Friday and Saturday. OpenStreetMap node 4089901003, amenity=pub, outdoor_seating=yes.",
    frontage: { terrace: { seats: 12, from: "11:00", to: "01:00" } },
    affordances: [offer("eating", ["eating", "hunger", "social"], ["11:00", "24:00"], "economic"),
      offer("social", ["social", "leisure"], ["11:00", "24:00"], "economic"), work(["11:00", "24:00"], "economic")] },
  { id: "temple-bar", name: "Temple Bar", district: "de-wallen", use: "cafe",
    description: "A pub at Kloveniersburgwal 2, open until 01:00. OpenStreetMap node 251168506, amenity=pub, outdoor_seating=yes.",
    frontage: { terrace: { seats: 10, from: "11:00", to: "01:00" } },
    affordances: [offer("eating", ["eating", "hunger", "social"], ["11:00", "24:00"], "economic"),
      offer("social", ["social", "leisure"], ["11:00", "24:00"], "economic"), work(["11:00", "24:00"], "economic")] },
  { id: "zeedijk-press", name: "Zeedijk Print & Bookshop", district: "de-wallen", use: "press",
    description: "A letterpress workshop behind a bookshop that prints the neighborhood's posters and pamphlets.",
    affordances: [work(["07:00", "19:00"], "ideological"), offer("shopping", ["shopping", "errands"], ["10:00", "18:00"], "economic")] },
  { id: "warmoesstraat-care", name: "Warmoesstraat Care Post", district: "de-wallen", use: "clinic",
    description: "A walk-in care post for residents and visitors of the old quarter.",
    affordances: [offer("care", ["care"], ["08:00", "20:00"], "governance"), work(["07:30", "20:00"], "governance")] },
  // Centrum & Dam
  { id: "stadhuis", name: "Stadhuis op de Dam", district: "centrum", use: "city-hall",
    description: "Where the council sits, permits are issued and neighborhood disputes are heard.",
    affordances: [work(day, "governance"), offer("errands", ["errands"], ["09:00", "17:00"], "governance"),
      offer("adjudicate", ["adjudicate", "errands"], ["09:00", "17:00"], "governance")] },
  { id: "gvb-dispatch", name: "GVB Centraal Dispatch", district: "centrum", use: "depot",
    description: "The control room that dispatches the city's trams, buses and ferries day and night.",
    affordances: [work(["00:00", "24:00"], "economic")] },
  { id: "kalverstraat-market", name: "Kalverstraat Market", district: "centrum", use: "market",
    description: "Stalls of cheese, herring, flowers and household goods along the Kalverstraat.",
    affordances: [offer("store_goods", ["store_goods", "shopping"], shop, "economic"),
      offer("eating", ["eating", "hunger", "social"], ["09:00", "18:00"], "economic"), work(shop, "economic")] },
  { id: "dam-square", name: "Dam Square", district: "centrum", use: "park", outdoor: true,
    description: "The open square before the Stadhuis where people meet, linger and watch the city go by.",
    affordances: [offer("social", ["social", "leisure"], ["00:00", "24:00"])] },
  // De Negen Straatjes
  { id: "herengracht-bank", name: "Herengracht Guild Bank", district: "negen-straatjes", use: "bank",
    description: "A cooperative bank in a merchant's house that keeps the accounts of guilds and households.",
    affordances: [offer("bank", ["bank", "errands"], ["09:00", "17:00"], "economic"), work(day, "economic")] },
  { id: "keizersgracht-filmhuis", name: "Keizersgracht Filmhuis", district: "negen-straatjes", use: "cinema",
    description: "A small art-house cinema with a piano for silent-film nights.",
    affordances: [offer("social", ["social", "leisure"], ["13:00", "23:30"], "ideological"), work(["12:00", "23:30"], "economic")] },
  { id: "reestraat-bakery", name: "Reestraat Bakery & Café", district: "negen-straatjes", use: "cafe",
    description: "Bread from five in the morning and coffee with appeltaart all day.",
    affordances: [offer("eating", ["eating", "hunger", "social"], ["07:00", "18:00"], "economic"),
      offer("social", ["social", "leisure"], ["07:00", "18:00"], "economic"), work(["05:00", "18:00"], "economic")] },
  { id: "prinsengracht-school", name: "Prinsengracht School", district: "negen-straatjes", use: "school", school: true,
    description: "A primary school in two canal houses, with a playground on the quay.",
    affordances: [offer("teach", ["school", "teach", "social"], ["08:00", "16:00"], "ideological"), work(["07:30", "17:00"], "ideological")] },
  // Jordaan
  { id: "noordermarkt", name: "Noordermarkt Cooperative", district: "jordaan", use: "market",
    description: "The market cooperative by the Noorderkerk: farmers' produce, a soup stall and long tables.",
    affordances: [offer("eating", ["eating", "hunger"], ["09:00", "17:00"], "economic"),
      offer("store_goods", ["store_goods", "shopping"], shop, "economic"),
      offer("social", ["social", "leisure"], ["09:00", "18:00"], "economic"), work(shop, "economic")] },
  { id: "brouwersgracht-fietsen", name: "Brouwersgracht Fietsenmaker", district: "jordaan", use: "workshop",
    description: "A bicycle repair shop that rebuilds old frames and lends cargo bikes to neighbors.",
    affordances: [work(["08:00", "18:00"], "economic"), offer("errands", ["errands"], ["09:00", "18:00"], "economic")] },
  { id: "jordaan-school", name: "Jordaan Basisschool", district: "jordaan", use: "school", school: true,
    description: "The neighborhood primary school, a short walk from every street in the Jordaan.",
    affordances: [offer("teach", ["school", "teach", "social"], ["08:00", "16:00"], "ideological"), work(["07:30", "17:00"], "ideological")] },
  { id: "karthuizer-hofje", name: "Karthuizer Hofje", district: "jordaan", use: "park", outdoor: true,
    description: "A quiet almshouse courtyard with a pump and benches, open to visitors during the day.",
    affordances: [offer("social", ["social"], ["08:00", "20:00"]), offer("rest", ["energy", "leisure"], ["08:00", "20:00"])] },
  // Plantage
  { id: "hortus-botanicus", name: "Hortus Botanicus", district: "plantage", use: "park", outdoor: true,
    description: "The old botanical garden, with glasshouses, palms and benches under the trees.",
    affordances: [offer("social", ["social", "leisure"], ["09:00", "18:00"]), offer("rest", ["energy", "leisure"], ["09:00", "18:00"])] },
  { id: "plantage-library", name: "Plantage Library & Archive", district: "plantage", use: "library",
    description: "A public library with the district archive upstairs, where students read and archivists keep the records.",
    affordances: [offer("teach", ["teach", "school", "social"], ["09:00", "20:00"], "ideological"), work(["08:30", "20:00"], "governance")] },
  { id: "artis-hall", name: "Artis Cultural Hall", district: "plantage", use: "museum",
    description: "A cultural hall by the zoo gardens with exhibitions, lectures and concerts.",
    affordances: [offer("social", ["social", "leisure"], ["10:00", "22:00"], "ideological"), work(["09:00", "22:00"], "ideological")] },
  { id: "plantage-clinic", name: "Plantage Clinic", district: "plantage", use: "clinic",
    description: "The district's general practice and pharmacy.",
    affordances: [offer("care", ["care"], ["08:00", "18:00"], "governance"), work(["07:30", "18:30"], "governance")] },
];

/** The place with this id; the tables are written so every lookup lands. */
export function amsterdamPlace(id: string): AmsterdamPlace {
  const place = amsterdamPlaces.find((candidate) => candidate.id === id);
  if (!place) throw Error("Amsterdam has no place " + id + ".");
  return place;
}
