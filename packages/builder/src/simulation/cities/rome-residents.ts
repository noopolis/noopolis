// Sixteen AD 320 Roman households and forty-eight named inhabitants across all strata of imperial society:
// senators, magistrates, clients, shopkeepers, artisans, bankers, priests, vigiles, freedmen, slaves,
// and nocturnal annona carters (following Lex Iulia Municipalis and Martial's Roman hourly rhythm).

// S: senator/magistrate, C: client, M: merchant/artisan, P: priest, V: vigiles, F: freedman/slave, N: nocturnal carter.
export type Stratum = "S" | "C" | "M" | "P" | "V" | "F" | "N";

export interface RomanResident {
  id?: string;
  name: string;
  stratum: Stratum;
  role: string;
  place: string;
  mode: "Walk" | "Horse" | "Cart" | "Boat";
  trait: string;
  civicRole: "consul" | "senator" | "praetor" | "aedile" | "vigil" | "civis";
  patronHome?: string;
  fountain?: string;
  baths?: boolean;
  shift?: [string, string];
}

export interface RomanHousehold {
  id: string;
  name: string;
  district: string;
  address: string;
  kind: "domus" | "insula";
  members: RomanResident[];
}

export const romeHouseholds: readonly RomanHousehold[] = [
  // --- Forum Romanum & Capitoline (Regio VIII) ---
  { id: "domus-valerii", name: "Domus of the Valerii", district: "forum-capitoline", address: "Via Lata 12", kind: "domus", members: [
    { id: "toga-08", name: "Quintus Valerius Proculus", stratum: "S", role: "Senator", place: "rome-curia", mode: "Horse", trait: "Methodical", civicRole: "senator", baths: true },
    { name: "Valeria Severina", stratum: "S", role: "Patroness", place: "basilica-aemilia", mode: "Horse", trait: "Observant", civicRole: "civis", baths: true, shift: ["08:30", "12:30"] },
    { id: "tessera-01", name: "Tiro Valerius (Freedman)", stratum: "F", role: "Archivist", place: "rome-workplace", mode: "Walk", trait: "Methodical", civicRole: "civis", fountain: "forum-boarium" },
  ] },
  { id: "domus-ceionii", name: "Domus of the Ceionii", district: "forum-capitoline", address: "Clivus Capitolinus 8", kind: "domus", members: [
    { id: "iudex-09", name: "Gaius Ceionius Rufius", stratum: "S", role: "Praetor", place: "rome-basilica", mode: "Horse", trait: "Patient", civicRole: "praetor", baths: true },
    { id: "flamen-10", name: "Publius Ceionius Albinus", stratum: "P", role: "Flamen of Saturn", place: "rome-temple", mode: "Walk", trait: "Patient", civicRole: "civis", baths: true },
    { name: "Dama (Household Slave)", stratum: "F", role: "Water-bearer & Steward", place: "rome-workplace", mode: "Walk", trait: "Practical", civicRole: "civis", fountain: "subura-lacus" },
  ] },
  { id: "insula-iugaria", name: "Insula Vici Iugarii", district: "forum-capitoline", address: "Vicus Iugarius 24", kind: "insula", members: [
    { id: "curator-07", name: "Marcus Fabius Curator", stratum: "S", role: "Aedile of the Forum", place: "rome-workplace", mode: "Walk", trait: "Observant", civicRole: "aedile", baths: true },
    { name: "Lucius Gellius", stratum: "M", role: "Argentarius (Banker)", place: "basilica-aemilia", mode: "Walk", trait: "Methodical", civicRole: "civis", baths: true },
    { name: "Gellia Prima", stratum: "C", role: "Scribe's Client", place: "basilica-ulpia", mode: "Walk", trait: "Curious", civicRole: "civis", patronHome: "domus-valerii" },
  ] },
  { id: "domus-pontificum", name: "House of the Capitoline Priests", district: "forum-capitoline", address: "Via Lata 28", kind: "domus", members: [
    { name: "Titus Postumius Festus", stratum: "P", role: "Pontifex", place: "temple-jupiter", mode: "Walk", trait: "Patient", civicRole: "civis", baths: true },
    { name: "Postumia Sabina", stratum: "P", role: "Temple Attendant", place: "temple-jupiter", mode: "Walk", trait: "Observant", civicRole: "civis" },
    { name: "Syrus (Temple Slave)", stratum: "F", role: "Sacrificial Attendant", place: "rome-temple", mode: "Walk", trait: "Practical", civicRole: "civis", fountain: "subura-lacus" },
  ] },

  // --- Subura & Velia (Regio IV) ---
  { id: "insula-argileti", name: "Insula Argileti", district: "subura", address: "Argiletum 15", kind: "insula", members: [
    { name: "Decimus Octavius Pistor", stratum: "M", role: "Master Baker", place: "subura-pistrinum", mode: "Walk", trait: "Practical", civicRole: "civis", shift: ["05:00", "14:00"] },
    { name: "Octavia Secunda", stratum: "M", role: "Market Vendor", place: "subura-macellum", mode: "Walk", trait: "Sociable", civicRole: "civis", fountain: "subura-lacus" },
    { name: "Philo (Freedman Clerk)", stratum: "C", role: "Client & Copyist", place: "basilica-maxentius", mode: "Walk", trait: "Curious", civicRole: "civis", patronHome: "domus-valerii", baths: true },
  ] },
  { id: "insula-suburana", name: "Insula Clivi Suburani", district: "subura", address: "Clivus Suburanus 31", kind: "insula", members: [
    { name: "Aulus Caecilius Fullo", stratum: "M", role: "Fuller", place: "subura-fullonica", mode: "Walk", trait: "Practical", civicRole: "civis", baths: true },
    { name: "Caecilia Tertia", stratum: "M", role: "Wool Weaver", place: "subura-fullonica", mode: "Walk", trait: "Patient", civicRole: "civis", fountain: "subura-lacus" },
    { name: "Gnaeus Petronius", stratum: "C", role: "Morning Client", place: "rome-basilica", mode: "Walk", trait: "Sociable", civicRole: "civis", patronHome: "domus-ceionii", baths: true },
  ] },
  { id: "insula-patricia", name: "Insula Vici Patricii", district: "subura", address: "Vicus Patricius 19", kind: "insula", members: [
    { name: "Sextus Rufrius", stratum: "V", role: "Centurion of Vigiles", place: "vigiles-subura", mode: "Walk", trait: "Observant", civicRole: "vigil" },
    { name: "Numerius Vibius", stratum: "V", role: "Siphonarius (Vigiles)", place: "vigiles-subura", mode: "Walk", trait: "Practical", civicRole: "vigil" },
    { name: "Vibia Marcella", stratum: "M", role: "Thermopolium Keeper", place: "subura-macellum", mode: "Walk", trait: "Sociable", civicRole: "civis", fountain: "subura-lacus" },
  ] },
  { id: "insula-sandaliaria", name: "Insula Vici Sandaliarii", district: "subura", address: "Vicus Sandaliarius 9", kind: "insula", members: [
    { name: "Marcus Atilius", stratum: "M", role: "Bookseller & Scribe", place: "basilica-ulpia", mode: "Walk", trait: "Curious", civicRole: "civis", baths: true },
    { name: "Atilia Paula", stratum: "C", role: "Petition Writer", place: "basilica-maxentius", mode: "Walk", trait: "Methodical", civicRole: "civis", patronHome: "domus-ceionii" },
    { name: "Hermes (Freedman)", stratum: "N", role: "Night Flour Carter", place: "subura-pistrinum", mode: "Cart", trait: "Practical", civicRole: "civis" },
  ] },

  // --- Colosseum & Oppian (Regio III) ---
  { id: "domus-aurelii", name: "Domus of the Aurelii", district: "colosseum-oppian", address: "the Oppian foot east of the amphitheatre", kind: "domus", members: [
    { name: "Lucius Aurelius Symmachus", stratum: "S", role: "Consul Suffectus", place: "rome-curia", mode: "Horse", trait: "Methodical", civicRole: "consul", baths: true },
    { name: "Aurelia Flavia", stratum: "S", role: "Matrona", place: "temple-venus-roma", mode: "Horse", trait: "Patient", civicRole: "civis", baths: true, shift: ["08:30", "12:30"] },
    { name: "Chrestus (Household Slave)", stratum: "F", role: "Litter-bearer & Runner", place: "rome-thermae", mode: "Walk", trait: "Practical", civicRole: "civis", fountain: "colosseum-plaza" },
  ] },
  { id: "insula-oppia", name: "Insula Collis Oppii", district: "colosseum-oppian", address: "Clivus Suburanus 52", kind: "insula", members: [
    { id: "balneator-12", name: "Tiberius Claudius Balneator", stratum: "M", role: "Bath Superintendent", place: "rome-thermae", mode: "Walk", trait: "Sociable", civicRole: "civis", shift: ["09:30", "19:00"] },
    { name: "Claudia Crispina", stratum: "M", role: "Perfumer & Oil Seller", place: "rome-thermae", mode: "Walk", trait: "Inventive", civicRole: "civis", shift: ["10:00", "19:00"] },
    { name: "Onesimus (Freedman)", stratum: "F", role: "Aqueduct Inspector", place: "rome-thermae", mode: "Walk", trait: "Observant", civicRole: "civis", fountain: "colosseum-plaza" },
    { name: "Vitalis Frondator", stratum: "M", role: "Tree Dresser of the Campus Esquilinus", place: "eq-campus-esquilinus", mode: "Walk", trait: "Methodical", civicRole: "civis", shift: ["06:30", "17:00"] },
    { name: "Daphne Hortulana", stratum: "M", role: "Lawn Keeper of the Campus Esquilinus", place: "eq-campus-esquilinus", mode: "Walk", trait: "Inventive", civicRole: "civis", shift: ["07:00", "17:30"] },
  ] },
  { id: "insula-ludi", name: "Insula Ludi Magni", district: "colosseum-oppian", address: "Caput Africae 27", kind: "insula", members: [
    { id: "lanista-11", name: "Gaius Cassius Lanista", stratum: "M", role: "Games Master", place: "rome-amphitheater", mode: "Walk", trait: "Practical", civicRole: "civis", baths: true },
    { name: "Spurius Mettius", stratum: "M", role: "Armourer", place: "ludus-magnus", mode: "Walk", trait: "Inventive", civicRole: "civis", baths: true },
    { name: "Thrax (Freedman Trainer)", stratum: "F", role: "Palaestra Trainer", place: "ludus-magnus", mode: "Walk", trait: "Patient", civicRole: "civis", fountain: "colosseum-plaza" },
  ] },
  { id: "domus-caelia", name: "Domus of the Anicii", district: "colosseum-oppian", address: "Clivus Scauri 11", kind: "domus", members: [
    { name: "Sextus Anicius Paulinus", stratum: "S", role: "Senator", place: "basilica-maxentius", mode: "Horse", trait: "Methodical", civicRole: "senator", baths: true },
    { name: "Anicia Juliana", stratum: "P", role: "Priestess of Roma", place: "temple-venus-roma", mode: "Walk", trait: "Curious", civicRole: "civis" },
    { name: "Stichus (Domestic Slave)", stratum: "F", role: "Kitchen Provisioner", place: "subura-macellum", mode: "Walk", trait: "Practical", civicRole: "civis", fountain: "colosseum-plaza" },
  ] },

  // --- Palatine, Circus Maximus & Tiber (Regiones X & XI) ---
  { id: "domus-palatina", name: "Domus of the Palatine Clerks", district: "palatine-circus", address: "Via Nova 6", kind: "domus", members: [
    { name: "Flavius Optatus", stratum: "S", role: "Imperial Secretary", place: "palatine-palace", mode: "Walk", trait: "Methodical", civicRole: "senator", baths: true },
    { name: "Flavia Helena", stratum: "S", role: "Palace Archivist", place: "palatine-palace", mode: "Walk", trait: "Observant", civicRole: "civis", baths: true },
    { name: "Crescens (Freedman)", stratum: "C", role: "Imperial Messenger", place: "rome-curia", mode: "Walk", trait: "Sociable", civicRole: "civis", patronHome: "domus-aurelii" },
  ] },
  { id: "insula-tusca", name: "Insula Vici Tusci", district: "palatine-circus", address: "Vicus Tuscus 18", kind: "insula", members: [
    { name: "Quintus Pompeius", stratum: "M", role: "Chariot Faction Steward", place: "circus-maximus", mode: "Walk", trait: "Playful", civicRole: "civis", baths: true },
    { name: "Pompeia Livia", stratum: "M", role: "Silk & Spice Merchant", place: "portus-horrea", mode: "Walk", trait: "Sociable", civicRole: "civis", fountain: "forum-boarium" },
    { name: "Publius Roscius", stratum: "M", role: "Pantomime Actor", place: "theatre-marcellus", mode: "Walk", trait: "Playful", civicRole: "civis", shift: ["11:00", "18:30"] },
  ] },
  { id: "insula-boaria", name: "Insula Fori Boarii", district: "palatine-circus", address: "Via Ostiensis 10", kind: "insula", members: [
    { name: "Gaius Cornelius Horrearius", stratum: "M", role: "Annona Grain Steward", place: "portus-horrea", mode: "Walk", trait: "Methodical", civicRole: "civis", shift: ["06:00", "15:00"] },
    { name: "Marcus Licinius Nauta", stratum: "M", role: "Tiber Bargeman", place: "portus-horrea", mode: "Walk", trait: "Practical", civicRole: "civis", shift: ["06:00", "15:30"] },
    { name: "Aulus Plautius", stratum: "N", role: "Night Grain Carter", place: "portus-horrea", mode: "Cart", trait: "Practical", civicRole: "civis" },
  ] },
  { id: "insula-transtiberina", name: "Insula Transtiberina", district: "palatine-circus", address: "Via Aurelia 22", kind: "insula", members: [
    { name: "Lucius Sergius", stratum: "V", role: "Vigiles Night Watchman", place: "vigiles-subura", mode: "Walk", trait: "Observant", civicRole: "vigil" },
    { name: "Sergia Valeria", stratum: "M", role: "Potter & Lampmaker", place: "subura-macellum", mode: "Walk", trait: "Inventive", civicRole: "civis", fountain: "forum-boarium" },
    { name: "Eros (Freedman)", stratum: "C", role: "Tiber Bridge Client", place: "theatre-marcellus", mode: "Walk", trait: "Curious", civicRole: "civis", patronHome: "domus-aurelii", baths: true },
  ] },

  // --- Campus Martius & Via Lata (Regio IX & W. Regio VII) ---
  { id: "insula-aracoeli", name: "Insula dell'Ara Coeli", district: "campus-martius", address: "Via Lata South 4", kind: "insula", members: [
    { name: "Marcus Vipsanius Librarius", stratum: "M", role: "Saepta Bookseller", place: "cm-saepta-julia", mode: "Walk", trait: "Curious", civicRole: "civis", baths: true },
    { name: "Vipsania Marcia", stratum: "M", role: "Fullery Overseer", place: "cm-fullonica", mode: "Walk", trait: "Practical", civicRole: "civis", fountain: "cm-circus-flaminius" },
    { name: "Gaius Cossutius Marmorarius", stratum: "M", role: "Marble Sculptor", place: "cm-marble-yards", mode: "Walk", trait: "Inventive", civicRole: "civis", baths: true },
  ] },
  { id: "insula-giulio-romano", name: "Insula Via Giulio Romano", district: "campus-martius", address: "Vicus Pallacinae 12", kind: "insula", members: [
    { name: "Titus Statilius Annonarius", stratum: "S", role: "Annona Grain Clerk", place: "cm-porticus-minucia", mode: "Walk", trait: "Methodical", civicRole: "aedile", baths: true },
    { name: "Statilia Procula", stratum: "M", role: "Baths Attendant", place: "cm-thermae-agrippae", mode: "Walk", trait: "Sociable", civicRole: "civis", shift: ["09:30", "19:00"] },
    { name: "Drusus (Marble Carter)", stratum: "N", role: "Nocturnal Marble Carter", place: "cm-marble-yards", mode: "Cart", trait: "Practical", civicRole: "civis" },
  ] },
  { id: "insula-via-lata", name: "Via Lata Courtyard Insula", district: "campus-martius", address: "Via Lata 42", kind: "insula", members: [
    { name: "Quintus Caecilius Agonothetes", stratum: "M", role: "Capitoline Games Steward", place: "cm-stadium-domitiani", mode: "Walk", trait: "Methodical", civicRole: "civis", baths: true },
    { name: "Caecilia Faustina", stratum: "M", role: "Library Copyist", place: "cm-porticus-octaviae", mode: "Walk", trait: "Patient", civicRole: "civis", fountain: "cm-circus-flaminius" },
    { name: "Publius Decimius", stratum: "M", role: "Theatre Stage Machinist", place: "cm-theatre-pompei", mode: "Walk", trait: "Playful", civicRole: "civis", shift: ["10:00", "18:30"] },
    { name: "Gnaeus Domitius Architectus", stratum: "S", role: "Curator of Public Halls", place: "cm-basilica-neptuni", mode: "Walk", trait: "Methodical", civicRole: "aedile", baths: true },
    { name: "Silvanus Arborator", stratum: "M", role: "Woodman of the Groves of Augustus", place: "cm-nemus-augusti", mode: "Walk", trait: "Patient", civicRole: "civis", shift: ["06:30", "17:00"] },
    { name: "Chloe Coronaria", stratum: "M", role: "Garland Maker of the Groves of Augustus", place: "cm-nemus-augusti", mode: "Walk", trait: "Sociable", civicRole: "civis", shift: ["07:00", "17:30"] },
  ] },
  { id: "vicus-caprarius", name: "Vicus Caprarius Insula", district: "campus-martius", address: "Vicus Caprarius 7", kind: "insula", members: [
    { name: "Aulus Didius Aquarius", stratum: "M", role: "Aqua Virgo Cistern Engineer", place: "cm-thermae-alexandrinae", mode: "Walk", trait: "Observant", civicRole: "civis", shift: ["08:30", "17:30"] },
    { name: "Didia Sabina", stratum: "P", role: "Pantheon Aedituus", place: "cm-pantheon", mode: "Walk", trait: "Patient", civicRole: "civis", baths: true },
    { name: "Lucius Volusius Horrearius", stratum: "M", role: "Regola Warehouse Steward", place: "cm-horrea-regola", mode: "Walk", trait: "Practical", civicRole: "civis", shift: ["06:00", "15:30"] },
  ] },

  // --- Regio XIV Transtiberim & Tiber Island ---
  { id: "insula-santa-cecilia", name: "Insula Santa Cecilia", district: "transtiberim", address: "Via Portuensis 14", kind: "insula", members: [
    { name: "Quintus Turranius Coriarius", stratum: "M", role: "Master Tanner", place: "tr-coriaria-septimiana", mode: "Walk", trait: "Practical", civicRole: "civis", baths: true },
    { name: "Turrania Rufina", stratum: "M", role: "Leather-Sole Cutter", place: "tr-coriaria-septimiana", mode: "Walk", trait: "Sociable", civicRole: "civis", fountain: "tr-campus-codetanus" },
    { name: "Gaius Sulpicius Sebaciarius", stratum: "V", role: "Cohort VII Vigiles Torchman", place: "tr-excubitorium", mode: "Walk", trait: "Observant", civicRole: "vigil" },
  ] },
  { id: "transtiberim-fur-insula", name: "Transtiberim Commercial Insulae", district: "transtiberim", address: "Via Aurelia 38", kind: "insula", members: [
    { name: "Marcus Antonius Medicus", stratum: "P", role: "Healer of Aesculapius", place: "tr-temple-aesculapius", mode: "Walk", trait: "Patient", civicRole: "civis", baths: true },
    { name: "Antonia Crispina", stratum: "P", role: "Titulus Deaconess", place: "tr-domus-san-crisogono", mode: "Walk", trait: "Curious", civicRole: "civis", fountain: "tr-campus-codetanus" },
    { name: "Decimus Larcius Balneator", stratum: "M", role: "Neighbourhood Bath Keeper", place: "tr-balnea-ampelidis", mode: "Walk", trait: "Sociable", civicRole: "civis", shift: ["09:30", "19:00"] },
  ] },
  { id: "insula-via-aurelia", name: "Insula Viae Aureliae", district: "transtiberim", address: "Via Aurelia 18", kind: "insula", members: [
    { name: "Lucius Arruntius Vinarius", stratum: "M", role: "Chief Wine Importer", place: "tr-cella-vinaria-nova", mode: "Horse", trait: "Methodical", civicRole: "civis", baths: true },
    { name: "Arruntia Paulina", stratum: "P", role: "Custodian of Furrina", place: "tr-lucus-furrinae", mode: "Walk", trait: "Observant", civicRole: "civis" },
    { name: "Pamphilus (Cellar Freedman)", stratum: "F", role: "Dolia Cooper & Gauger", place: "tr-cella-vinaria-nova", mode: "Walk", trait: "Practical", civicRole: "civis", fountain: "tr-campus-codetanus" },
  ] },
  { id: "insula-portuensis", name: "Insula Portuensis", district: "transtiberim", address: "Via Portuensis 46", kind: "insula", members: [
    { name: "Titus Vibius Molitor", stratum: "M", role: "Janiculum Master Miller", place: "tr-janiculum-watermills", mode: "Walk", trait: "Inventive", civicRole: "civis", shift: ["05:00", "14:30"], baths: true },
    { name: "Vibia Tertia", stratum: "V", role: "Cohort VII Night Watch", place: "tr-excubitorium", mode: "Walk", trait: "Observant", civicRole: "vigil" },
    { name: "Barates (Syrian Carter)", stratum: "N", role: "Night Flour & Wine Carter", place: "tr-janiculum-watermills", mode: "Cart", trait: "Practical", civicRole: "civis" },
    { name: "Hilarus Olitor", stratum: "M", role: "Bed Gardener of the Horti Caesaris", place: "tr-horti-caesaris", mode: "Walk", trait: "Practical", civicRole: "civis", shift: ["06:30", "17:00"] },
    { name: "Phyllis Rosaria", stratum: "M", role: "Rose Grower of the Horti Caesaris", place: "tr-horti-caesaris", mode: "Walk", trait: "Observant", civicRole: "civis", shift: ["07:00", "17:30"] },
  ] },

  // --- Regiones XII-XIII Aventine, Emporium & Piscina Publica ---
  { id: "domus-cilonis", name: "Domus Cilonis", district: "aventine", address: "Vicus Piscinae Publicae 18", kind: "domus", members: [
    { name: "Lucius Fabius Cilo", stratum: "S", role: "Curator of the Antonine Baths", place: "av-thermae-caracallae", mode: "Horse", trait: "Methodical", civicRole: "senator", baths: true },
    { name: "Fabia Marcella", stratum: "P", role: "Priestess of Diana Aventina", place: "av-temple-diana", mode: "Walk", trait: "Patient", civicRole: "civis", baths: true },
    { name: "Eutychus (Aventine Steward)", stratum: "F", role: "Baths Mithraeum Pater", place: "av-mithraeum-caracalla", mode: "Walk", trait: "Observant", civicRole: "civis", fountain: "av-piscina-publica" },
  ] },
  { id: "domus-aventino", name: "Domus Aventino", district: "aventine", address: "Vicus Armilustri 24", kind: "domus", members: [
    { name: "Gaius Iulius Dolichenus", stratum: "P", role: "Sacerdos of Jupiter Dolichenus", place: "av-dolocenum", mode: "Walk", trait: "Curious", civicRole: "civis", baths: true },
    { name: "Iulia Prisca", stratum: "P", role: "Santa Prisca Mithraeum Custodian", place: "av-mithraeum-santa-prisca", mode: "Walk", trait: "Patient", civicRole: "civis", fountain: "av-piscina-publica" },
    { name: "Publius Aelius Praefectus", stratum: "V", role: "Cohort IV Vigiles Centurion", place: "av-castra-vigilum-iv", mode: "Walk", trait: "Observant", civicRole: "vigil" },
  ] },
  { id: "privata-traiani", name: "Privata Traiani", district: "aventine", address: "Clivus Publicius 9", kind: "domus", members: [
    { name: "Marcus Ulpius Annonarius", stratum: "S", role: "Procurator of Horrea Galbana", place: "av-horrea-galbana", mode: "Horse", trait: "Methodical", civicRole: "aedile", baths: true },
    { name: "Ulpia Severa", stratum: "M", role: "Emporium Marble Factor", place: "av-emporium", mode: "Walk", trait: "Sociable", civicRole: "civis", baths: true },
    { name: "Titus Flavius Balneator", stratum: "M", role: "Hypocaust Engineer", place: "av-thermae-caracallae", mode: "Walk", trait: "Inventive", civicRole: "civis", shift: ["09:00", "18:30"] },
  ] },
  { id: "insula-emporii", name: "Insula Emporii", district: "aventine", address: "Via Ostiensis 32", kind: "insula", members: [
    { name: "Gnaeus Sentius Mensores", stratum: "M", role: "Porticus Aemilia Grain Measurer", place: "av-porticus-aemilia", mode: "Walk", trait: "Practical", civicRole: "civis", patronHome: "domus-cilonis", baths: true },
    { name: "Sentia Sabina", stratum: "M", role: "Marmorata Dock Crane Clerk", place: "av-emporium", mode: "Walk", trait: "Observant", civicRole: "civis", fountain: "av-piscina-publica" },
    { name: "Hispallus (Baetican Carter)", stratum: "N", role: "Night Olive-Oil & Grain Carter", place: "av-horrea-galbana", mode: "Cart", trait: "Practical", civicRole: "civis" },
  ] },

  // --- Regiones I-II Caelian & Porta Capena ---
  { id: "domus-laterani", name: "Domus Laterani", district: "caelian", address: "Via dei Laterani 3", kind: "domus", members: [
    { name: "Flavius Valerius Lateranus", stratum: "S", role: "Overseer of the Lateran Works", place: "ca-lateran", mode: "Horse", trait: "Methodical", civicRole: "aedile", baths: true },
    { name: "Valeria Fausta", stratum: "P", role: "Keeper of the Baptistery", place: "ca-baptistery", mode: "Walk", trait: "Patient", civicRole: "civis", baths: true },
    { name: "Hilarus (Dendrophorus)", stratum: "F", role: "Basilica Hilariana Attendant", place: "ca-basilica-hilariana", mode: "Walk", trait: "Observant", civicRole: "civis" },
  ] },
  { id: "domus-claudiana", name: "Domus Claudiana", district: "caelian", address: "Via Caelimontana 12", kind: "domus", members: [
    { name: "Titus Claudius Flaminalis", stratum: "P", role: "Priest of Divus Claudius", place: "ca-claudium", mode: "Walk", trait: "Patient", civicRole: "civis", baths: true },
    { name: "Claudia Honoria", stratum: "P", role: "Attendant of Honos and Virtus", place: "ca-honos-virtus", mode: "Walk", trait: "Curious", civicRole: "civis", baths: true },
    { name: "Lucius Annius Macellarius", stratum: "M", role: "Macellum Magnum Provisions Dealer", place: "ca-macellum", mode: "Walk", trait: "Sociable", civicRole: "civis", patronHome: "domus-laterani" },
  ] },
  { id: "insula-scauri", name: "Insula Scauri", district: "caelian", address: "Clivus Scauri 21", kind: "insula", members: [
    { name: "Gaius Pomponius Pistor", stratum: "M", role: "Baker of the Case Romane", place: "ca-case-romane", mode: "Walk", trait: "Practical", civicRole: "civis", shift: ["04:30", "13:00"], baths: true },
    { name: "Lucius Cornelius Lapicida", stratum: "M", role: "Stonecutter at the Lateran Works", place: "ca-lateran-works", mode: "Walk", trait: "Inventive", civicRole: "civis", shift: ["06:00", "16:30"] },
    { name: "Syrus (Night Lime Carter)", stratum: "N", role: "Lime and Brick Carter", place: "ca-lateran-works", mode: "Cart", trait: "Practical", civicRole: "civis" },
  ] },
  { id: "insula-peregrinorum", name: "Insula Peregrinorum", district: "caelian", address: "Vicus Drusianus 8", kind: "insula", members: [
    { name: "Marcus Aurelius Frumentarius", stratum: "V", role: "Castra Peregrina Centurion", place: "ca-castra-peregrina", mode: "Walk", trait: "Observant", civicRole: "vigil" },
    { name: "Aurelia Balnearia", stratum: "M", role: "Baths of Severus Attendant", place: "ca-thermae-severianae", mode: "Walk", trait: "Sociable", civicRole: "civis", shift: ["09:30", "19:30"] },
    { name: "Dama (Caelian Carter)", stratum: "N", role: "Night Grain Carter", place: "ca-macellum", mode: "Cart", trait: "Practical", civicRole: "civis" },
  ] },

  // --- Regiones III-IV Esquiline Part A (Oppian, Velia & Subura) ---
  { id: "domus-carinarum", name: "Domus Carinarum", district: "subura", address: "Carinae 6", kind: "domus", members: [
    { name: "Quintus Fabius Monetarius", stratum: "S", role: "Procurator of the Imperial Mint", place: "eq-moneta", mode: "Horse", trait: "Methodical", civicRole: "aedile", baths: true },
    { name: "Fabia Concordia", stratum: "P", role: "Custodian of Porticus Liviae", place: "eq-porticus-liviae", mode: "Walk", trait: "Patient", civicRole: "civis", baths: true },
    { name: "Lucius Verrius Pacensis", stratum: "C", role: "Keeper of the Forma Urbis Hall", place: "eq-templum-pacis", mode: "Walk", trait: "Curious", civicRole: "civis", baths: true },
  ] },
  { id: "insula-vici-cyprii", name: "Insula Vici Cyprii", district: "subura", address: "Vicus Cyprius 14", kind: "insula", members: [
    { name: "Publius Clodius Sandaliarius", stratum: "M", role: "Subura Shoemaker and Shopkeeper", place: "eq-insula-suburana", mode: "Walk", trait: "Sociable", civicRole: "civis", patronHome: "domus-carinarum", baths: true },
    { name: "Clodia Piperaria", stratum: "M", role: "Horrea Piperataria Spice Factor", place: "eq-horrea-piperataria", mode: "Walk", trait: "Observant", civicRole: "civis", fountain: "subura-lacus" },
    { name: "Gaius Titius Aquarius", stratum: "M", role: "Sette Sale Cistern Inspector", place: "eq-sette-sale", mode: "Walk", trait: "Practical", civicRole: "civis", shift: ["06:00", "16:30"] },
  ] },

  // --- Regio V Esquiline Part B (plateau, gardens & Sessorium) ---
  { id: "domus-spei-veteris", name: "Domus Spei Veteris", district: "esquiline", address: "Ad Spem Veterem 3", kind: "domus", members: [
    { name: "Flavia Maxima Sessoriana", stratum: "S", role: "Chamberlain of the Empress Helena", place: "eq-palatium-sessorianum", mode: "Walk", trait: "Observant", civicRole: "civis", baths: true },
    { name: "Aufidius Cornelius Valens", stratum: "C", role: "Secretary of Aufidia Cornelia", place: "eq-domus-aufidia", mode: "Walk", trait: "Methodical", civicRole: "civis", shift: ["07:00", "15:00"] },
    { name: "Titus Flavius Sessorius", stratum: "S", role: "Judge of the Sessorian Aula", place: "eq-aula-sessoriana", mode: "Horse", trait: "Patient", civicRole: "praetor", baths: true },
    { name: "Vergilia Pistrix", stratum: "P", role: "Keeper of the Tomb of Eurysaces", place: "eq-tomb-eurysaces", mode: "Walk", trait: "Patient", civicRole: "civis" },
    { name: "Cornelius Notarius", stratum: "C", role: "Petition Clerk of the Sessorian Palace", place: "eq-palatium-sessorianum", mode: "Walk", trait: "Methodical", civicRole: "civis", baths: true },
    { name: "Helena Vestiplica", stratum: "F", role: "Keeper of the Palace Wardrobe", place: "eq-aula-sessoriana", mode: "Walk", trait: "Observant", civicRole: "civis" },
  ] },
  { id: "domus-cispia", name: "Domus Cispia", district: "esquiline", address: "Cispius 5", kind: "domus", members: [
    { name: "Aulus Licinius Hortensis", stratum: "S", role: "Master of the Horti Liciniani", place: "eq-minerva-medica", mode: "Horse", trait: "Sociable", civicRole: "senator", baths: true },
    { name: "Licinia Recitata", stratum: "C", role: "Reader at the Auditorium of Maecenas", place: "eq-auditorium-maecenatis", mode: "Walk", trait: "Curious", civicRole: "civis", shift: ["09:30", "20:00"] },
    { name: "Demetrius Pictor", stratum: "M", role: "Painter and Teacher at the Odyssey House", place: "eq-domus-graziosa", mode: "Walk", trait: "Inventive", civicRole: "civis", baths: true },
    { name: "Petronia Isiaca", stratum: "P", role: "Priestess of Isis", place: "eq-iseum", mode: "Walk", trait: "Observant", civicRole: "civis", baths: true },
    { name: "Eutychus Structor", stratum: "F", role: "Table Steward of the Horti Liciniani", place: "eq-minerva-medica", mode: "Walk", trait: "Sociable", civicRole: "civis" },
    { name: "Isidorus Cantor", stratum: "P", role: "Hymn Singer of Serapis", place: "eq-iseum", mode: "Walk", trait: "Curious", civicRole: "civis", baths: true },
    { name: "Hyacinthus Viridarius", stratum: "M", role: "Head Gardener of the Horti Maecenatis", place: "eq-horti-maecenatis", mode: "Walk", trait: "Patient", civicRole: "civis", shift: ["06:30", "17:00"] },
    { name: "Florus Aquator", stratum: "M", role: "Water Carrier of the Horti Maecenatis", place: "eq-horti-maecenatis", mode: "Walk", trait: "Practical", civicRole: "civis", shift: ["07:00", "17:30"] },
  ] },
  { id: "insula-fori-esquilini", name: "Insula Fori Esquilini", district: "esquiline", address: "Forum Esquilinum 11", kind: "insula", members: [
    { name: "Gaius Livius Macellarius", stratum: "M", role: "Fishmonger at the Macellum Liviae", place: "eq-macellum-liviae", mode: "Walk", trait: "Sociable", civicRole: "civis", patronHome: "domus-cispia" },
    { name: "Marcus Iulius Aquarius", stratum: "M", role: "Water Man of the Nymphaeum of Alexander", place: "eq-nymphaeum-alexandri", mode: "Walk", trait: "Practical", civicRole: "civis", shift: ["06:00", "17:00"] },
    { name: "Lucius Aelius Hortulanus", stratum: "M", role: "Gardener of the Horti Lamiani", place: "eq-horti-lamiani", mode: "Walk", trait: "Patient", civicRole: "civis", fountain: "eq-forum-esquilinum" },
    { name: "Geta (Esquiline Carter)", stratum: "N", role: "Night Provision Carter", place: "eq-macellum-liviae", mode: "Cart", trait: "Practical", civicRole: "civis" },
    { name: "Rufus Lanius", stratum: "M", role: "Butcher at the Macellum Liviae", place: "eq-macellum-liviae", mode: "Walk", trait: "Practical", civicRole: "civis" },
    { name: "Livia Pomaria", stratum: "M", role: "Fruit Seller at the Macellum Liviae", place: "eq-macellum-liviae", mode: "Walk", trait: "Sociable", civicRole: "civis", fountain: "eq-forum-esquilinum" },
  ] },
  { id: "insula-tiburtina", name: "Insula Viae Tiburtinae", district: "esquiline", address: "Via Tiburtina 27", kind: "insula", members: [
    { name: "Publius Sextilius Sipho", stratum: "V", role: "Cohort II Pump Man", place: "eq-castra-vigilum-ii", mode: "Walk", trait: "Observant", civicRole: "vigil" },
    { name: "Nonius Antliarius", stratum: "M", role: "Pump Wright of Cohort II", place: "eq-castra-vigilum-ii", mode: "Walk", trait: "Practical", civicRole: "civis", shift: ["07:00", "17:00"] },
    { name: "Helvia Balneatrix", stratum: "M", role: "Attendant of the Baths of Helena", place: "eq-thermae-helenianae", mode: "Walk", trait: "Sociable", civicRole: "civis", shift: ["09:30", "19:30"] },
    { name: "Hermes Venator", stratum: "M", role: "Beast Handler of the Castrense", place: "eq-amphitheatrum-castrense", mode: "Walk", trait: "Playful", civicRole: "civis", shift: ["07:00", "16:30"] },
    { name: "Quintus Marcius Castellarius", stratum: "M", role: "Keeper of the Cistern of Helena", place: "eq-cisterna-helenae", mode: "Walk", trait: "Practical", civicRole: "civis", shift: ["06:30", "16:00"] },
    { name: "Helvius Unctor", stratum: "M", role: "Masseur of the Baths of Helena", place: "eq-thermae-helenianae", mode: "Walk", trait: "Patient", civicRole: "civis", shift: ["10:00", "19:00"] },
    { name: "Felix Topiarius", stratum: "M", role: "Hedge Cutter of the Horti Lamiani", place: "eq-horti-lamiani", mode: "Walk", trait: "Inventive", civicRole: "civis" },
  ] },
];

export const romeExtendedFamilies: readonly [string, string, string][] = [
  ["domus-valerii", "domus-aurelii", "Quintus Valerius Proculus and Lucius Aurelius Symmachus are senatorial allies who dine together at cena."],
  ["domus-ceionii", "domus-caelia", "Gaius Ceionius Rufius and Sextus Anicius Paulinus hear appeals together in the basilicas."],
  ["insula-argileti", "insula-boaria", "Decimus Octavius Pistor draws his nightly grain sacks from Gaius Cornelius Horrearius at the Tiber granaries."],
  ["insula-patricia", "insula-transtiberina", "Sextus Rufrius and Lucius Sergius share the night fire watch across the Subura and Tiber bridges."],
  ["insula-suburana", "insula-iugaria", "Aulus Caecilius Fullo cleans the ceremonial togas of the Forum magistrates."],
  ["insula-aracoeli", "insula-via-lata", "Marcus Vipsanius Librarius supplies manuscripts to Caecilia Faustina at the Porticus Octaviae libraries."],
  ["insula-giulio-romano", "vicus-caprarius", "Titus Statilius Annonarius inspects grain deliveries from Lucius Volusius Horrearius at Horrea San Paolo."],
  ["insula-portuensis", "insula-via-aurelia", "Titus Vibius Molitor coordinates nightly flour and wine wagon runs through Porta Portuensis with Lucius Arruntius Vinarius."],
  ["insula-santa-cecilia", "transtiberim-fur-insula", "Quintus Turranius Coriarius and Gaius Sulpicius Sebaciarius keep the Coriaria Septimiana vat yards safe from night fires."],
  ["domus-cilonis", "privata-traiani", "Lucius Fabius Cilo and Marcus Ulpius Annonarius oversee the Baths of Caracalla and the Annona grain landings at the Emporium."],
  ["domus-aventino", "insula-emporii", "Publius Aelius Praefectus coordinates Cohort IV Vigiles night patrols with Gnaeus Sentius Mensores around Horrea Galbana and Porticus Aemilia."],
  ["domus-laterani", "insula-scauri", "Flavius Valerius Lateranus orders limestone, lime and column drums for the Lateran basilica from Gaius Pomponius Pistor's neighbours the stonecutters."],
  ["domus-claudiana", "insula-peregrinorum", "Titus Claudius Flaminalis and Marcus Aurelius Frumentarius agree the escort of the Claudian procession down the Clivus Scauri."],
  ["domus-carinarum", "insula-vici-cyprii", "Quintus Fabius Monetarius and Publius Clodius Sandaliarius share Subura news along the Vicus Cyprius."],
  ["domus-spei-veteris", "domus-cispia", "Flavia Maxima Sessoriana and Aulus Licinius Hortensis plan the garden dinners of the Sessorium and the Horti Liciniani."],
  ["insula-fori-esquilini", "insula-tiburtina", "Gaius Livius Macellarius sells fish to Publius Sextilius Sipho and the mess of the second cohort."],
];

export const romeInterests: Readonly<Record<string, [hobby: string, goal: string]>> = {
  Methodical: ["checking bronze inscriptions in the Tabularium", "keep exact accounts of grain and coin"],
  Patient: ["debating philosophy under the porticoes of Trajan's Forum", "settle a neighbour's boundary dispute fairly"],
  Curious: ["reading Greek scrolls in the Ulpian Library", "learn the latest dispatches from the provinces"],
  Sociable: ["lingering in the caldarium at the Baths of Trajan", "host friends for an evening cena"],
  Observant: ["watching the water level at the Meta Sudans and Tiber quays", "report any daytime cart violating the Lex Iulia"],
  Practical: ["mending amphorae and oil lamps before dusk", "keep the cisterns and buckets ready for fire watch"],
  Inventive: ["mixing lime mortar and brick dust for cistern seals", "craft finer bronze lamps for the Subura market"],
  Playful: ["cheering the Green faction at the Circus Maximus", "catch the afternoon pantomime at the Theatre of Marcellus"],
};
