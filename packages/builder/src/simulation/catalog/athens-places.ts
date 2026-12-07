// Classical Athens (c. 400 BC) districts (demes) and historically attested places as world-agnostic data:
// opening hours and affordances reflect Athenian daily rhythm (dawn fountain house & Pnyx assembly,
// morning Agora market, council & courts, afternoon palaistra & crafts, evening dining & watch).
import { minuteOf, type PlaceAffordance } from "@noopolis/model";

export interface AthensDistrict { id: string; name: string; streets: string; description: string }
export interface AthensPlace {
  id: string;
  name: string;
  district: string;
  use: string;
  outdoor?: true;
  description: string;
  affordances: PlaceAffordance[];
}

export const athensDistricts: readonly AthensDistrict[] = [
  { id: "agora", name: "The Agora", streets: "Panathenaic Way, West Agora Street and South Agora Street",
    description: "The civic and commercial heart of Athens below Kolonos Agoraios: stoas, council house, Tholos, lawcourt, mint and fountain house." },
  { id: "acropolis-kydathenaion", name: "Acropolis & Kydathenaion", streets: "Street of the Tripods, Kydathenaion Road and Acropolis East Lane",
    description: "The sacred Acropolis rock crowned by Parthenon, Erechtheion and Propylaia, the Theatre of Dionysos and noble courtyard houses of Kydathenaion." },
  { id: "pnyx-melite", name: "Pnyx, Areopagus & Melite", streets: "Street of the Marble Workers, Pnyx Way, Melite Lane and Peiraic Road",
    description: "The democratic assembly hill of the Pnyx, the council rock of the Areopagus, marble workshops and courtyard houses leading toward the Long Walls." },
  { id: "kerameikos", name: "Kerameikos & Dipylon", streets: "Panathenaic Way, Sacred Way and Kerameikos Potters Street",
    description: "The potters' quarter beside the Eridanos stream, the Dipylon and Sacred Gates, the Pompeion and the city palaistra." },
];

const hours = (open: string, close: string): [number, number] => [minuteOf(open), minuteOf(close)];
type Hours = readonly [string, string];
const offer = (kind: string, satisfies: string[], [open, close]: Hours, apparatus?: string): PlaceAffordance =>
  ({ kind, satisfies, hours: hours(open, close), ...(apparatus && { apparatus }) });
const work = (open: Hours, apparatus: string): PlaceAffordance => offer("work", ["work"], open, apparatus);

export const athensPlaces: readonly AthensPlace[] = [
  // The Agora
  { id: "hephaisteion", name: "Temple of Hephaistos", district: "agora", use: "temple",
    description: "The Doric temple of Hephaistos and Athena crowning Kolonos Agoraios above the metalworkers' quarter.",
    affordances: [offer("worship", ["worship"], ["06:00", "19:00"], "ideological"), work(["06:00", "18:30"], "ideological")] },
  { id: "stoa-poikile", name: "Stoa Poikile", district: "agora", use: "plaza",
    description: "The Painted Stoa along the northern Agora, hung with murals of Marathon and Troy where citizens and philosophers debate.",
    affordances: [offer("social", ["social", "leisure"], ["07:00", "21:00"], "ideological"),
      offer("shopping", ["shopping", "store_goods"], ["08:00", "14:00"], "economic"), work(["07:30", "19:00"], "ideological")] },
  { id: "stoa-zeus", name: "Stoa of Zeus Eleutherios", district: "agora", use: "plaza",
    description: "The winged marble stoa dedicated to Zeus the Liberator, a favorite morning and afternoon walk for conversation and philosophy.",
    affordances: [offer("social", ["social", "leisure"], ["07:00", "20:00"], "ideological"), work(["07:30", "18:00"], "ideological")] },
  { id: "royal-stoa", name: "Royal Stoa", district: "agora", use: "courthouse",
    description: "Seat of the Archon Basileus where the laws of Solon stand inscribed on stone and religious indictments are heard.",
    affordances: [work(["07:00", "16:30"], "governance"), offer("adjudicate", ["adjudicate", "errands"], ["07:30", "16:00"], "governance")] },
  { id: "new-bouleuterion", name: "New Bouleuterion", district: "agora", use: "city-hall",
    description: "Council house of the Boule of 500, preparing decrees for the Pnyx Assembly alongside the Metroon archives.",
    affordances: [work(["07:00", "17:00"], "governance"), offer("adjudicate", ["adjudicate", "errands"], ["07:30", "16:30"], "governance")] },
  { id: "tholos", name: "Tholos", district: "agora", use: "city-hall",
    description: "Round dining hall and round-the-clock headquarters of the fifty prytaneis, keeping the state weights and hearth.",
    affordances: [work(["00:00", "24:00"], "governance"), offer("eating", ["eating", "social"], ["11:30", "22:30"], "governance")] },
  { id: "south-stoa-i", name: "South Stoa I", district: "agora", use: "market",
    description: "Long Doric colonnade bounding the southern Agora with fifteen rooms for magistrates' meals, bankers' tables and merchants.",
    affordances: [offer("store_goods", ["store_goods", "shopping"], ["07:00", "16:00"], "economic"),
      offer("eating", ["eating", "social"], ["11:00", "22:00"], "economic"), work(["07:00", "19:00"], "economic")] },
  { id: "heliaia", name: "Heliaia", district: "agora", use: "courthouse",
    description: "Walled open-air people's court where panels of citizen dikastai cast bronze ballots by water-clock.",
    affordances: [work(["07:00", "16:00"], "governance"), offer("adjudicate", ["adjudicate", "errands"], ["07:30", "15:30"], "governance")] },
  { id: "enneakrounos", name: "Southeast Fountain House", district: "agora", use: "market",
    description: "Columnar spring house beside the Panathenaic Way where household women and enslaved carriers draw daily water in hydriai.",
    affordances: [offer("errands", ["errands", "store_goods"], ["05:00", "20:00"], "economic"),
      offer("social", ["social"], ["05:30", "18:00"]), work(["05:30", "18:00"], "governance")] },
  { id: "mint", name: "Athenian Mint", district: "agora", use: "bank",
    description: "State workshop where public slaves and overseers strike Laurion silver into Athenian owl tetradrachms.",
    affordances: [work(["06:30", "18:00"], "economic"), offer("errands", ["errands"], ["08:00", "16:00"], "economic")] },
  { id: "kolonos-foundry", name: "Kolonos Bronze Foundry", district: "agora", use: "workshop",
    description: "Metalworkers' furnace below the Hephaisteion casting bronze armor, tripods, mirrors and sanctuary dedications.",
    affordances: [work(["06:30", "18:30"], "economic"), offer("shopping", ["shopping", "errands"], ["08:00", "17:00"], "economic")] },
  { id: "agora-square", name: "Athenian Agora", district: "agora", use: "park", outdoor: true,
    description: "The sun-drenched open market square crossed by the Panathenaic Way, bustling with wicker stalls each morning.",
    affordances: [offer("shopping", ["shopping", "store_goods"], ["07:00", "14:00"], "economic"),
      offer("social", ["social", "leisure"], ["06:00", "22:00"])] },

  // Acropolis & Kydathenaion
  { id: "parthenon", name: "Parthenon", district: "acropolis-kydathenaion", use: "temple",
    description: "The marble temple of Athena Parthenos on the Acropolis summit, housing the chryselephantine cult statue and civic treasury.",
    affordances: [offer("worship", ["worship"], ["06:00", "19:00"], "ideological"), work(["06:30", "18:00"], "ideological")] },
  { id: "erechtheion", name: "Erechtheion", district: "acropolis-kydathenaion", use: "temple",
    description: "Ionic sanctuary of Athena Polias, Poseidon-Erechtheus and the sacred olive tree, tended by the Priestess of Athena.",
    affordances: [offer("worship", ["worship"], ["06:00", "19:00"], "ideological"), work(["06:00", "18:00"], "ideological")] },
  { id: "propylaia", name: "Propylaia", district: "acropolis-kydathenaion", use: "temple",
    description: "Monumental Doric-Ionic gateway to the Acropolis and Pinakotheke hall overlooking the western ramp.",
    affordances: [offer("worship", ["worship", "social"], ["06:30", "19:00"], "ideological"), work(["06:30", "18:30"], "governance")] },
  { id: "theatre-dionysos", name: "Theatre of Dionysos", district: "acropolis-kydathenaion", use: "theater",
    description: "Timber-benched sanctuary theatre on the Acropolis south slope where tragic and comic choruses rehearse and perform.",
    affordances: [offer("leisure", ["leisure", "social"], ["08:00", "19:30"], "ideological"), work(["08:00", "18:00"], "ideological")] },
  { id: "odeion-pericles", name: "Odeion of Pericles", district: "acropolis-kydathenaion", use: "theater",
    description: "Hypostyle music hall beside the Theatre of Dionysos used for choral rehearsals, rhapsode contests and grain distribution.",
    affordances: [offer("leisure", ["leisure", "social"], ["08:00", "19:00"], "ideological"), work(["08:00", "18:00"], "ideological")] },

  // Pnyx, Areopagus & Melite
  { id: "pnyx", name: "Pnyx Assembly", district: "pnyx-melite", use: "city-hall",
    description: "Terraced hillside auditorium where thousands of Athenian citizens gather at dawn around the rock-cut bema to vote laws and decrees.",
    affordances: [offer("adjudicate", ["adjudicate", "social"], ["06:00", "13:00"], "governance"), work(["06:00", "13:30"], "governance")] },
  { id: "areopagus", name: "Areopagus", district: "pnyx-melite", use: "courthouse",
    description: "Limestone crag northwest of the Acropolis where the ancient Council of the Areopagus tries homicide and sacrilege.",
    affordances: [offer("adjudicate", ["adjudicate"], ["07:00", "16:00"], "governance"), work(["07:30", "16:00"], "governance")] },
  { id: "melite-marble-works", name: "Melite Marble Workshop", district: "pnyx-melite", use: "workshop",
    description: "Stonecarvers' yard on the Street of the Marble Workers shaping grave stelai, herms and temple reliefs in Pentelic marble.",
    affordances: [work(["06:30", "18:30"], "economic"), offer("shopping", ["shopping", "errands"], ["08:00", "17:00"], "economic")] },

  // Kerameikos & Dipylon
  { id: "dipylon-gate", name: "Dipylon Gate", district: "kerameikos", use: "police-station",
    description: "Double-courtyard fortress gate of the Themistoclean Wall manned by Scythian archers watching the Dromos road from the Academy.",
    affordances: [work(["00:00", "24:00"], "governance"), offer("errands", ["errands"], ["05:30", "21:00"], "governance")] },
  { id: "pompeion", name: "Pompeion", district: "kerameikos", use: "plaza",
    description: "Peristyle hall beside the Dipylon Gate storing Panathenaic festival gear and hosting civic banquets.",
    affordances: [offer("social", ["social", "eating"], ["09:00", "22:00"], "ideological"), work(["08:00", "18:00"], "governance")] },
  { id: "palaistra", name: "City Palaistra", district: "kerameikos", use: "baths",
    description: "Colonnaded wrestling court along the Kerameikos approach where ephebes and citizens train, oil up and talk philosophy each afternoon.",
    affordances: [offer("leisure", ["leisure", "social"], ["10:00", "19:30"], "ideological"), work(["08:00", "19:30"], "ideological")] },
  { id: "kerameikos-pottery", name: "Kerameikos Pottery Workshop", district: "kerameikos", use: "workshop",
    description: "Red-figure potters' courtyard and kilns by the Eridanos turning amphorae, kylikes and hydriai for Athenian homes and export.",
    affordances: [work(["06:30", "18:30"], "economic"), offer("shopping", ["shopping", "store_goods"], ["08:00", "17:30"], "economic")] },
];

export function athensPlace(id: string): AthensPlace {
  const place = athensPlaces.find((candidate) => candidate.id === id);
  if (!place) throw Error("Athens has no place " + id + ".");
  return place;
}
