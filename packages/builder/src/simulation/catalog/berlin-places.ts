// Berlin's six Mitte districts and the places in them, as world-agnostic data: each place names its district, what it
// is for (building use and multi-function affordances with opening hours) and never where it stands. The layout a
// world preset chooses decides the geometry; the same table relocates unchanged into any other street world.
import { minuteOf, type PlaceAffordance } from "@noopolis/model";

export interface BerlinDistrict { id: string; name: string; streets: string; description: string }
export interface BerlinPlace {
  id: string;
  name: string;
  district: string;
  // The building use (a place kind); an outdoor place (a square, garden or park) is laid out as a park.
  use: string;
  outdoor?: true;
  school?: true;
  description: string;
  affordances: PlaceAffordance[];
}

export const berlinDistricts: readonly BerlinDistrict[] = [
  { id: "regierungsviertel", name: "Regierungsviertel & Hauptbahnhof", streets: "Scheidemannstraße, Ebertstraße and Europaplatz",
    description: "The parliamentary quarter between Berlin Hauptbahnhof, the Reichstag and the Tiergarten edge." },
  { id: "dorotheenstadt", name: "Dorotheenstadt & Unter den Linden", streets: "Unter den Linden, Friedrichstraße and Pariser Platz",
    description: "The neoclassical boulevard from Brandenburger Tor past the Staatsbibliothek to Bahnhof Friedrichstraße." },
  { id: "friedrichstadt", name: "Friedrichstadt & Gendarmenmarkt", streets: "Charlottenstraße, Markgrafenstraße and Französische Straße",
    description: "Baroque grid around the Gendarmenmarkt, the Konzerthaus, a neighborhood bank and quiet cafes." },
  { id: "museumsinsel", name: "Alt-Cölln & Museumsinsel", streets: "Am Lustgarten, Bodestraße and Fischerinsel",
    description: "The Spree island with Berliner Dom, Altes Museum, Lustgarten and the Fischerinsel apartment towers." },
  { id: "alt-berlin", name: "Alt-Berlin & Alexanderplatz", streets: "Rathausstraße, Spandauer Straße and Karl-Liebknecht-Straße",
    description: "The historic civic core around Rotes Rathaus, the Fernsehturm, St. Marienkirche and the Nikolaiviertel." },
  { id: "spandauer-vorstadt", name: "Spandauer Vorstadt & Scheunenviertel", streets: "Oranienburger Straße, Auguststraße, Linienstraße and Torstraße",
    description: "Gründerzeit Altbau blocks with Hinterhof courtyards, galleries, a bakery, a late-night Späti and a school." },
];

const hours = (open: string, close: string): [number, number] => [minuteOf(open), minuteOf(close)];
type Hours = readonly [string, string];
const offer = (kind: string, satisfies: string[], [open, close]: Hours, apparatus?: string): PlaceAffordance =>
  ({ kind, satisfies, hours: hours(open, close), ...(apparatus && { apparatus }) });
const work = (open: Hours, apparatus: string): PlaceAffordance => offer("work", ["work"], open, apparatus);

const day: Hours = ["08:00", "18:00"];
const shop: Hours = ["07:00", "20:00"];

export const berlinPlaces: readonly BerlinPlace[] = [
  // Regierungsviertel & Hauptbahnhof
  { id: "hauptbahnhof", name: "Berlin Hauptbahnhof", district: "regierungsviertel", use: "depot",
    description: "The glass crossing station linking elevated Stadtbahn platforms, regional rail and BVG street lines.",
    affordances: [
      work(["00:00", "24:00"], "economic"),
      offer("errands", ["errands", "shopping"], ["06:00", "23:00"], "economic"),
      offer("eating", ["eating", "hunger", "social"], ["06:00", "23:00"], "economic"),
    ] },
  { id: "reichstag", name: "Reichstagsgebäude", district: "regierungsviertel", use: "city-hall",
    description: "The parliamentary building with the plenary chamber, public viewing galleries and glass dome.",
    affordances: [work(day, "governance"), offer("adjudicate", ["adjudicate", "errands"], ["09:00", "18:00"], "governance"),
      offer("social", ["social", "leisure"], ["09:00", "21:00"], "governance")] },
  { id: "charite-mitte", name: "Charité Campus-Klinik", district: "regierungsviertel", use: "clinic",
    description: "The central teaching hospital and outpatient clinic serving residents across Mitte.",
    affordances: [offer("care", ["care"], ["00:00", "24:00"], "governance"), work(["07:00", "22:00"], "governance")] },
  { id: "brandenburger-tor", name: "Brandenburger Tor", district: "regierungsviertel", use: "plaza",
    description: "The neoclassical sandstone gatehouse at the western end of Unter den Linden with its Room of Silence.",
    affordances: [offer("social", ["social", "leisure"], ["00:00", "24:00"]),
      offer("errands", ["errands"], ["09:00", "18:00"], "governance"), work(["08:00", "20:00"], "governance")] },
  // Dorotheenstadt & Unter den Linden
  { id: "akademie-der-kuenste", name: "Akademie der Künste", district: "dorotheenstadt", use: "museum",
    description: "Exhibitions, public readings and studio talks behind the glass facade on Pariser Platz.",
    affordances: [offer("social", ["social", "leisure"], ["10:00", "21:00"], "ideological"),
      offer("teach", ["teach", "leisure"], ["10:00", "19:00"], "ideological"), work(["09:00", "21:00"], "ideological")] },
  { id: "staatsbibliothek", name: "Staatsbibliothek zu Berlin", district: "dorotheenstadt", use: "library",
    description: "The historic research library on Unter den Linden where students read and archivists keep collections.",
    affordances: [offer("teach", ["teach", "school", "social"], ["09:00", "21:00"], "ideological"),
      work(["08:30", "21:00"], "governance")] },
  { id: "friedrichstrasse-buchhandlung", name: "Friedrichstraße Buchhandlung", district: "dorotheenstadt", use: "press",
    description: "A street-level bookshop and small print room at Friedrichstraße 15 near the Stadtbahn viaduct.",
    affordances: [work(["08:00", "19:00"], "ideological"),
      offer("shopping", ["shopping", "errands"], ["09:00", "19:30"], "economic")] },
  { id: "pariser-platz", name: "Pariser Platz", district: "dorotheenstadt", use: "park", outdoor: true,
    description: "The limestone plaza east of Brandenburger Tor where neighbors, cyclists and visitors cross paths.",
    affordances: [offer("social", ["social", "leisure"], ["00:00", "24:00"]),
      offer("rest", ["energy", "leisure"], ["06:00", "23:00"])] },
  // Friedrichstadt & Gendarmenmarkt
  { id: "konzerthaus", name: "Konzerthaus Berlin", district: "friedrichstadt", use: "theater",
    description: "Schinkel's concert hall on the Gendarmenmarkt for symphony evenings, rehearsals and chamber matinees.",
    affordances: [offer("leisure", ["leisure", "social"], ["17:00", "23:30"], "ideological"),
      work(["11:00", "23:30"], "ideological")] },
  { id: "charlottenstrasse-bank", name: "Charlottenstraße Sparkasse", district: "friedrichstadt", use: "bank",
    description: "A cooperative neighborhood savings bank at Charlottenstraße 15 serving Friedrichstadt households.",
    affordances: [offer("bank", ["bank", "errands"], ["09:00", "17:00"], "economic"), work(day, "economic")] },
  { id: "franzoesische-cafe", name: "Kaffeehaus am Gendarmenmarkt", district: "friedrichstadt", use: "cafe",
    description: "A corner coffee house at Französische Straße 7 with warm lunches, cake and evening tables.",
    affordances: [offer("eating", ["eating", "hunger", "social"], ["07:30", "23:30"], "economic"),
      offer("social", ["social", "leisure"], ["07:30", "23:30"], "economic"), work(["07:00", "23:30"], "economic")] },
  { id: "gendarmenmarkt", name: "Gendarmenmarkt", district: "friedrichstadt", use: "park", outdoor: true,
    description: "The granite-paved square framed by the Konzerthaus and twin domed churches.",
    affordances: [offer("social", ["social", "leisure"], ["00:00", "24:00"]),
      offer("rest", ["energy", "leisure"], ["07:00", "22:00"])] },
  // Alt-Cölln & Museumsinsel
  { id: "berliner-dom", name: "Berliner Dom", district: "museumsinsel", use: "temple",
    description: "The domed cathedral by the Spree for worship, organ recitals and choir rehearsals.",
    affordances: [offer("worship", ["worship"], ["09:00", "20:00"], "ideological"),
      offer("social", ["social", "leisure"], ["09:00", "21:00"], "ideological"), work(["08:00", "21:00"], "ideological")] },
  { id: "altes-museum", name: "Altes Museum", district: "museumsinsel", use: "museum",
    description: "Schinkel's colonnaded stoa and rotunda facing Lustgarten with classical antiquities and study rooms.",
    affordances: [offer("leisure", ["leisure", "teach", "social"], ["10:00", "18:00"], "ideological"),
      work(["09:00", "18:30"], "ideological")] },
  { id: "lustgarten", name: "Lustgarten", district: "museumsinsel", use: "park", outdoor: true,
    description: "The broad lawn and linden terraces between Berliner Dom and Altes Museum.",
    affordances: [offer("social", ["social", "leisure"], ["00:00", "24:00"]),
      offer("rest", ["energy", "leisure"], ["06:00", "23:00"])] },
  // Alt-Berlin & Alexanderplatz
  { id: "rotes-rathaus", name: "Rotes Rathaus", district: "alt-berlin", use: "city-hall",
    description: "The red clinker-brick city hall where municipal permits are issued and council sessions meet.",
    affordances: [work(day, "governance"), offer("errands", ["errands"], ["09:00", "17:00"], "governance"),
      offer("adjudicate", ["adjudicate", "errands"], ["09:00", "17:00"], "governance")] },
  { id: "fernsehturm", name: "Berliner Fernsehturm", district: "alt-berlin", use: "cafe",
    description: "The 368 m television tower on Alexanderplatz with its folded-roof base pavilion, 40 s high-speed lifts, 203 m observation deck and 207 m rotating Sphere cafe.",
    affordances: [offer("eating", ["eating", "hunger", "social"], ["09:00", "23:00"], "economic"),
      offer("leisure", ["leisure", "social"], ["09:00", "23:30"], "economic"),
      work(["08:30", "23:30"], "economic")] },
  { id: "marienkirche", name: "St. Marienkirche", district: "alt-berlin", use: "temple",
    description: "The medieval brick hall church beside the Fernsehturm with quiet pews and evening vespers.",
    affordances: [offer("worship", ["worship"], ["08:00", "20:00"], "ideological"),
      offer("social", ["social", "leisure"], ["09:00", "21:00"], "ideological"), work(["08:00", "20:00"], "ideological")] },
  { id: "nikolaikirche", name: "Nikolaikirche", district: "alt-berlin", use: "temple",
    description: "The twin-spired historic parish church at the heart of the Nikolaiviertel.",
    affordances: [offer("worship", ["worship"], ["09:00", "19:00"], "ideological"),
      offer("social", ["social", "leisure"], ["10:00", "20:00"], "ideological"), work(["09:00", "19:00"], "ideological")] },
  { id: "marx-engels-forum", name: "Marx-Engels-Forum", district: "alt-berlin", use: "park", outdoor: true,
    description: "The shaded riverbank park between the Spree and Rotes Rathaus where neighbors pause at midday.",
    affordances: [offer("social", ["social", "leisure"], ["00:00", "24:00"]),
      offer("rest", ["energy", "leisure"], ["06:00", "22:00"])] },
  // Spandauer Vorstadt & Scheunenviertel
  { id: "oranienburger-spaeti", name: "Oranienburger Späti", district: "spandauer-vorstadt", use: "market",
    description: "A late-evening neighborhood kiosk and grocer at Oranienburger Straße 30 with drinks, bread and sundries.",
    affordances: [offer("store_goods", ["store_goods", "shopping"], ["07:00", "24:00"], "economic"),
      offer("eating", ["eating", "hunger", "social"], ["08:00", "24:00"], "economic"),
      work(["07:00", "24:00"], "economic")] },
  { id: "auguststrasse-galerie", name: "Auguststraße Galerie", district: "spandauer-vorstadt", use: "museum",
    description: "A courtyard art gallery at Auguststraße 58 hosting neighborhood openings and print shows.",
    affordances: [offer("social", ["social", "leisure"], ["11:00", "22:00"], "ideological"),
      offer("shopping", ["shopping"], ["11:00", "19:00"], "economic"), work(["10:00", "22:00"], "ideological")] },
  { id: "linienstrasse-baeckerei", name: "Linienstraße Bäckerei", district: "spandauer-vorstadt", use: "cafe",
    description: "A neighborhood bakery and cafe at Linienstraße 110 with fresh rolls from six in the morning.",
    affordances: [offer("eating", ["eating", "hunger", "social"], shop, "economic"),
      offer("social", ["social", "leisure"], shop, "economic"), work(["05:30", "19:00"], "economic")] },
  { id: "torstrasse-schule", name: "Torstraße Schule", district: "spandauer-vorstadt", use: "school", school: true,
    description: "The neighborhood school at Torstraße 17, serving families across Spandauer Vorstadt and central Mitte.",
    affordances: [offer("teach", ["school", "teach", "social"], ["08:00", "16:00"], "ideological"),
      work(["07:30", "17:00"], "ideological")] },
  { id: "monbijoupark", name: "Monbijoupark", district: "spandauer-vorstadt", use: "park", outdoor: true,
    description: "The riverside park opposite Museumsinsel with chestnut trees, benches and evening walkers.",
    affordances: [offer("social", ["social", "leisure"], ["00:00", "24:00"]),
      offer("rest", ["energy", "leisure"], ["06:00", "23:00"])] },
];

/** The place with this id; the tables are written so every lookup lands. */
export function berlinPlace(id: string): BerlinPlace {
  const place = berlinPlaces.find((candidate) => candidate.id === id);
  if (!place) throw Error("Berlin has no place " + id + ".");
  return place;
}
