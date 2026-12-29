// Four households of Regiones VI and VII (Quirinal, Viminal and Via Lata, AD 320) in the form of rome-residents.ts: the
// senators, priests, bath people, soldiers and traders who keep the places of the hill open.
import type { RomanHousehold } from "./rome-resident-types.ts";

export const romeQuirinalHouseholds: readonly RomanHousehold[] = [
  { id: "domus-altae-semitae", name: "Domus Altae Semitae", district: "quirinal", address: "Alta Semita 12", kind: "domus", members: [
    { name: "Quintus Fulvius Maximus", stratum: "S", role: "Head of the House of the Fulvii", place: "qu-domus-fulvii", mode: "Horse", trait: "Patient", civicRole: "senator", baths: true },
    { name: "Nummia Albina", stratum: "S", role: "Hostess of the House of the Nummii", place: "qu-domus-nummiorum", mode: "Walk", trait: "Sociable", civicRole: "civis", baths: true },
    { name: "Lucius Betitius Perpetuus", stratum: "S", role: "Former Governor of Sicily", place: "qu-domus-betitii", mode: "Horse", trait: "Methodical", civicRole: "senator", baths: true },
    { name: "Sulpicia Vestina", stratum: "P", role: "Priestess of Salus", place: "qu-salus", mode: "Walk", trait: "Patient", civicRole: "civis" },
    { name: "Titus Aurelius Quirinalis", stratum: "P", role: "Flamen of Quirinus", place: "qu-quirinus", mode: "Walk", trait: "Observant", civicRole: "civis", baths: true },
    { name: "Marcus Ulpius Bibliothecarius", stratum: "C", role: "Librarian of the Baths of Diocletian", place: "qu-bibliotheca-diocletiani", mode: "Walk", trait: "Curious", civicRole: "civis", shift: ["08:00", "17:00"] },
    { name: "Flavia Domitia Custos", stratum: "P", role: "Keeper of the Flavian Tomb", place: "qu-gens-flavia", mode: "Walk", trait: "Methodical", civicRole: "civis", baths: true },
    { name: "Glycon Topiarius", stratum: "F", role: "Gardener of the Gardens of Sallust", place: "qu-horti-sallustiani", mode: "Walk", trait: "Inventive", civicRole: "civis" },
  ] },
  { id: "insula-vici-longi", name: "Insula Vici Longi", district: "quirinal", address: "Vicus Longus 31", kind: "insula", members: [
    { name: "Gaius Novatius Balneator", stratum: "M", role: "Keeper of the Baths of Novatus", place: "qu-thermae-novati", mode: "Walk", trait: "Sociable", civicRole: "civis", shift: ["09:30", "19:30"] },
    { name: "Severa Capsaria", stratum: "M", role: "Clothes Keeper of the Baths of Diocletian", place: "qu-thermae-diocletiani", mode: "Walk", trait: "Observant", civicRole: "civis", shift: ["10:00", "19:30"] },
    { name: "Diodorus Fornacator", stratum: "F", role: "Furnace Man of the Baths of Diocletian", place: "qu-thermae-diocletiani", mode: "Walk", trait: "Practical", civicRole: "civis", shift: ["10:00", "19:00"] },
    { name: "Valerius Vegetus Olearius", stratum: "M", role: "Oil Merchant of the House of Vegetus", place: "qu-domus-vegeti", mode: "Walk", trait: "Sociable", civicRole: "civis", patronHome: "domus-altae-semitae" },
    { name: "Aelia Floralis", stratum: "P", role: "Garland Maker at the Temple of Flora", place: "qu-flora", mode: "Walk", trait: "Inventive", civicRole: "civis", fountain: "qu-area-thermarum" },
    { name: "Naeratius Unctor", stratum: "M", role: "Masseur at the Balneum of Naeratius", place: "qu-balneum-naeratii", mode: "Walk", trait: "Patient", civicRole: "civis", shift: ["10:00", "19:00"] },
    { name: "Marcius Aquilegus", stratum: "M", role: "Water Man of the Settling Tanks", place: "qu-piscinae-tepulae", mode: "Walk", trait: "Practical", civicRole: "civis", shift: ["06:00", "16:30"] },
    { name: "Anicetus Mithrae", stratum: "P", role: "Father of the Mithraeum", place: "qu-mithraeum-barberini", mode: "Walk", trait: "Observant", civicRole: "civis", shift: ["15:00", "21:30"] },
    { name: "Iunia Capitolina", stratum: "P", role: "Priestess of the Capitolium Vetus", place: "qu-capitolium-vetus", mode: "Walk", trait: "Methodical", civicRole: "civis" },
    { name: "Hermes Ostiarius", stratum: "F", role: "Doorkeeper of the House of Betitius", place: "qu-domus-betitii", mode: "Walk", trait: "Observant", civicRole: "civis" },
  ] },
  { id: "insula-salariae-veteris", name: "Insula Viae Salariae Veteris", district: "quirinal", address: "Via Salaria Vetus 8", kind: "insula", members: [
    { name: "Apion Serapiacus", stratum: "P", role: "Priest of Serapis", place: "qu-serapis", mode: "Walk", trait: "Methodical", civicRole: "civis", baths: true },
    { name: "Aurelius Heliodorus", stratum: "P", role: "Pontiff of the Sun", place: "qu-sol", mode: "Walk", trait: "Patient", civicRole: "civis", baths: true },
    { name: "Gaius Porcius Suarius", stratum: "M", role: "Pig Dealer of the Forum Suarium", place: "qu-forum-suarium", mode: "Walk", trait: "Practical", civicRole: "civis", patronHome: "domus-altae-semitae" },
    { name: "Marcella Lucina", stratum: "P", role: "Host of the Church in the House of Lucina", place: "qu-domus-lucinae", mode: "Walk", trait: "Sociable", civicRole: "civis", baths: true },
    { name: "Flavius Urbanicianus", stratum: "V", role: "Soldier of the City Cohorts", place: "qu-castra-urbana", mode: "Walk", trait: "Observant", civicRole: "vigil" },
    { name: "Septimius Siphonarius", stratum: "V", role: "Pump Man of Cohort I", place: "qu-castra-vigilum-i", mode: "Walk", trait: "Practical", civicRole: "vigil" },
    { name: "Agathe Geographa", stratum: "C", role: "Guide to the Map of Agrippa", place: "qu-porticus-vipsania", mode: "Walk", trait: "Curious", civicRole: "civis", shift: ["08:00", "17:00"] },
    { name: "Statius Cocus", stratum: "F", role: "Cook of the House of the Nummii", place: "qu-domus-nummiorum", mode: "Walk", trait: "Inventive", civicRole: "civis" },
    { name: "Cornelia Lectrix", stratum: "C", role: "Scroll Copier of the Libraries", place: "qu-bibliotheca-diocletiani", mode: "Walk", trait: "Curious", civicRole: "civis", shift: ["08:00", "16:00"] },
    { name: "Syriscus (Quirinal Carter)", stratum: "N", role: "Night Pork and Wine Carter", place: "qu-forum-suarium", mode: "Cart", trait: "Practical", civicRole: "civis" },
  ] },
  { id: "insula-portae-viminalis", name: "Insula Portae Viminalis", district: "quirinal", address: "Vicus Portae Viminalis 5", kind: "insula", members: [
    { name: "Marcus Aurelius Veteranus", stratum: "V", role: "Watchman of the Old Praetorian Camp", place: "qu-castra-praetoria", mode: "Walk", trait: "Patient", civicRole: "vigil" },
    { name: "Titus Horatius Horrearius", stratum: "M", role: "Storekeeper of the Camp Stores", place: "qu-horrea-praetoria", mode: "Walk", trait: "Methodical", civicRole: "civis", shift: ["06:30", "16:30"] },
    { name: "Constantia Balneatrix", stratum: "M", role: "Attendant of the Baths of Constantine", place: "qu-thermae-constantinianae", mode: "Walk", trait: "Sociable", civicRole: "civis", shift: ["10:00", "19:30"] },
    { name: "Acilius Structor", stratum: "F", role: "Table Steward of the Pincian Summer House", place: "qu-octagon-pincius", mode: "Walk", trait: "Playful", civicRole: "civis" },
    { name: "Fortunata Sortilega", stratum: "P", role: "Lot Reader of Fortuna Primigenia", place: "qu-fortuna", mode: "Walk", trait: "Curious", civicRole: "civis", fountain: "qu-area-thermarum" },
    { name: "Venustus Aedituus", stratum: "P", role: "Keeper of the Temple of Venus Erycina", place: "qu-venus-erycina", mode: "Walk", trait: "Patient", civicRole: "civis" },
    { name: "Sancia Aeditua", stratum: "P", role: "Keeper of the Oaths of Sancus", place: "qu-sancus", mode: "Walk", trait: "Methodical", civicRole: "civis", baths: true },
    { name: "Iulius Tabularius", stratum: "C", role: "Clerk of the Domus by the Forum of Trajan", place: "qu-domus-valentini", mode: "Walk", trait: "Methodical", civicRole: "civis", shift: ["07:00", "15:00"] },
    { name: "Philon Hortulanus", stratum: "F", role: "Gardener of the House of the Fulvii", place: "qu-domus-fulvii", mode: "Walk", trait: "Patient", civicRole: "civis" },
    { name: "Petronius Signifer", stratum: "V", role: "Standard Bearer of the City Cohorts", place: "qu-castra-urbana", mode: "Walk", trait: "Methodical", civicRole: "vigil" },
  ] },
];

export const romeQuirinalFamilies: readonly [string, string, string][] = [
  ["domus-altae-semitae", "insula-vici-longi", "Quintus Fulvius Maximus lends Gaius Novatius Balneator the money for a new furnace."],
  ["insula-salariae-veteris", "insula-portae-viminalis", "Gaius Porcius Suarius sells pork to the watch of Marcus Aurelius Veteranus in the old camp."],
];
