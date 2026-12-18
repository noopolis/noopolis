// Thirty-two Pompeian households (98 residents) bound to excavated P-LOD addresses across
// Regiones I, II, V/VI, VII, VIII and IX: nineteen inside the Forum pilot district and thirteen
// across the wider city. Attested vs modeled names are documented in docs/cities/pompeii/society.md.
import { pompeiiForumHouseholds } from "./pompeii-residents-forum.ts";

export type Stage = "A" | "E" | "S" | "C"; // Adult, Elder, Youth/Apprentice, Child
export type ShiftKind = "day" | "evening" | "night-watch" | "night-carter";

export type PompeiiResident = readonly [
  given: string,
  stage: Stage,
  role: string,
  place: string,
  mode: "Walk" | "Cart" | "Horse",
  trait: string,
  shift?: readonly [string, string],
  shiftKind?: ShiftKind,
];

export interface PompeiiHousehold {
  id: string;
  title?: string;
  surname: string;
  district: string;
  address: string;
  plodUrn: string;
  mapAt: readonly [number, number];
  salutatio?: true;
  members: readonly PompeiiResident[];
}

export const pompeiiInterests: Readonly<Record<string, readonly [hobby: string, goal: string]>> = {
  "Forum orator": ["debating colonial decrees under the Forum colonnade", "win backing for the next aedile vote"],
  "Baths regular": ["lingering in the warm caldarium of the Stabian Baths", "hear the latest Campanian shipping news"],
  "Wine judge": ["sampling Vesuvian Falernian by lamplight", "secure twenty amphorae from the autumn harvest"],
  "Cloth inspector": ["testing dyed woollen togas in full sunlight", "deliver clean ceremonial togas before the games"],
  "Dawn baker": ["scoring fresh panis quadratus loaves before sunrise", "keep the lava mills turning without a stoppage"],
  "Water keeper": ["checking lead-pipe pressure at the corner fountains", "keep every public lacus flowing cleanly"],
  "Election painter": ["reading fresh red programmata along Via dell'Abbondanza", "rally shopkeepers behind our candidate"],
  "Arena fan": ["watching Thracians and retiarii spar before the games", "claim shaded seats beneath the Amphitheatre velarium"],
  "Temple devotee": ["lighting incense at the morning altar", "keep the sanctuary offerings orderly"],
  "Cart driver": ["steering iron-rimmed wheels cleanly between stepping stones", "complete two amphora runs before midday"],
  "Household steward": ["balancing wax-tablet accounts in the atrium", "fetch fresh water and figs from the Macellum"],
  "Gladiator": ["drilling with wooden rudis blades in the Quadriporticus", "earn the crowd's palm at the Amphitheatre"],
  "Night watchman": ["checking terracotta oil lamps and locked shutters along the Forum", "keep the bakeries and inns safe from night fire"],
};

const outerHouseholds: readonly PompeiiHousehold[] = [
  // Regio VI & V edge: Aristocratic domus & Castellum Aquae
  {
    id: "house-of-the-faun", title: "House of the Faun", surname: "Satrius", district: "regio-vi",
    address: "Via della Fortuna, VI.12.2", plodUrn: "urn:p-lod:id:r6-i12-p2", mapAt: [40.751345, 14.484519], salutatio: true,
    members: [
      ["Marcus", "A", "Decurion", "curia", "Walk", "Forum orator", ["07:45", "14:00"]],
      ["Cornelia", "A", "Domina", "forum-pompeii", "Walk", "Temple devotee", ["09:00", "13:00"]],
      ["Eros", "A", "Freed Steward", "macellum", "Walk", "Household steward", ["06:30", "13:30"]],
      ["Dama", "S", "Water Carrier", "castellum-aquae", "Walk", "Water keeper", ["06:15", "14:30"]],
    ],
  },
  {
    id: "house-of-the-vettii", title: "House of the Vettii", surname: "Vettius", district: "regio-vi",
    address: "Vicolo dei Vetti, VI.15.1", plodUrn: "urn:p-lod:id:r6-i15-p1", mapAt: [40.752035, 14.484586], salutatio: true,
    members: [
      ["Aulus Conviva", "A", "Augustalis Merchant", "macellum", "Horse", "Wine judge", ["07:15", "14:30"]],
      ["Aulus Restitutus", "A", "Wine Broker", "basilica", "Walk", "Forum orator", ["07:45", "14:15"]],
      ["Thalia", "A", "Freed Housekeeper", "thermopolium-placidus", "Walk", "Household steward", ["07:00", "14:00"]],
    ],
  },
  {
    id: "v-1-27-domus-iucundi", title: "Domus of L. Caecilius Iucundus", surname: "Caecilius Iucundus", district: "regio-vi",
    address: "Via del Vesuvio, V.1.26-27", plodUrn: "urn:p-lod:id:r5-i1-p27", mapAt: [40.752047, 14.486043], salutatio: true,
    members: [
      ["Lucius", "A", "Banker (Argentarius)", "basilica", "Walk", "Forum orator", ["07:30", "14:30"]],
      ["Felix", "A", "Wax-Tablet Clerk", "vii-7-31-mensa-ponderaria", "Walk", "Household steward", ["07:00", "15:00"]],
      ["Iucunda", "C", "Daughter", "forum-pompeii", "Walk", "Temple devotee", ["08:30", "13:30"]],
    ],
  },
  {
    id: "vi-16-28-domus-aquarii", title: "Aquarius Household (VI.16.28)", surname: "Aquarius", district: "regio-vi",
    address: "Via del Vesuvio near Porta Vesuvio, VI.16.28", plodUrn: "urn:p-lod:id:r6-i16-p28", mapAt: [40.752749, 14.484587],
    members: [
      ["Quintus", "A", "Aqueduct Inspector", "castellum-aquae", "Horse", "Water keeper", ["06:00", "16:00"]],
      ["Stachus", "A", "Lead-Pipe Plumber", "castellum-aquae", "Cart", "Cart driver", ["06:30", "16:30"]],
      ["Philematio", "A", "Fountain Carrier", "forum-baths", "Walk", "Water keeper", ["06:45", "15:30"]],
    ],
  },

  // Regio VIII outer: Theatre Quarter, Gladiators, Isis
  {
    id: "viii-7-26-domus-isidis", title: "Domus of Popidius Celsinus (VIII.7.26)", surname: "Popidius Celsinus", district: "regio-viii",
    address: "Via del Tempio d'Iside, VIII.7.26", plodUrn: "urn:p-lod:id:r8-i7-p26", mapAt: [40.749133, 14.488607],
    members: [
      ["Ampliatus", "A", "Priest of Isis", "temple-of-isis", "Walk", "Temple devotee", ["05:45", "16:30"]],
      ["Celsinus", "S", "Temple Acolyte", "temple-of-isis", "Walk", "Temple devotee", ["06:00", "16:00"]],
      ["Iunia", "A", "Choir Singer", "odeon", "Walk", "Temple devotee", ["11:00", "17:30"]],
    ],
  },
  {
    id: "viii-7-12-domus-gladiatorum", title: "Gladiators' Quarter (VIII.7.12)", surname: "Celadus", district: "regio-viii",
    address: "Near Quadriporticus Barracks, VIII.7.12", plodUrn: "urn:p-lod:id:r8-i7-p12", mapAt: [40.748593, 14.489338],
    members: [
      ["Celadus", "A", "Thracian Gladiator", "quadriporticus", "Walk", "Gladiator", ["07:00", "16:30"]],
      ["Crescens", "A", "Retiarius Gladiator", "palaestra-grande", "Walk", "Gladiator", ["07:30", "17:00"]],
      ["Fructus", "E", "Lanista Trainer", "quadriporticus", "Horse", "Arena fan", ["06:45", "17:00"]],
    ],
  },

  // Regio I: Menander, Cuspius Pansa, Fullers, Thermopolium, Muleteers
  {
    id: "house-of-the-menander", title: "House of the Menander", surname: "Poppaeus", district: "regio-i",
    address: "Via dell'Abbondanza south, I.10.4", plodUrn: "urn:p-lod:id:r1-i10-p4", mapAt: [40.749659, 14.490040], salutatio: true,
    members: [
      ["Quintus", "A", "Decurion & Patron", "curia", "Horse", "Forum orator", ["07:45", "14:15"]],
      ["Eros Procurator", "A", "Freed Procurator", "basilica", "Walk", "Household steward", ["07:30", "15:00"]],
      ["Meroe", "A", "Loom Weaver", "building-of-eumachia", "Walk", "Cloth inspector", ["07:15", "15:30"]],
    ],
  },
  {
    id: "i-7-1-domus-cuspii", title: "Domus of C. Cuspius Pansa", surname: "Cuspius Pansa", district: "regio-i",
    address: "Via dell'Abbondanza, I.7.1", plodUrn: "urn:p-lod:id:r1-i7-p1", mapAt: [40.750329, 14.489768], salutatio: true,
    members: [
      ["Gaius", "A", "Aedile Candidate", "viii-3-32-comitium", "Walk", "Election painter", ["07:30", "14:30"]],
      ["Gavius", "E", "Elder Decurion", "forum-pompeii", "Walk", "Baths regular", ["08:15", "13:00"]],
      ["Livia", "S", "Rhetoric Pupil", "odeon", "Walk", "Forum orator", ["09:00", "14:30"]],
    ],
  },
  {
    id: "i-6-9-domus-stephani", title: "Stephanus Household (I.6.9)", surname: "Stephanus", district: "regio-i",
    address: "Via dell'Abbondanza, I.6.9", plodUrn: "urn:p-lod:id:r1-i6-p9", mapAt: [40.750102, 14.489112],
    members: [
      ["Lucius", "A", "Master Fuller", "fullonica-stephanus", "Walk", "Cloth inspector", ["06:15", "16:00"]],
      ["Spegio", "A", "Wool Treader", "fullonica-stephanus", "Walk", "Cloth inspector", ["06:30", "16:30"]],
      ["Mustia", "A", "Cloth Presser", "building-of-eumachia", "Walk", "Election painter", ["07:15", "15:45"]],
    ],
  },
  {
    id: "i-8-5-domus-placidi", title: "Vetutius Placidus Household (I.8.5)", surname: "Vetutius Placidus", district: "regio-i",
    address: "Via dell'Abbondanza, I.8.5", plodUrn: "urn:p-lod:id:r1-i8-p5", mapAt: [40.750626, 14.490198],
    members: [
      ["Lucius", "A", "Thermopolium Keeper", "thermopolium-placidus", "Walk", "Wine judge", ["06:30", "19:30"]],
      ["Ascula", "A", "Cook & Hostess", "thermopolium-placidus", "Walk", "Election painter", ["13:30", "22:35"], "evening"],
      ["Pothus", "S", "Wine Porter", "thermopolium-placidus", "Cart", "Cart driver", ["06:30", "16:00"]],
    ],
  },
  {
    id: "i-1-8-domus-mulionum", title: "Statio Mulionum of Hermes (I.1.8)", surname: "Hermes", district: "regio-i",
    address: "Via Stabiana by Porta Stabia, I.1.8", plodUrn: "urn:p-lod:id:r1-i1-p8", mapAt: [40.748641, 14.489793],
    members: [
      ["Gaius", "A", "Master Muleteer", "macellum", "Cart", "Cart driver", ["06:00", "16:00"]],
      ["Chius", "A", "Night Freight Carter", "macellum", "Cart", "Cart driver", ["21:45", "23:10"], "night-carter"],
      ["Doris", "A", "Bath Stoker", "stabian-baths", "Walk", "Water keeper", ["08:00", "17:30"]],
    ],
  },

  // Regio II: Amphitheatre & Vineyards
  {
    id: "ii-4-3-domus-felicis", title: "Praedia of Iulia Felix (II.4.3)", surname: "Iulius Felix", district: "regio-ii",
    address: "Via dell'Abbondanza east, II.4.3", plodUrn: "urn:p-lod:id:r2-i4-p3", mapAt: [40.751842, 14.493604],
    members: [
      ["Publius", "A", "Vineyard Keeper", "foro-boario-vineyard", "Cart", "Wine judge", ["06:00", "15:30"]],
      ["Iulia", "A", "Bath Proprietor", "palaestra-grande", "Walk", "Baths regular", ["08:00", "17:00"]],
      ["Crescens Minor", "A", "Arena Usher", "amphitheatre", "Walk", "Arena fan", ["10:00", "18:30"]],
    ],
  },

  // Regio IX: Asellina's Caupona
  {
    id: "ix-7-16-domus-asellinae", title: "Asellina Household (IX.7.16)", surname: "Asellina", district: "regio-ix",
    address: "Via dell'Abbondanza north, IX.7.16", plodUrn: "urn:p-lod:id:r9-i7-p16", mapAt: [40.750636, 14.488434],
    members: [
      ["Asellina", "A", "Innkeeper (Caupona)", "caupona-asellina", "Walk", "Election painter", ["13:30", "22:40"], "evening"],
      ["Zmyrina", "A", "Tavern Server", "caupona-asellina", "Walk", "Wine judge", ["14:00", "22:50"], "evening"],
      ["Aegle", "A", "Cellar Steward", "caupona-asellina", "Walk", "Household steward", ["08:00", "19:30"]],
    ],
  },
];

export const pompeiiHouseholds: readonly PompeiiHousehold[] = [
  ...pompeiiForumHouseholds,
  ...outerHouseholds,
];

export const pompeiiExtendedFamilies: readonly (readonly [string, string, string])[] = [
  ["house-of-the-faun", "vii-1-25-domus-sirici", "Allied decurion families canvassing together in Regiones VI and VII."],
  ["house-of-the-vettii", "vii-16-13-domus-scauri", "Commercial partners trading Vesuvian wine and garum across the Bay of Naples."],
  ["i-6-9-domus-stephani", "i-8-5-domus-placidi", "Via dell'Abbondanza neighbours who share guild dues and election programmata."],
  ["vii-1-27-domus-modesti", "vii-2-18-domus-vibii", "Fellow pistores supplying daily bread to the Macellum, baths and inns."],
  ["viii-4-4-domus-holconii", "viii-7-26-domus-isidis", "Patrons of the Theatre Quarter and sanctuaries along Via del Tempio d'Iside."],
  ["vii-2-16-domus-gavii", "i-7-1-domus-cuspii", "Political allies rallying voters around the Comitium and Mensa Ponderaria."],
  ["vi-8-5-tragic-poet", "vii-2-48-domus-caprasii", "Fullers and wool dealers trading at the Building of Eumachia."],
];
