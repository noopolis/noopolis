// Nineteen Forum-district households (58 residents) bound to real excavated P-LOD addresses
// inside lon 14.4822..14.4884, lat 40.7479..40.7512. Attested vs modeled names are documented
// in docs/cities/pompeii/society.md.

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

export const pompeiiForumHouseholds: readonly PompeiiHousehold[] = [
  {
    id: "vii-1-25-domus-sirici", title: "Domus of P. Vedius Siricus", surname: "Vedius Siricus", district: "regio-vii",
    address: "Vicolo del Lupanare, VII.1.25", plodUrn: "urn:p-lod:id:r7-i1-p25", mapAt: [40.750312, 14.487200], salutatio: true,
    members: [
      ["Publius", "A", "Duovir Magistrate", "curia", "Walk", "Forum orator", ["07:30", "14:00"]],
      ["Nummianus", "A", "Comitium Overseer", "viii-3-32-comitium", "Walk", "Election painter", ["07:45", "14:15"]],
      ["Salvia", "A", "Freed Steward", "macellum", "Walk", "Household steward", ["06:30", "14:00"]],
    ],
  },
  {
    id: "vii-1-27-domus-modesti", title: "Modestus Household (VII.1.27)", surname: "Modestus", district: "regio-vii",
    address: "Vicolo del Panettiere, VII.1.27", plodUrn: "urn:p-lod:id:r7-i1-p27", mapAt: [40.750513, 14.487150],
    members: [
      ["Sextus", "A", "Master Baker", "bakery-modestus", "Walk", "Dawn baker", ["04:45", "14:30"]],
      ["Syrus", "A", "Grain Miller", "bakery-modestus", "Cart", "Cart driver", ["05:15", "14:45"]],
      ["Nysa", "A", "Bread Seller", "macellum", "Walk", "Dawn baker", ["06:15", "14:00"]],
    ],
  },
  {
    id: "vii-1-40-domus-blandi", title: "Domus of M. Caesius Blandus", surname: "Caesius Blandus", district: "regio-vii",
    address: "Vicolo del Lupanare, VII.1.40", plodUrn: "urn:p-lod:id:r7-i1-p40", mapAt: [40.750437, 14.486825], salutatio: true,
    members: [
      ["Marcus", "E", "Veteran Decurion", "forum-pompeii", "Walk", "Baths regular", ["08:00", "13:30"]],
      ["Caesia", "A", "Matrona", "vii-9-3-public-lares", "Walk", "Temple devotee", ["08:30", "13:30"]],
      ["Faustus", "A", "Inn Clerk", "vii-1-45-hospitium-sittius", "Walk", "Wine judge", ["14:00", "22:30"], "evening"],
    ],
  },
  {
    id: "vii-2-14-domus-optationis", title: "Domus of Optatio", surname: "Optatio", district: "regio-vii",
    address: "Vicolo Storto, VII.2.14", plodUrn: "urn:p-lod:id:r7-i2-p14", mapAt: [40.751095, 14.486437],
    members: [
      ["Optatio", "A", "Master Baker", "vii-2-3-bakery-proculus", "Walk", "Dawn baker", ["04:45", "14:15"]],
      ["Hilarus", "A", "Oven Stoker", "stabian-baths", "Walk", "Baths regular", ["08:30", "17:30"]],
      ["Optata", "A", "Thermopolium Cook", "vii-2-33-thermopolium", "Walk", "Wine judge", ["13:30", "22:35"], "evening"],
    ],
  },
  {
    id: "vii-2-16-domus-gavii", title: "Domus of M. Gavius Rufus", surname: "Gavius Rufus", district: "regio-vii",
    address: "Via degli Augustali, VII.2.16", plodUrn: "urn:p-lod:id:r7-i2-p16", mapAt: [40.750909, 14.486323], salutatio: true,
    members: [
      ["Marcus", "A", "Aedile Candidate", "viii-3-32-comitium", "Walk", "Election painter", ["07:30", "14:30"]],
      ["Gavius", "A", "Weights Inspector", "vii-7-31-mensa-ponderaria", "Walk", "Forum orator", ["07:15", "14:30"]],
      ["Prima", "A", "Bath Attendant", "forum-baths", "Walk", "Baths regular", ["09:30", "18:00"]],
    ],
  },
  {
    id: "vii-2-18-domus-vibii", title: "Domus of C. Vibius", surname: "Vibius", district: "regio-vii",
    address: "Via degli Augustali, VII.2.18", plodUrn: "urn:p-lod:id:r7-i2-p18", mapAt: [40.750782, 14.486177],
    members: [
      ["Gaius", "A", "Bakery Foreman", "vii-2-20-bakery-priscus", "Walk", "Dawn baker", ["05:00", "14:30"]],
      ["Numerius", "A", "Night Grain Carter", "vii-2-20-bakery-priscus", "Cart", "Cart driver", ["21:45", "23:15"], "night-carter"],
      ["Vibia", "A", "Bread Vendor", "vii-2-3-bakery-proculus", "Walk", "Dawn baker", ["06:00", "14:00"]],
    ],
  },
  {
    id: "vii-2-48-domus-caprasii", title: "Domus of D. Caprasius Primus", surname: "Caprasius Primus", district: "regio-vii",
    address: "Vicolo del Panettiere, VII.2.48", plodUrn: "urn:p-lod:id:r7-i2-p48", mapAt: [40.750655, 14.486470],
    members: [
      ["Decimus", "A", "Cloth Merchant", "building-of-eumachia", "Walk", "Cloth inspector", ["07:00", "15:30"]],
      ["Caprasia", "A", "Oil Press Clerk", "vii-4-24-oil-press", "Walk", "Household steward", ["07:15", "15:00"]],
      ["Hermes", "A", "Forum Night Watchman", "vii-7-28-forum-watch", "Walk", "Night watchman", ["19:00", "23:30"], "night-watch"],
    ],
  },
  {
    id: "vii-4-56-domus-fontanae", title: "House of the Grand Duke (VII.4.56)", surname: "Lucretius", district: "regio-vii",
    address: "Via degli Augustali, VII.4.56", plodUrn: "urn:p-lod:id:r7-i4-p56", mapAt: [40.750902, 14.485071],
    members: [
      ["Decimus", "E", "Priest of Jupiter", "temple-of-jupiter", "Walk", "Temple devotee", ["06:15", "15:00"]],
      ["Titus", "A", "Priest of Fortuna Augusta", "vii-4-1-fortuna-augusta", "Walk", "Temple devotee", ["06:30", "15:30"]],
      ["Clodia", "A", "Priestess of Genius Augusti", "vii-9-2-temple-of-vespasian", "Walk", "Temple devotee", ["07:00", "15:00"]],
    ],
  },
  {
    id: "vii-6-3-domus-dianae", title: "Casa della Diana (VII.6.3)", surname: "Tullius", district: "regio-vii",
    address: "Via delle Terme, VII.6.3", plodUrn: "urn:p-lod:id:r7-i6-p3", mapAt: [40.750087, 14.483380],
    members: [
      ["Quintus", "A", "Priest of Apollo", "temple-of-apollo", "Walk", "Temple devotee", ["06:30", "15:30"]],
      ["Tullia", "A", "Thermopolium Keeper", "vii-5-17-thermopolium", "Walk", "Wine judge", ["13:30", "22:35"], "evening"],
      ["Felix", "A", "Forum Night Watchman", "vii-7-28-forum-watch", "Walk", "Night watchman", ["19:15", "23:35"], "night-watch"],
    ],
  },
  {
    id: "vii-12-3-domus-capellae", title: "Domus of L. Caecilius Capella", surname: "Caecilius Capella", district: "regio-vii",
    address: "Via degli Augustali, VII.12.3", plodUrn: "urn:p-lod:id:r7-i12-p3", mapAt: [40.750264, 14.485773],
    members: [
      ["Lucius", "A", "Forum Advocate", "basilica", "Walk", "Forum orator", ["07:30", "14:30"]],
      ["Caecilia", "A", "Thermopolium Hostess", "vii-9-33-thermopolium", "Walk", "Wine judge", ["13:30", "22:40"], "evening"],
      ["Eros", "A", "Night Flour Carter", "bakery-modestus", "Cart", "Cart driver", ["21:50", "23:10"], "night-carter"],
    ],
  },
  {
    id: "vii-12-28-domus-balconum", title: "House of the Hanging Balcony (VII.12.28)", surname: "Africanus", district: "regio-vii",
    address: "Vicolo del Balcone Pensile, VII.12.28", plodUrn: "urn:p-lod:id:r7-i12-p28", mapAt: [40.750183, 14.486037],
    members: [
      ["Africanus", "A", "Lupanar Manager", "vii-12-18-lupanar", "Walk", "Household steward", ["13:00", "22:35"], "evening"],
      ["Victor", "A", "Lupanar Steward", "vii-12-18-lupanar", "Walk", "Household steward", ["13:15", "22:45"], "evening"],
      ["Sabinus", "A", "Neighbourhood Baker", "vii-12-13-bakery-sabinus", "Walk", "Dawn baker", ["05:00", "14:30"]],
      ["Paris", "A", "Caupona Keeper", "vii-12-15-caupona-paris", "Walk", "Wine judge", ["14:00", "22:50"], "evening"],
    ],
  },
  {
    id: "vii-13-4-domus-ganymedis", title: "House of Ganymede (VII.13.4)", surname: "Epidius", district: "regio-vii",
    address: "Via dell'Abbondanza, VII.13.4", plodUrn: "urn:p-lod:id:r7-i13-p4", mapAt: [40.749507, 14.486187],
    members: [
      ["Marcus", "A", "Taberna Keeper", "vii-13-24-taberna-sabinus", "Walk", "Wine judge", ["13:30", "22:30"], "evening"],
      ["Secunda", "A", "Salted-Fish Vendor", "vii-9-55-fish-taberna", "Walk", "Household steward", ["06:45", "15:30"]],
      ["Chrestus", "A", "Hospitium Porter", "vii-11-11-hospitium", "Walk", "Wine judge", ["14:00", "22:45"], "evening"],
    ],
  },
  {
    id: "vii-14-9-domus-scheletrorum", title: "House of the Five Skeletons (VII.14.9)", surname: "Stabius", district: "regio-vii",
    address: "Via dell'Abbondanza, VII.14.9", plodUrn: "urn:p-lod:id:r7-i14-p9", mapAt: [40.749673, 14.486911],
    members: [
      ["Chryseros", "A", "Lamp Shopkeeper", "vii-1-49-taberna-chryseros", "Walk", "Election painter", ["07:00", "16:30"]],
      ["Sittius", "A", "Elephant Inn Host", "vii-1-45-hospitium-sittius", "Walk", "Wine judge", ["14:15", "22:40"], "evening"],
      ["Philematio", "A", "Lupanar Attendant", "vii-12-18-lupanar", "Walk", "Household steward", ["13:30", "22:30"], "evening"],
    ],
  },
  {
    id: "vii-15-12-domus-octavii", title: "Domus of A. Octavius Primus", surname: "Octavius Primus", district: "regio-vii",
    address: "Via Marina, VII.15.12", plodUrn: "urn:p-lod:id:r7-i15-p12", mapAt: [40.749457, 14.483657],
    members: [
      ["Aulus", "A", "Grain Factor", "vii-7-29-forum-holitorium", "Walk", "Forum orator", ["06:15", "15:00"]],
      ["Octavia", "A", "Priestess of Venus", "viii-1-3-temple-of-venus", "Walk", "Temple devotee", ["06:45", "15:00"]],
      ["Stachus", "A", "Holitorium Night Carter", "vii-7-29-forum-holitorium", "Cart", "Cart driver", ["21:55", "23:15"], "night-carter"],
    ],
  },
  {
    id: "vii-16-13-domus-scauri", title: "Domus of A. Umbricius Scaurus", surname: "Umbricius Scaurus", district: "regio-vii",
    address: "Via Marina ridge, VII.16.12-15", plodUrn: "urn:p-lod:id:r7-i16-p13", mapAt: [40.748771, 14.483148], salutatio: true,
    members: [
      ["Aulus", "A", "Garum Merchant", "macellum", "Horse", "Wine judge", ["07:00", "15:00"]],
      ["Agatho", "A", "Amphora Carter", "macellum", "Cart", "Cart driver", ["06:15", "15:30"]],
      ["Fortunata", "A", "Fish Stall Keeper", "vii-9-55-fish-taberna", "Walk", "Election painter", ["07:30", "15:30"]],
    ],
  },
  {
    id: "viii-3-4-domus-herculis", title: "House of Hercules (VIII.3.4)", surname: "Cornelius", district: "regio-viii",
    address: "Via dell'Abbondanza south, VIII.3.4", plodUrn: "urn:p-lod:id:r8-i3-p4", mapAt: [40.748932, 14.485770],
    members: [
      ["Publius", "A", "Priest of Public Lares", "vii-9-3-public-lares", "Walk", "Temple devotee", ["06:30", "15:30"]],
      ["Cornelia", "A", "Wine Merchant", "vii-4-20-wine-taberna", "Walk", "Wine judge", ["12:30", "22:25"], "evening"],
      ["Dama", "A", "Lamp-Keeper & Watchman", "vii-7-28-forum-watch", "Walk", "Night watchman", ["19:00", "23:40"], "night-watch"],
    ],
  },
  {
    id: "viii-4-4-domus-holconii", title: "Domus of M. Holconius Rufus", surname: "Holconius Rufus", district: "regio-viii",
    address: "Via Stabiana corner, VIII.4.4", plodUrn: "urn:p-lod:id:r8-i4-p4", mapAt: [40.749366, 14.487605], salutatio: true,
    members: [
      ["Marcus", "A", "Duovir Magistrate", "basilica", "Walk", "Forum orator", ["07:30", "14:00"]],
      ["Celer", "A", "Court Scribe", "curia", "Walk", "Household steward", ["07:30", "15:00"]],
      ["Sabina", "A", "Theatre Patron", "large-theatre", "Walk", "Arena fan", ["12:30", "18:00"]],
    ],
  },
  {
    id: "vi-8-5-tragic-poet", title: "House of the Tragic Poet (VI.8.5)", surname: "Veranius", district: "regio-vi",
    address: "Via delle Terme, VI.8.3-5", plodUrn: "urn:p-lod:id:r6-i8-p5", mapAt: [40.750689, 14.483777],
    members: [
      ["Lucius", "A", "Master Fuller", "vi-8-21-fullonica-hypsaeus", "Walk", "Cloth inspector", ["06:15", "15:45"]],
      ["Verania", "A", "Wool Merchant", "building-of-eumachia", "Walk", "Cloth inspector", ["07:15", "15:30"]],
      ["Phileros", "A", "Bath Stoker", "forum-baths", "Walk", "Baths regular", ["08:30", "17:30"]],
    ],
  },
  {
    id: "ix-3-5-domus-lucretii", title: "Domus of M. Lucretius", surname: "Lucretius Fronto", district: "regio-ix",
    address: "Via Stabiana, IX.3.5", plodUrn: "urn:p-lod:id:r9-i3-p5", mapAt: [40.751145, 14.487110], salutatio: true,
    members: [
      ["Marcus", "A", "Flamen & Decurion", "curia", "Walk", "Forum orator", ["07:30", "14:15"]],
      ["Thyrsus", "A", "Caupona Keeper", "ix-2-25-caupona-thyrsus", "Walk", "Wine judge", ["14:00", "22:45"], "evening"],
      ["Secunda", "C", "Daughter", "forum-pompeii", "Walk", "Temple devotee", ["08:30", "13:30"]],
    ],
  },
];
