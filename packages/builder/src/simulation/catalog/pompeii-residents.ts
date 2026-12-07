// Eighteen Pompeian households (55 residents) spanning every social order of AD 79:
// decuriones and magistrates, Augustales freedmen, bankers and garum merchants, fullers, bakers,
// thermopolium keepers, aqueduct inspectors and muleteers, gladiators, priests and enslaved stewards.
export type Stage = "A" | "E" | "S" | "C"; // Adult, Elder, Youth/Apprentice, Child
export type PompeiiResident = readonly [
  given: string,
  stage: Stage,
  role: string,
  place: string,
  mode: "Walk" | "Cart" | "Horse",
  trait: string,
  shift?: readonly [string, string],
];

export interface PompeiiHousehold {
  id: string;
  surname: string;
  district: string;
  address: string;
  members: readonly PompeiiResident[];
}

export const pompeiiInterests: Readonly<Record<string, readonly [hobby: string, goal: string]>> = {
  "Forum orator": ["debating colonial decrees under the Forum colonnade", "win backing for the next aedile vote"],
  "Baths regular": ["lingering in the warm caldarium of the Stabian Baths", "hear the latest Campanian shipping news"],
  "Wine judge": ["sampling Vesuvian Falernian at sunset", "secure twenty amphorae from the autumn harvest"],
  "Cloth inspector": ["testing dyed woollen togas in full sunlight", "deliver clean ceremonial togas before the games"],
  "Dawn baker": ["scoring fresh panis quadratus loaves before sunrise", "keep the lava mills turning without a stoppage"],
  "Water keeper": ["checking lead-pipe pressure at the corner fountains", "keep every public lacus flowing cleanly"],
  "Election painter": ["reading fresh red programmata along Via dell'Abbondanza", "rally shopkeepers behind our candidate"],
  "Arena fan": ["watching Thracians and retiarii spar before the games", "claim shaded seats beneath the Amphitheatre velarium"],
  "Temple devotee": ["lighting incense at the morning altar", "keep the sanctuary offerings orderly"],
  "Cart driver": ["steering iron-rimmed wheels cleanly between stepping stones", "complete two amphora runs before midday"],
  "Household steward": ["balancing wax-tablet accounts in the atrium", "fetch fresh water and figs from the Macellum"],
  "Gladiator": ["drilling with wooden rudis blades in the Quadriporticus", "earn the crowd's palm at the Amphitheatre"],
};

export const pompeiiHouseholds: readonly PompeiiHousehold[] = [
  // Regio VI: Aristocratic domus & Castellum Aquae
  {
    id: "house-of-the-faun", surname: "Satrius", district: "regio-vi", address: "Via della Fortuna, VI.12.2 (House of the Faun)",
    members: [
      ["Marcus", "A", "Decurion", "curia", "Walk", "Forum orator", ["07:45", "14:00"]],
      ["Cornelia", "A", "Domina", "forum-pompeii", "Walk", "Temple devotee", ["09:00", "13:00"]],
      ["Eros", "A", "Freed Steward", "macellum", "Walk", "Household steward", ["06:30", "13:30"]],
      ["Dama", "S", "Water Carrier", "castellum-aquae", "Walk", "Water keeper", ["06:15", "14:30"]],
    ],
  },
  {
    id: "house-of-the-vettii", surname: "Vettius", district: "regio-vi", address: "Vicolo dei Vetti, VI.15.1 (House of the Vettii)",
    members: [
      ["Aulus Conviva", "A", "Augustalis Merchant", "macellum", "Horse", "Wine judge", ["07:15", "14:30"]],
      ["Aulus Restitutus", "A", "Wine Broker", "basilica", "Walk", "Forum orator", ["07:45", "14:15"]],
      ["Thalia", "A", "Freed Housekeeper", "thermopolium-placidus", "Walk", "Household steward", ["07:00", "14:00"]],
    ],
  },
  {
    id: "domus-iucundi", surname: "Caecilius Iucundus", district: "regio-vi", address: "Via del Vesuvio, V.1.26",
    members: [
      ["Lucius", "A", "Banker (Argentarius)", "basilica", "Walk", "Forum orator", ["07:30", "14:30"]],
      ["Felix", "A", "Wax-Tablet Clerk", "macellum", "Walk", "Household steward", ["07:00", "15:00"]],
      ["Secunda", "C", "Daughter", "forum-pompeii", "Walk", "Temple devotee", ["08:30", "13:30"]],
    ],
  },
  {
    id: "domus-aquarii", surname: "Aquarius", district: "regio-vi", address: "Via del Vesuvio near Porta Vesuvio, VI.16",
    members: [
      ["Quintus", "A", "Aqueduct Inspector", "castellum-aquae", "Horse", "Water keeper", ["06:00", "16:00"]],
      ["Stachus", "A", "Lead-Pipe Plumber", "castellum-aquae", "Cart", "Cart driver", ["06:30", "16:30"]],
      ["Philematio", "A", "Fountain Carrier", "forum-baths", "Walk", "Water keeper", ["06:45", "15:30"]],
    ],
  },

  // Regio VII: Forum, Baths, Bakeries, Priests
  {
    id: "domus-cuspii", surname: "Cuspius Pansa", district: "regio-vii", address: "Via delle Terme, VII.6",
    members: [
      ["Gaius", "A", "Aedile Candidate", "curia", "Walk", "Election painter", ["07:30", "14:30"]],
      ["Gavius", "E", "Elder Decurion", "forum-pompeii", "Walk", "Baths regular", ["08:15", "13:00"]],
      ["Livia", "S", "Rhetoric Pupil", "odeon", "Walk", "Forum orator", ["09:00", "14:30"]],
    ],
  },
  {
    id: "domus-scauri", surname: "Umbricius Scaurus", district: "regio-vii", address: "Via Marina ridge, VII.16.15",
    members: [
      ["Aulus", "A", "Garum Merchant", "macellum", "Horse", "Wine judge", ["07:00", "15:00"]],
      ["Agatho", "A", "Amphora Carter", "macellum", "Cart", "Cart driver", ["06:15", "15:30"]],
      ["Fortunata", "A", "Stall Keeper", "building-of-eumachia", "Walk", "Election painter", ["07:30", "15:30"]],
    ],
  },
  {
    id: "domus-modesti", surname: "Modestus", district: "regio-vii", address: "Vicolo del Panettiere, VII.1.36",
    members: [
      ["Sextus", "A", "Master Baker", "bakery-modestus", "Walk", "Dawn baker", ["05:00", "14:30"]],
      ["Syrus", "A", "Grain Miller", "bakery-modestus", "Cart", "Cart driver", ["05:15", "14:45"]],
      ["Nysa", "A", "Bread Seller", "macellum", "Walk", "Dawn baker", ["06:15", "14:00"]],
    ],
  },
  {
    id: "domus-priscus", surname: "Popidius Priscus", district: "regio-vii", address: "Via degli Augustali, VII.2.22",
    members: [
      ["Numerius", "A", "Bakery Foreman", "bakery-modestus", "Walk", "Dawn baker", ["05:15", "14:30"]],
      ["Hilarus", "A", "Oven Stoker", "stabian-baths", "Walk", "Baths regular", ["08:30", "17:30"]],
      ["Prima", "A", "Bath Attendant", "forum-baths", "Walk", "Baths regular", ["09:30", "18:00"]],
    ],
  },
  {
    id: "domus-sacerdotes", surname: "Lucretius", district: "regio-vii", address: "Via del Foro, VII.4",
    members: [
      ["Decimus", "E", "Priest of Jupiter", "temple-of-jupiter", "Walk", "Temple devotee", ["06:15", "15:00"]],
      ["Titus", "A", "Priest of Apollo", "temple-of-apollo", "Walk", "Temple devotee", ["06:30", "15:30"]],
      ["Clodia", "A", "Guild Priestess", "building-of-eumachia", "Walk", "Cloth inspector", ["07:30", "15:00"]],
    ],
  },

  // Regio VIII: Magistrates, Theatre, Gladiators, Isis
  {
    id: "domus-holconii", surname: "Holconius Rufus", district: "regio-viii", address: "Via Stabiana near Via dell'Abbondanza, VIII.4.4",
    members: [
      ["Marcus", "A", "Duovir Magistrate", "basilica", "Walk", "Forum orator", ["07:30", "14:00"]],
      ["Celer", "A", "Court Scribe", "curia", "Walk", "Household steward", ["07:30", "15:00"]],
      ["Sabina", "A", "Theatre Patron", "large-theatre", "Walk", "Arena fan", ["12:30", "18:00"]],
    ],
  },
  {
    id: "domus-isidis", surname: "Popidius Celsinus", district: "regio-viii", address: "Via del Tempio d'Iside, VIII.7",
    members: [
      ["Ampliatus", "A", "Priest of Isis", "temple-of-isis", "Walk", "Temple devotee", ["05:45", "16:30"]],
      ["Celsinus", "S", "Temple Acolyte", "temple-of-isis", "Walk", "Temple devotee", ["06:00", "16:00"]],
      ["Iunia", "A", "Choir Singer", "odeon", "Walk", "Temple devotee", ["11:00", "17:30"]],
    ],
  },
  {
    id: "domus-gladiatorum", surname: "Celadus", district: "regio-viii", address: "Quadriporticus Barracks, VIII.7.16",
    members: [
      ["Celadus", "A", "Thracian Gladiator", "quadriporticus", "Walk", "Gladiator", ["07:00", "16:30"]],
      ["Crescens", "A", "Retiarius Gladiator", "palaestra-grande", "Walk", "Gladiator", ["07:30", "17:00"]],
      ["Fructus", "E", "Lanista Trainer", "quadriporticus", "Horse", "Arena fan", ["06:45", "17:00"]],
    ],
  },

  // Regio I: Fullers, Thermopolium, Menander, Muleteers
  {
    id: "house-of-the-menander", surname: "Poppaeus", district: "regio-i", address: "Via dell'Abbondanza south, I.10.4 (House of the Menander)",
    members: [
      ["Quintus", "A", "Decurion & Patron", "curia", "Horse", "Forum orator", ["07:45", "14:15"]],
      ["Eros Procurator", "A", "Freed Procurator", "basilica", "Walk", "Household steward", ["07:30", "15:00"]],
      ["Meroe", "A", "Loom Weaver", "building-of-eumachia", "Walk", "Cloth inspector", ["07:15", "15:30"]],
    ],
  },
  {
    id: "domus-stephani", surname: "Stephanus", district: "regio-i", address: "Via dell'Abbondanza, I.6.7",
    members: [
      ["Lucius", "A", "Master Fuller", "fullonica-stephanus", "Walk", "Cloth inspector", ["06:15", "16:00"]],
      ["Spegio", "A", "Wool Treader", "fullonica-stephanus", "Walk", "Cloth inspector", ["06:30", "16:30"]],
      ["Mustia", "A", "Cloth Presser", "building-of-eumachia", "Walk", "Election painter", ["07:15", "15:45"]],
    ],
  },
  {
    id: "domus-placidi", surname: "Vetutius Placidus", district: "regio-i", address: "Via dell'Abbondanza, I.8.8",
    members: [
      ["Lucius", "A", "Thermopolium Keeper", "thermopolium-placidus", "Walk", "Wine judge", ["06:30", "19:30"]],
      ["Ascula", "A", "Cook & Hostess", "thermopolium-placidus", "Walk", "Election painter", ["06:45", "19:00"]],
      ["Pothus", "S", "Wine Porter", "thermopolium-placidus", "Cart", "Cart driver", ["06:30", "16:00"]],
    ],
  },
  {
    id: "domus-mulionum", surname: "Hermes", district: "regio-i", address: "Via Stabiana by Porta Stabia, I.1.8",
    members: [
      ["Gaius", "A", "Master Muleteer", "macellum", "Cart", "Cart driver", ["06:00", "16:00"]],
      ["Chius", "A", "Freight Carter", "bakery-modestus", "Cart", "Cart driver", ["06:15", "15:30"]],
      ["Doris", "A", "Bath Stoker", "stabian-baths", "Walk", "Water keeper", ["08:00", "17:30"]],
    ],
  },

  // Regio II: Amphitheatre & Vineyards
  {
    id: "domus-felicis", surname: "Iulius Felix", district: "regio-ii", address: "Via dell'Abbondanza east, II.4.3",
    members: [
      ["Publius", "A", "Vineyard Keeper", "foro-boario-vineyard", "Cart", "Wine judge", ["06:00", "15:30"]],
      ["Iulia", "A", "Bath Proprietor", "palaestra-grande", "Walk", "Baths regular", ["08:00", "17:00"]],
      ["Crescens Minor", "A", "Arena Usher", "amphitheatre", "Walk", "Arena fan", ["10:00", "18:30"]],
    ],
  },

  // Regio IX: Asellina's Caupona & Central Crossroads
  {
    id: "domus-asellinae", surname: "Asellina", district: "regio-ix", address: "Via dell'Abbondanza, IX.11.2",
    members: [
      ["Asellina", "A", "Innkeeper (Caupona)", "caupona-asellina", "Walk", "Election painter", ["08:00", "20:30"]],
      ["Zmyrina", "A", "Tavern Server", "caupona-asellina", "Walk", "Wine judge", ["08:30", "21:00"]],
      ["Aegle", "A", "Cellar Steward", "caupona-asellina", "Walk", "Household steward", ["08:00", "19:30"]],
    ],
  },
];

export const pompeiiExtendedFamilies: readonly (readonly [string, string, string])[] = [
  ["house-of-the-faun", "domus-cuspii", "Allied decurion families canvassing together in Regiones VI and VII."],
  ["house-of-the-vettii", "domus-scauri", "Commercial partners trading Vesuvian wine and garum across the Bay of Naples."],
  ["domus-stephani", "domus-placidi", "Via dell'Abbondanza neighbours who share guild dues and election programmata."],
  ["domus-modesti", "domus-priscus", "Fellow pistores supplying daily bread to the Macellum and Stabian Baths."],
  ["domus-holconii", "domus-isidis", "Patrons of the Theatre Quarter and sanctuaries along Via del Tempio d'Iside."],
];
