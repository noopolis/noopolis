// Pompeii AD 79 regiones and places as world-agnostic data: six excavated regiones and twenty-one
// attested civic, religious, commercial, bathing and spectacle places with Roman daylight opening hours.
import { minuteOf, type PlaceAffordance } from "@noopolis/model";

export interface PompeiiDistrict { id: string; name: string; streets: string; description: string }
export interface PompeiiPlace {
  id: string;
  name: string;
  district: string;
  use: string;
  outdoor?: true;
  description: string;
  affordances: PlaceAffordance[];
}

export const pompeiiDistricts: readonly PompeiiDistrict[] = [
  { id: "regio-vii", name: "Regio VII (Forum & Baths)", streets: "Via del Foro, Via delle Terme and Via dell'Abbondanza",
    description: "The civic and religious heart around the Forum, Capitolium, Temple of Apollo, Macellum, Eumachia and Stabian Baths." },
  { id: "regio-viii", name: "Regio VIII (Basilica & Theatres)", streets: "Via Marina, Via dei Teatri and Via del Tempio d'Iside",
    description: "The southern ridge holding the Basilica, Curia, Triangular Forum, Large Theatre, Odeon, Temple of Isis and Gladiators' Barracks." },
  { id: "regio-vi", name: "Regio VI (Aristocratic Quarter)", streets: "Via di Mercurio, Via della Fortuna and Via Consolare",
    description: "Grand Samnite and Roman atrium domus from the House of the Faun and Vettii up to Porta Vesuvio and the Castellum Aquae." },
  { id: "regio-i", name: "Regio I (Via dell'Abbondanza)", streets: "Via dell'Abbondanza, Via Stabiana and Via di Castricio",
    description: "Bustling commercial quarter of fulleries, thermopolia, workshops, Porta Stabia muleteers and the House of the Menander." },
  { id: "regio-ii", name: "Regio II (Amphitheatre & Vineyards)", streets: "Via di Nocera, Via della Palestra and Piazzale dell'Anfiteatro",
    description: "The eastern spectacle and garden quarter housing the Amphitheatre, Palaestra Grande and urban vineyards." },
  { id: "regio-ix", name: "Regio IX (Crossroads & Central Baths)", streets: "Via di Nola, Via Stabiana and Via dell'Abbondanza",
    description: "The central crossroads linking Via di Nola and Via dell'Abbondanza, home to Asellina's caupona and the new Central Baths." },
];

const hours = (open: string, close: string): [number, number] => [minuteOf(open), minuteOf(close)];
type Hours = readonly [string, string];
const offer = (kind: string, satisfies: string[], [open, close]: Hours, apparatus?: string): PlaceAffordance =>
  ({ kind, satisfies, hours: hours(open, close), ...(apparatus && { apparatus }) });
const work = (open: Hours, apparatus: string): PlaceAffordance => offer("work", ["work"], open, apparatus);

export const pompeiiPlaces: readonly PompeiiPlace[] = [
  // Regio VII: Forum, Temples, Markets, Baths, Bakery
  { id: "forum-pompeii", name: "Forum of Pompeii", district: "regio-vii", use: "park", outdoor: true,
    description: "The travertine pedestrian civic plaza framed by two-storey colonnades, closed to carts by stone blocks.",
    affordances: [
      offer("social", ["social", "leisure"], ["05:30", "21:30"]),
      offer("adjudicate", ["adjudicate", "errands", "shopping"], ["06:45", "16:00"]),
      offer("care", ["care", "errands"], ["05:30", "20:00"]),
      offer("rest", ["energy", "leisure"], ["05:30", "21:30"]),
    ] },
  { id: "temple-of-jupiter", name: "Temple of Jupiter", district: "regio-vii", use: "temple",
    description: "The Capitoline temple presiding over the northern Forum with Vesuvius rising behind its pediment.",
    affordances: [offer("worship", ["worship"], ["06:00", "18:30"], "ideological"), work(["06:00", "18:00"], "ideological")] },
  { id: "temple-of-apollo", name: "Temple of Apollo", district: "regio-vii", use: "temple",
    description: "Pompeii's oldest colonnaded sanctuary beside the Forum, with marble altar and bronze sundial.",
    affordances: [offer("worship", ["worship"], ["06:00", "18:30"], "ideological"), work(["06:00", "18:00"], "ideological")] },
  { id: "building-of-eumachia", name: "Building of Eumachia", district: "regio-vii", use: "museum",
    description: "Monumental porticoed hall dedicated by the priestess Eumachia for the fullers' guild and wool trade.",
    affordances: [
      offer("social", ["social", "shopping"], ["06:30", "17:30"], "economic"),
      offer("store_goods", ["store_goods", "shopping", "errands"], ["06:30", "17:30"], "economic"),
      work(["06:30", "17:00"], "economic"),
    ] },
  { id: "macellum", name: "Macellum", district: "regio-vii", use: "market",
    description: "The central food market with its 12-columned fish tholos, meat stalls and bankers' tables.",
    affordances: [offer("store_goods", ["store_goods", "shopping"], ["06:00", "17:00"], "economic"),
      offer("eating", ["eating", "hunger"], ["06:30", "16:30"], "economic"), work(["06:00", "17:30"], "economic")] },
  { id: "stabian-baths", name: "Stabian Baths", district: "regio-vii", use: "baths",
    description: "Pompeii's largest public thermae with palaestra, open-air natatio pool, frigidarium, tepidarium and caldarium.",
    affordances: [offer("leisure", ["leisure", "social", "energy"], ["11:00", "19:30"], "economic"), work(["09:00", "20:00"], "economic")] },
  { id: "forum-baths", name: "Forum Baths", district: "regio-vii", use: "baths",
    description: "Vaulted municipal baths just north of the Forum, heated by wood-fired hypocausts for afternoon bathers.",
    affordances: [offer("leisure", ["leisure", "social", "energy"], ["11:30", "19:30"], "economic"), work(["09:30", "20:00"], "economic")] },
  { id: "bakery-modestus", name: "Bakery of Modestus", district: "regio-vii", use: "workshop",
    description: "Pistrinum with four rotary Vesuvian lava mills and a domed brick oven baking circular panis quadratus loaves at dawn.",
    affordances: [offer("store_goods", ["store_goods", "shopping", "eating"], ["05:00", "16:00"], "economic"), work(["04:30", "16:30"], "economic")] },

  // Regio VIII: Basilica, Curia, Theatres, Gladiators, Isis
  { id: "basilica", name: "Basilica of Pompeii", district: "regio-viii", use: "courthouse",
    description: "Monumental 28-column law court and commercial exchange where magistrates hear suits from the western tribunal.",
    affordances: [work(["06:45", "15:00"], "governance"), offer("adjudicate", ["adjudicate", "errands", "social"], ["07:00", "14:30"], "governance")] },
  { id: "curia", name: "Curia of Pompeii", district: "regio-viii", use: "city-hall",
    description: "Council hall at the southern end of the Forum where the ordo decurionum and duoviri govern the colony.",
    affordances: [work(["06:45", "15:00"], "governance"), offer("adjudicate", ["adjudicate", "errands"], ["07:00", "14:30"], "governance")] },
  { id: "large-theatre", name: "Large Theatre", district: "regio-viii", use: "theater",
    description: "Five-thousand-seat semicircular stone theatre hosting Atellan farces, pantomimes and civic assemblies.",
    affordances: [offer("leisure", ["leisure", "social"], ["13:00", "19:30"], "ideological"), work(["10:00", "19:30"], "ideological")] },
  { id: "odeon", name: "Odeon", district: "regio-viii", use: "theater",
    description: "Roofed acoustic theatrum tectum beside the Large Theatre for musical recitals and rhetorical readings.",
    affordances: [offer("leisure", ["leisure", "social"], ["13:00", "19:00"], "ideological"), work(["10:00", "19:00"], "ideological")] },
  { id: "quadriporticus", name: "Quadriporticus of the Theatres", district: "regio-viii", use: "workshop",
    description: "Colonnaded gladiators' barracks (ludus) where Thracians and retiarii drill, repair armor and take meals.",
    affordances: [work(["06:30", "17:00"], "economic"), offer("social", ["social", "leisure"], ["08:00", "18:00"], "economic")] },
  { id: "temple-of-isis", name: "Temple of Isis", district: "regio-viii", use: "temple",
    description: "Walled sanctuary of Isis rebuilt after the AD 62 earthquake, holding dawn and afternoon Nile-water rites.",
    affordances: [offer("worship", ["worship"], ["06:00", "18:00"], "ideological"), work(["05:30", "18:30"], "ideological")] },
  { id: "triangular-forum", name: "Triangular Forum", district: "regio-viii", use: "park", outdoor: true,
    description: "Elevated southern terrace overlooking the Bay of Naples and Sarno valley around the archaic Doric temple.",
    affordances: [
      offer("social", ["social", "leisure"], ["06:00", "21:00"]),
      offer("care", ["care", "errands"], ["05:30", "20:30"]),
      offer("rest", ["energy", "leisure"], ["06:00", "21:00"]),
    ] },

  // Regio VI: Water Infrastructure
  { id: "castellum-aquae", name: "Castellum Aquae", district: "regio-vi", use: "workshop",
    description: "Aqua Augusta water distributor at Porta Vesuvio splitting Serino spring water into three lead mains feeding 42 street fountains.",
    affordances: [work(["06:00", "18:00"], "governance"), offer("care", ["care", "errands"], ["05:30", "20:00"], "governance")] },

  // Regio I: Fullonica & Thermopolium
  { id: "fullonica-stephanus", name: "Fullonica of Stephanus", district: "regio-i", use: "workshop",
    description: "Busy Via dell'Abbondanza cloth fullery with stepped treading basins, cloth press and upper drying terrace.",
    affordances: [work(["06:00", "17:00"], "economic"), offer("store_goods", ["store_goods", "shopping", "errands"], ["06:30", "17:00"], "economic")] },
  { id: "thermopolium-placidus", name: "Thermopolium of Vetutius Placidus", district: "regio-i", use: "market",
    description: "Lively Via dell'Abbondanza hot-food counter with terracotta dolia of spiced stews, lentils and warm wine.",
    affordances: [offer("eating", ["eating", "hunger", "social", "shopping"], ["06:00", "21:30"], "economic"), work(["06:00", "21:30"], "economic")] },

  // Regio II: Amphitheatre, Palaestra, Vineyard
  { id: "amphitheatre", name: "Amphitheatre of Pompeii", district: "regio-ii", use: "stadium",
    description: "Twenty-thousand-seat stone amphitheatre hosting gladiator munera and beast hunts under linen velaria.",
    affordances: [offer("leisure", ["leisure", "social"], ["12:00", "19:30"], "ideological"), work(["09:00", "19:30"], "ideological")] },
  { id: "palaestra-grande", name: "Palaestra Grande", district: "regio-ii", use: "baths",
    description: "Shaded plane-tree exercise yard and central swimming pool beside the Amphitheatre for youth athletics.",
    affordances: [offer("leisure", ["leisure", "social", "energy"], ["07:00", "19:00"], "ideological"), work(["07:00", "19:00"], "ideological")] },
  { id: "foro-boario-vineyard", name: "Foro Boario Vineyard", district: "regio-ii", use: "park", outdoor: true,
    description: "Urban vineyard and wine-pressing garden across from the Amphitheatre tended by Regio II vintners.",
    affordances: [offer("rest", ["energy", "leisure"], ["06:00", "20:00"]), work(["06:00", "16:30"], "economic")] },

  // Regio IX: Caupona
  { id: "caupona-asellina", name: "Caupona of Asellina", district: "regio-ix", use: "market",
    description: "Via dell'Abbondanza tavern famous for hot spiced wine and red-painted election programmata on its plaster facade.",
    affordances: [offer("eating", ["eating", "hunger", "social"], ["08:00", "22:00"], "economic"), work(["07:30", "22:00"], "economic")] },
];

const byId = new Map(pompeiiPlaces.map((p) => [p.id, p]));
export const pompeiiPlace = (id: string): PompeiiPlace => {
  const found = byId.get(id);
  if (!found) throw Error("Unknown Pompeii place: " + id);
  return found;
};
