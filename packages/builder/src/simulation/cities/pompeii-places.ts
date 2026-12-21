// Pompeii AD 79 regiones and places as world-agnostic data with real Fiorelli / P-LOD addresses,
// P-LOD URNs (CC BY, p-lod.org) and stable WGS84 parcel coordinates (`mapAt`).
import { minuteOf, type PlaceAffordance } from "@noopolis/model";

export interface PompeiiDistrict { id: string; name: string; streets: string; description: string }
export interface PompeiiPlace {
  id: string;
  name: string;
  district: string;
  use: string;
  address: string;
  plodUrn?: string;
  mapAt?: readonly [number, number];
  outdoor?: true;
  description: string;
  affordances: PlaceAffordance[];
}

export const pompeiiDistricts: readonly PompeiiDistrict[] = [
  { id: "regio-vii", name: "Regio VII (Forum & Baths)", streets: "Via del Foro, Via delle Terme, Via degli Augustali and Via dell'Abbondanza",
    description: "The civic and religious heart around the Forum, Capitolium, Temple of Apollo, Macellum, Eumachia, baths, bakeries and tabernae." },
  { id: "regio-viii", name: "Regio VIII (Basilica & Theatres)", streets: "Via Marina, Via dei Teatri and Via del Tempio d'Iside",
    description: "The southern ridge holding the Basilica, Curia, Comitium, Temple of Venus, Triangular Forum, theatres, Isis sanctuary and barracks." },
  { id: "regio-vi", name: "Regio VI (Aristocratic Quarter)", streets: "Via di Mercurio, Via della Fortuna and Via Consolare",
    description: "Grand Samnite and Roman atrium domus from the House of the Faun, Vettii and Tragic Poet up to Porta Vesuvio and the Castellum Aquae." },
  { id: "regio-i", name: "Regio I (Via dell'Abbondanza)", streets: "Via dell'Abbondanza, Via Stabiana and Via di Castricio",
    description: "Bustling commercial quarter of fulleries, thermopolia, workshops, Porta Stabia muleteers and the House of the Menander." },
  { id: "regio-ii", name: "Regio II (Amphitheatre & Vineyards)", streets: "Via di Nocera, Via della Palestra and Piazzale dell'Anfiteatro",
    description: "The eastern spectacle and garden quarter housing the Amphitheatre, Palaestra Grande and urban vineyards." },
  { id: "regio-ix", name: "Regio IX (Crossroads & Central Baths)", streets: "Via di Nola, Via Stabiana and Via dell'Abbondanza",
    description: "The central crossroads linking Via di Nola and Via dell'Abbondanza, home to Asellina's and Thyrsus's cauponae." },
];

const hours = (open: string, close: string): [number, number] => [minuteOf(open), minuteOf(close)];
type Hours = readonly [string, string];
const offer = (kind: string, satisfies: string[], [open, close]: Hours, apparatus?: string): PlaceAffordance =>
  ({ kind, satisfies, hours: hours(open, close), ...(apparatus && { apparatus }) });
const work = (open: Hours, apparatus: string): PlaceAffordance => offer("work", ["work"], open, apparatus);

const nightFreight = (): PlaceAffordance[] => [
  offer("errands", ["errands", "store_goods"], ["21:30", "23:59"], "economic"),
  offer("errands", ["errands", "store_goods"], ["00:00", "04:00"], "economic"),
];

export const pompeiiPlaces: readonly PompeiiPlace[] = [
  // Regio VII: Forum plaza, major monuments and required civic/religious buildings
  { id: "forum-pompeii", name: "Forum of Pompeii", district: "regio-vii", use: "park", address: "VII.8", plodUrn: "urn:p-lod:id:r7-i8-p1", outdoor: true,
    description: "Travertine pedestrian civic plaza (VII.8) framed by two-storey colonnades, closed to carts by stone blocks.",
    affordances: [
      offer("social", ["social", "leisure"], ["05:30", "20:00"]),
      offer("adjudicate", ["adjudicate", "errands", "shopping"], ["06:45", "16:00"]),
      offer("care", ["care", "errands"], ["05:30", "20:00"]),
      offer("rest", ["energy", "leisure"], ["05:30", "20:00"]),
    ] },
  { id: "temple-of-jupiter", name: "Temple of Jupiter", district: "regio-vii", use: "temple", address: "VII.8.1", plodUrn: "urn:p-lod:id:r7-i8-p1",
    description: "Capitoline temple (VII.8.1) presiding over the northern Forum with Vesuvius rising behind its pediment. Cella images (Jupiter, Juno, Minerva) are reconstructed: only heads survive and the temple was under repair in AD 79.",
    affordances: [offer("worship", ["worship"], ["06:00", "18:30"], "ideological"), work(["06:00", "18:00"], "ideological")] },
  { id: "temple-of-apollo", name: "Temple of Apollo", district: "regio-vii", use: "temple", address: "VII.7.32", plodUrn: "urn:p-lod:id:r7-i7-p32",
    description: "Pompeii's oldest colonnaded sanctuary (VII.7.32) beside the Forum, with marble altar and bronze sundial. The bronze Apollo and Diana stood on the colonnade step: their exact AD 79 places are inferred, and the cella image is lost.",
    affordances: [offer("worship", ["worship"], ["06:00", "18:30"], "ideological"), work(["06:00", "18:00"], "ideological")] },
  { id: "vii-7-31-mensa-ponderaria", name: "Mensa Ponderaria", district: "regio-vii", use: "city-hall", address: "VII.7.31", plodUrn: "urn:p-lod:id:r7-i7-p31",
    mapAt: [40.749412, 14.484490],
    description: "Public weights-and-measures recess (VII.7.31) set into the Apollo precinct wall where magistrates check market measures (CIL X 793).",
    affordances: [work(["06:45", "15:30"], "governance"), offer("adjudicate", ["adjudicate", "errands"], ["07:00", "15:00"], "governance")] },
  { id: "vii-7-29-forum-holitorium", name: "Forum Holitorium", district: "regio-vii", use: "market", address: "VII.7.29", plodUrn: "urn:p-lod:id:r7-i7-p29",
    mapAt: [40.749663, 14.484295],
    description: "Brick-piered grain and produce hall (VII.7.29, Fora venalia) on the northwest Forum edge, unfinished in AD 79 yet active for grain storage.",
    affordances: [offer("store_goods", ["store_goods", "shopping"], ["05:30", "16:30"], "economic"), work(["05:00", "17:00"], "economic"), ...nightFreight()] },
  { id: "vii-7-28-forum-watch", name: "Forum Custodes Post", district: "regio-vii", use: "fire-station", address: "VII.7.28", plodUrn: "urn:p-lod:id:r7-i7-p28",
    mapAt: [40.749841, 14.484210],
    description: "Municipal service and custodian post (VII.7.28) beside the Forum Holitorium hosting daytime guards and night fire-and-lamp patrols.",
    affordances: [work(["00:00", "24:00"], "repressive"), offer("enforce", ["enforce", "errands"], ["00:00", "24:00"], "repressive")] },
  { id: "building-of-eumachia", name: "Building of Eumachia", district: "regio-vii", use: "museum", address: "VII.9.1", plodUrn: "urn:p-lod:id:r7-i9-p1",
    description: "Monumental porticoed hall (VII.9.1) dedicated by the priestess Eumachia for the fullers' guild and wool trade.",
    affordances: [
      offer("social", ["social", "shopping"], ["06:30", "17:30"], "economic"),
      offer("store_goods", ["store_goods", "shopping", "errands"], ["06:30", "17:30"], "economic"),
      work(["06:30", "17:00"], "economic"),
    ] },
  { id: "vii-9-2-temple-of-vespasian", name: "Temple of Vespasian", district: "regio-vii", use: "temple", address: "VII.9.2", plodUrn: "urn:p-lod:id:r7-i9-p2",
    mapAt: [40.749557, 14.485180],
    description: "Sanctuary of the Genius Augusti (VII.9.2) on the east Forum side with its marble bull-sacrifice altar.",
    affordances: [offer("worship", ["worship"], ["06:00", "18:30"], "ideological"), work(["06:00", "18:00"], "ideological")] },
  { id: "vii-9-3-public-lares", name: "Sanctuary of the Public Lares", district: "regio-vii", use: "temple", address: "VII.9.3", plodUrn: "urn:p-lod:id:r7-i9-p3",
    mapAt: [40.749732, 14.485016],
    description: "Apsidal marble-paved shrine (VII.9.3) on the east Forum side honouring the guardian Lares Publici of Pompeii.",
    affordances: [offer("worship", ["worship", "social"], ["06:00", "18:30"], "ideological"), work(["06:00", "18:00"], "ideological")] },
  { id: "macellum", name: "Macellum", district: "regio-vii", use: "market", address: "VII.9.7", plodUrn: "urn:p-lod:id:r7-i9-p8",
    description: "Central food market (VII.9.7) with its 12-columned fish tholos, meat stalls, bankers' tables and imperial cult chapel.",
    affordances: [
      offer("store_goods", ["store_goods", "shopping"], ["06:00", "17:00"], "economic"),
      offer("eating", ["eating", "hunger"], ["06:30", "16:30"], "economic"),
      work(["06:00", "17:30"], "economic"),
      ...nightFreight(),
    ] },
  { id: "vii-4-1-fortuna-augusta", name: "Temple of Fortuna Augusta", district: "regio-vii", use: "temple", address: "VII.4.1", plodUrn: "urn:p-lod:id:r7-i4-p1",
    mapAt: [40.750684, 14.484426],
    description: "Marble podium temple (VII.4.1) built by M. Tullius on Via del Foro (CIL X 820) and tended by the ministri Fortunae Augustae. The apse image is lost and drawn without attributes; the niche portraits are inferred from the finds.",
    affordances: [offer("worship", ["worship"], ["06:00", "18:30"], "ideological"), work(["06:00", "18:00"], "ideological")] },
  { id: "stabian-baths", name: "Stabian Baths", district: "regio-vii", use: "baths", address: "VII.1.8", plodUrn: "urn:p-lod:id:r7-i1-p8",
    description: "Pompeii's largest public thermae (VII.1.8) with palaestra, open-air natatio pool, frigidarium, tepidarium and caldarium.",
    affordances: [offer("leisure", ["leisure", "social", "energy"], ["11:00", "19:30"], "economic"), work(["09:00", "20:00"], "economic")] },
  { id: "forum-baths", name: "Forum Baths", district: "regio-vii", use: "baths", address: "VII.5.2", plodUrn: "urn:p-lod:id:r7-i5-p2",
    description: "Vaulted municipal baths (VII.5.2) north of the Forum, heated by wood-fired hypocausts for afternoon bathers.",
    affordances: [offer("leisure", ["leisure", "social", "energy"], ["11:30", "19:30"], "economic"), work(["09:30", "20:00"], "economic")] },

  // Regio VII: Lupanar, thermopolia, cauponae, hospitia, bakeries and ordinary tabernae
  { id: "vii-12-18-lupanar", name: "Lupanar of Africanus and Victor", district: "regio-vii", use: "market", address: "VII.12.18", plodUrn: "urn:p-lod:id:r7-i12-p18",
    mapAt: [40.750259, 14.486790],
    description: "Two-storey purpose-built commercial establishment (VII.12.18) on Vicolo del Lupanare managed by Africanus and Victor (CIL IV 2258a).",
    affordances: [work(["09:00", "23:15"], "economic"), offer("social", ["social", "leisure"], ["11:00", "23:00"], "economic")] },
  { id: "vii-5-17-thermopolium", name: "Forum Baths Thermopolium", district: "regio-vii", use: "cafe", address: "VII.5.17", plodUrn: "urn:p-lod:id:r7-i5-p17",
    mapAt: [40.750150, 14.484298],
    description: "Hot-food and wine bar (VII.5.17) on the Forum Baths insula serving bathers, Forum clerks and evening passersby.",
    affordances: [offer("eating", ["eating", "hunger", "social"], ["06:00", "23:30"], "economic"), work(["06:00", "23:30"], "economic")] },
  { id: "vii-9-33-thermopolium", name: "Thermopolium by the Macellum", district: "regio-vii", use: "cafe", address: "VII.9.33", plodUrn: "urn:p-lod:id:r7-i9-p33",
    mapAt: [40.750194, 14.485509],
    description: "Hot-food and wine counter (VII.9.33, Casa del Re di Prussia) behind the Macellum serving Forum clerks and evening patrons.",
    affordances: [offer("eating", ["eating", "hunger", "social"], ["06:00", "23:30"], "economic"), work(["06:00", "23:30"], "economic")] },
  { id: "vii-2-33-thermopolium", name: "Marble-Counter Thermopolium", district: "regio-vii", use: "cafe", address: "VII.2.33", plodUrn: "urn:p-lod:id:r7-i2-p33",
    mapAt: [40.750412, 14.485603],
    description: "Via degli Augustali corner thermopolium (VII.2.33) with marble-faced counter and recessed terracotta dolia, lit by oil lamps at night.",
    affordances: [offer("eating", ["eating", "hunger", "social"], ["06:00", "23:30"], "economic"), work(["06:00", "23:30"], "economic")] },
  { id: "vii-12-15-caupona-paris", name: "Caupona and Hospitium of Paris", district: "regio-vii", use: "cafe", address: "VII.12.15", plodUrn: "urn:p-lod:id:r7-i12-p15",
    mapAt: [40.750371, 14.486609],
    description: "Vicolo del Lupanare tavern and lodging house (VII.12.15) pouring hot spiced wine and stews for bathers and night visitors.",
    affordances: [offer("eating", ["eating", "hunger", "social"], ["07:00", "23:45"], "economic"), work(["06:30", "23:45"], "economic")] },
  { id: "vii-1-45-hospitium-sittius", name: "Hospitium of Sittius (Elephant Inn)", district: "regio-vii", use: "cafe", address: "VII.1.45", plodUrn: "urn:p-lod:id:r7-i1-p45",
    mapAt: [40.750267, 14.486965],
    description: "Inn and tavern (VII.1.45) attested by Sittius's painted elephant signboard (CIL IV 806-807), welcoming diners into the evening.",
    affordances: [offer("eating", ["eating", "hunger", "social"], ["07:00", "23:30"], "economic"), work(["07:00", "23:30"], "economic")] },
  { id: "vii-11-11-hospitium", name: "Hospitium of Vicolo del Lupanare", district: "regio-vii", use: "cafe", address: "VII.11.11", plodUrn: "urn:p-lod:id:r7-i11-p11",
    mapAt: [40.750020, 14.486858],
    description: "Large lodging inn with garden court (VII.11.11) near the Stabian Baths hosting merchants, muleteers and evening diners.",
    affordances: [offer("eating", ["eating", "social", "rest"], ["06:30", "23:45"], "economic"), work(["06:30", "23:45"], "economic")] },
  { id: "bakery-modestus", name: "Bakery of Modestus", district: "regio-vii", use: "workshop", address: "VII.1.36", plodUrn: "urn:p-lod:id:r7-i1-p36",
    mapAt: [40.750578, 14.487028],
    description: "Pistrinum (VII.1.36) with four rotary Vesuvian lava mills and a domed brick oven baking circular panis quadratus loaves at dawn.",
    affordances: [offer("store_goods", ["store_goods", "shopping", "eating"], ["05:00", "16:00"], "economic"), work(["04:00", "16:30"], "economic"), ...nightFreight()] },
  { id: "vii-2-20-bakery-priscus", name: "Bakery of Popidius Priscus", district: "regio-vii", use: "workshop", address: "VII.2.20", plodUrn: "urn:p-lod:id:r7-i2-p20",
    mapAt: [40.750710, 14.486003],
    description: "Large grain mill and bakery complex (VII.2.20-22) on Via degli Augustali receiving nocturnal grain carts before firing its ovens.",
    affordances: [offer("store_goods", ["store_goods", "shopping", "eating"], ["05:00", "15:30"], "economic"), work(["04:00", "16:00"], "economic"), ...nightFreight()] },
  { id: "vii-2-3-bakery-proculus", name: "Bakery of P. Paquius Proculus", district: "regio-vii", use: "workshop", address: "VII.2.3", plodUrn: "urn:p-lod:id:r7-i2-p3",
    mapAt: [40.750821, 14.486791],
    description: "Commercial bakery (VII.2.3) on Via Stabiana supplying bread to Regio VII shops and bath crowds.",
    affordances: [offer("store_goods", ["store_goods", "shopping", "eating"], ["05:00", "15:30"], "economic"), work(["04:00", "16:00"], "economic"), ...nightFreight()] },
  { id: "vii-12-13-bakery-sabinus", name: "Bakery of Sabinus", district: "regio-vii", use: "workshop", address: "VII.12.13", plodUrn: "urn:p-lod:id:r7-i12-p13",
    mapAt: [40.750350, 14.486354],
    description: "Neighbourhood panificium (VII.12.13) on Vicolo del Lupanare baking loaves and flatbreads for nearby inns and households.",
    affordances: [offer("store_goods", ["store_goods", "shopping", "eating"], ["05:30", "16:00"], "economic"), work(["04:30", "16:00"], "economic")] },
  { id: "vii-9-55-fish-taberna", name: "Salted-Fish Taberna", district: "regio-vii", use: "market", address: "VII.9.55", plodUrn: "urn:p-lod:id:r7-i9-p55",
    mapAt: [40.749915, 14.485670],
    description: "Corner shop (VII.9.55) behind the Building of Eumachia selling salted fish, garum amphorae and kitchen provisions.",
    affordances: [offer("store_goods", ["store_goods", "shopping"], ["06:30", "17:30"], "economic"), work(["06:00", "18:00"], "economic")] },
  { id: "vii-4-20-wine-taberna", name: "Wine Merchant's Taberna", district: "regio-vii", use: "market", address: "VII.4.20", plodUrn: "urn:p-lod:id:r7-i4-p20",
    mapAt: [40.750321, 14.484821],
    description: "Via degli Augustali wine shop (VII.4.20) north of the Macellum pouring Campanian vintages and filling domestic amphorae.",
    affordances: [offer("store_goods", ["store_goods", "shopping", "eating"], ["07:00", "22:30"], "economic"), work(["07:00", "22:30"], "economic")] },
  { id: "vii-4-24-oil-press", name: "Oil Press of Sex. Numisius Iucundus", district: "regio-vii", use: "workshop", address: "VII.4.24", plodUrn: "urn:p-lod:id:r7-i4-p24",
    mapAt: [40.750371, 14.485068],
    description: "Officina olearia (VII.4.24) on Via degli Augustali pressing Campanian olives and refilling street and household oil lamps.",
    affordances: [offer("store_goods", ["store_goods", "shopping"], ["06:30", "17:00"], "economic"), work(["06:00", "17:00"], "economic")] },
  { id: "vii-1-49-taberna-chryseros", name: "Taberna of M. Stabius Chryseros", district: "regio-vii", use: "market", address: "VII.1.49", plodUrn: "urn:p-lod:id:r7-i1-p49",
    mapAt: [40.750062, 14.487135],
    description: "Via dell'Abbondanza shop (VII.1.49) opposite the Stabian Baths selling terracotta lamps, vessels and everyday wares.",
    affordances: [offer("store_goods", ["store_goods", "shopping"], ["06:30", "18:00"], "economic"), work(["06:30", "18:00"], "economic")] },
  { id: "vii-13-24-taberna-sabinus", name: "Taberna of M. Epidius Sabinus", district: "regio-vii", use: "cafe", address: "VII.13.24", plodUrn: "urn:p-lod:id:r7-i13-p24",
    mapAt: [40.749446, 14.486055],
    description: "Via dell'Abbondanza corner counter (VII.13.24) just east of the Forum serving wine, snacks and evening conversation.",
    affordances: [offer("eating", ["eating", "social", "shopping"], ["06:30", "23:15"], "economic"), work(["06:30", "23:15"], "economic")] },

  // Regio VIII: Basilica, Curia, Comitium, Temple of Venus, Theatres, Gladiators, Isis
  { id: "basilica", name: "Basilica of Pompeii", district: "regio-viii", use: "courthouse", address: "VIII.1.1", plodUrn: "urn:p-lod:id:r8-i1-p1",
    description: "Monumental 28-column law court and commercial exchange (VIII.1.1) where magistrates hear suits from the western tribunal.",
    affordances: [work(["06:45", "15:00"], "governance"), offer("adjudicate", ["adjudicate", "errands", "social"], ["07:00", "14:30"], "governance")] },
  { id: "curia", name: "Curia of Pompeii", district: "regio-viii", use: "city-hall", address: "VIII.2.6-10",
    description: "Municipal council hall (VIII.2.6-10) at the south end of the Forum where the ordo decurionum and duoviri govern the colony.",
    affordances: [work(["06:45", "15:00"], "governance"), offer("adjudicate", ["adjudicate", "errands"], ["07:00", "14:30"], "governance")] },
  { id: "viii-3-32-comitium", name: "Comitium", district: "regio-viii", use: "city-hall", address: "VIII.3.32", plodUrn: "urn:p-lod:id:r8-i3-p32",
    mapAt: [40.748975, 14.485486],
    description: "Open-air colonial voting hall (VIII.3.32 / VIII.3.1) at the southeast corner of the Forum for annual magistrate elections.",
    affordances: [work(["06:45", "15:00"], "governance"), offer("adjudicate", ["adjudicate", "social", "errands"], ["07:00", "15:00"], "governance")] },
  { id: "viii-1-3-temple-of-venus", name: "Temple of Venus", district: "regio-viii", use: "temple", address: "VIII.1.3", plodUrn: "urn:p-lod:id:r8-i1-p3",
    mapAt: [40.748293, 14.483835],
    description: "Terraced sanctuary of Venus Pompeiana (VIII.1.3) above Porta Marina overlooking the Bay of Naples, under post-AD 62 repair.",
    affordances: [offer("worship", ["worship"], ["06:30", "18:00"], "ideological"), work(["06:00", "17:30"], "ideological")] },
  { id: "large-theatre", name: "Large Theatre", district: "regio-viii", use: "theater", address: "VIII.7.20", plodUrn: "urn:p-lod:id:r8-i7-p20",
    description: "Five-thousand-seat semicircular stone theatre (VIII.7.20) hosting Atellan farces, pantomimes and civic assemblies.",
    affordances: [offer("leisure", ["leisure", "social"], ["13:00", "19:30"], "ideological"), work(["10:00", "19:30"], "ideological")] },
  { id: "odeon", name: "Odeon", district: "regio-viii", use: "theater", address: "VIII.7.17", plodUrn: "urn:p-lod:id:r8-i7-p17",
    description: "Roofed acoustic theatrum tectum (VIII.7.17) beside the Large Theatre for musical recitals and rhetorical readings.",
    affordances: [offer("leisure", ["leisure", "social"], ["13:00", "19:00"], "ideological"), work(["10:00", "19:00"], "ideological")] },
  { id: "quadriporticus", name: "Quadriporticus of the Theatres", district: "regio-viii", use: "workshop", address: "VIII.7.16", plodUrn: "urn:p-lod:id:r8-i7-p16",
    description: "Colonnaded gladiators' barracks (VIII.7.16) where Thracians and retiarii drill, repair armor and take meals.",
    affordances: [work(["06:30", "17:00"], "economic"), offer("social", ["social", "leisure"], ["08:00", "18:00"], "economic")] },
  { id: "temple-of-isis", name: "Temple of Isis", district: "regio-viii", use: "temple", address: "VIII.7.28", plodUrn: "urn:p-lod:id:r8-i7-p28",
    description: "Walled sanctuary of Isis (VIII.7.28) rebuilt after the AD 62 earthquake, holding dawn and afternoon Nile-water rites. No image was found in the cella; the Isis statue (Naples 976) stood against the west portico wall.",
    affordances: [offer("worship", ["worship"], ["06:00", "18:00"], "ideological"), work(["05:30", "18:30"], "ideological")] },
  { id: "triangular-forum", name: "Triangular Forum", district: "regio-viii", use: "park", address: "VIII.7.30", plodUrn: "urn:p-lod:id:r8-i7-p30", outdoor: true,
    description: "Elevated southern terrace (VIII.7.30) overlooking the Bay of Naples and Sarno valley around the archaic Doric temple.",
    affordances: [
      offer("social", ["social", "leisure"], ["06:00", "21:30"]),
      offer("care", ["care", "errands"], ["05:30", "21:00"]),
      offer("rest", ["energy", "leisure"], ["06:00", "21:30"]),
    ] },

  // Regio VI: Water Infrastructure & Forum-edge Fullery
  { id: "castellum-aquae", name: "Castellum Aquae", district: "regio-vi", use: "workshop", address: "VI.16",
    description: "Aqua Augusta water distributor (VI.16) at Porta Vesuvio splitting Serino spring water into three lead mains feeding 42 street fountains.",
    affordances: [work(["06:00", "18:00"], "governance"), offer("care", ["care", "errands"], ["05:30", "20:00"], "governance")] },
  { id: "vi-8-21-fullonica-hypsaeus", name: "Fullonica of L. Veranius Hypsaeus", district: "regio-vi", use: "workshop", address: "VI.8.21", plodUrn: "urn:p-lod:id:r6-i8-p21",
    mapAt: [40.750950, 14.483745],
    description: "Major cloth fullery on Via di Mercurio (VI.8.21) just north of the Forum Baths, attested by painted fulling panels (CIL IV 193).",
    affordances: [work(["06:00", "17:00"], "economic"), offer("store_goods", ["store_goods", "shopping", "errands"], ["06:30", "17:00"], "economic")] },

  // Regio I: Fullonica & Thermopolium
  { id: "fullonica-stephanus", name: "Fullonica of Stephanus", district: "regio-i", use: "workshop", address: "I.6.7", plodUrn: "urn:p-lod:id:r1-i6-p7",
    description: "Busy Via dell'Abbondanza cloth fullery (I.6.7) with stepped treading basins, cloth press and upper drying terrace.",
    affordances: [work(["06:00", "17:00"], "economic"), offer("store_goods", ["store_goods", "shopping", "errands"], ["06:30", "17:00"], "economic")] },
  { id: "thermopolium-placidus", name: "Thermopolium of Vetutius Placidus", district: "regio-i", use: "cafe", address: "I.8.8-9", plodUrn: "urn:p-lod:id:r1-i8-p9",
    description: "Lively Via dell'Abbondanza hot-food counter (I.8.8-9) with terracotta dolia of spiced stews, lentils and warm wine.",
    affordances: [offer("eating", ["eating", "hunger", "social", "shopping"], ["06:00", "23:15"], "economic"), work(["06:00", "23:15"], "economic")] },

  // Regio II: Amphitheatre, Palaestra, Vineyard
  { id: "amphitheatre", name: "Amphitheatre of Pompeii", district: "regio-ii", use: "stadium", address: "II.6",
    description: "Twenty-thousand-seat stone amphitheatre (II.6) hosting gladiator munera and beast hunts under linen velaria.",
    affordances: [offer("leisure", ["leisure", "social"], ["12:00", "19:30"], "ideological"), work(["09:00", "19:30"], "ideological")] },
  { id: "palaestra-grande", name: "Palaestra Grande", district: "regio-ii", use: "baths", address: "II.7",
    description: "Shaded plane-tree exercise yard and central swimming pool (II.7) beside the Amphitheatre for youth athletics.",
    affordances: [offer("leisure", ["leisure", "social", "energy"], ["07:00", "19:00"], "ideological"), work(["07:00", "19:00"], "ideological")] },
  { id: "foro-boario-vineyard", name: "Foro Boario Vineyard", district: "regio-ii", use: "park", address: "II.5", outdoor: true,
    description: "Urban vineyard and wine-pressing garden (II.5) across from the Amphitheatre tended by Regio II vintners.",
    affordances: [offer("rest", ["energy", "leisure"], ["06:00", "20:00"]), work(["06:00", "16:30"], "economic")] },

  // Regio IX: Cauponae
  { id: "ix-2-25-caupona-thyrsus", name: "Caupona of Thyrsus", district: "regio-ix", use: "cafe", address: "IX.2.25", plodUrn: "urn:p-lod:id:r9-i2-p25",
    mapAt: [40.750913, 14.487504],
    description: "Via Stabiana corner tavern (IX.2.25) on the northeast Forum district border pouring warm wine into the night.",
    affordances: [offer("eating", ["eating", "hunger", "social"], ["07:30", "23:30"], "economic"), work(["07:30", "23:30"], "economic")] },
  { id: "caupona-asellina", name: "Caupona of Asellina", district: "regio-ix", use: "cafe", address: "IX.11.2", plodUrn: "urn:p-lod:id:r9-i11-p2",
    description: "Via dell'Abbondanza tavern (IX.11.2) famous for hot spiced wine and red-painted election programmata on its plaster facade.",
    affordances: [offer("eating", ["eating", "hunger", "social"], ["08:00", "23:30"], "economic"), work(["07:30", "23:30"], "economic")] },
];

const byId = new Map(pompeiiPlaces.map((p) => [p.id, p]));
export const pompeiiPlace = (id: string): PompeiiPlace => {
  const found = byId.get(id);
  if (!found) throw Error("Unknown Pompeii place: " + id);
  return found;
};
