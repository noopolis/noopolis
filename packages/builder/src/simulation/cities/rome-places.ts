// Imperial Rome (AD 320) four Augustan regiones and twenty-five anchored places, as world-agnostic data:
// each place names its regio, building use and multi-function Roman affordances (courts, Senate, temples,
// public fountains/lacus, baths, spectacles, markets, vigiles watch, horrea) and never coordinates.
import { minuteOf, type PlaceAffordance } from "@noopolis/model";

export interface RomeDistrict { id: string; name: string; streets: string; description: string }
export interface RomePlace {
  id: string;
  name: string;
  district: string;
  use: string;
  outdoor?: true;
  description: string;
  affordances: PlaceAffordance[];
}

export const romeDistricts: readonly RomeDistrict[] = [
  { id: "forum-capitoline", name: "Forum Romanum & Capitoline", streets: "Via Sacra, Vicus Iugarius, Clivus Capitolinus and Via Lata",
    description: "Regio VIII: the political, legal and religious heart of the Empire, from the Senate and law courts to the Imperial Fora and Temple of Jupiter." },
  { id: "subura", name: "Subura & Velia", streets: "Argiletum, Clivus Suburanus, Vicus Patricius and Vicus Sandaliarius",
    description: "Regio IV: dense brick insulae, street-front tabernae, bakeries, fulleries, neighbourhood fountains and the colossal Basilica of Maxentius." },
  { id: "colosseum-oppian", name: "Colosseum & Oppian", streets: "Via Sacra at the Meta Sudans, Clivus Scauri and Caput Africae",
    description: "Regio III: the Flavian Amphitheatre, Ludus Magnus, Temple of Venus and Roma, Baths of Trajan and the Arcus Neroniani aqueduct." },
  { id: "palatine-circus", name: "Palatine, Circus Maximus & Tiber", streets: "Vicus Tuscus, Via Nova, Clivus Publicius, Pons Fabricius and Pons Aemilius",
    description: "Regiones X and XI: the Palatine imperial palaces, Circus Maximus, Theatre of Marcellus, Forum Boarium river port and Tiber Island." },
  { id: "campus-martius", name: "Campus Martius & Via Lata", streets: "Via Lata, Via Recta, Via Tecta, Pons Aelius and Vicus Pallacinae",
    description: "Regio IX and western Regio VII: Pantheon, Baths of Agrippa and Nero, Stadium of Domitian, Theatre of Pompey, Saepta Julia, Porticus Octaviae, workshops, marble yards and multi-storey brick insulae." },
  { id: "transtiberim", name: "Regio XIV Transtiberim & Tiber Island", streets: "Via Aurelia, Via Portuensis, Vicus Censorius, Pons Aurelius and Pons Cestius",
    description: "Regio XIV across the Tiber and Insula Tiberina: Temple of Aesculapius, Janiculum Watermills on the Aqua Traiana, Coriaria Septimiana tanneries, Cellae Vinariae wine cellars, Excubitorium of Cohort VII Vigiles, Syrian Sanctuary, Constantinian Titulus San Crisogono and the Aurelian Wall circuit." },
];

const hours = (open: string, close: string): [number, number] => [minuteOf(open), minuteOf(close)];
type Hours = readonly [string, string];
const offer = (kind: string, satisfies: string[], [open, close]: Hours, apparatus?: string): PlaceAffordance =>
  ({ kind, satisfies, hours: hours(open, close), ...(apparatus && { apparatus }) });
const work = (open: Hours, apparatus: string): PlaceAffordance => offer("work", ["work"], open, apparatus);

const morningCivic: Hours = ["06:30", "14:00"];
const marketDay: Hours = ["06:00", "18:00"];
const bathHours: Hours = ["12:00", "19:30"];
const templeHours: Hours = ["06:00", "19:00"];

export const romePlaces: readonly RomePlace[] = [
  // Regio VIII: Forum Romanum & Capitoline
  { id: "rome-curia", name: "Curia Julia", district: "forum-capitoline", use: "city-hall",
    description: "The Diocletianic brick Senate house on the Forum Romanum where senators debate decrees and imperial rescripts.",
    affordances: [work(morningCivic, "governance"), offer("adjudicate", ["adjudicate", "errands"], morningCivic, "governance")] },
  { id: "rome-basilica", name: "Basilica Julia", district: "forum-capitoline", use: "courthouse",
    description: "The five-aisled marble basilica housing the Centumviri courts, advocates, scribes and morning litigants.",
    affordances: [work(morningCivic, "repressive"), offer("adjudicate", ["adjudicate", "errands", "social"], morningCivic, "repressive")] },
  { id: "rome-temple", name: "Temple of Saturn", district: "forum-capitoline", use: "temple",
    description: "The Ionic temple on the Clivus Capitolinus whose vaulted podium houses the Aerarium state treasury.",
    affordances: [offer("worship", ["worship"], templeHours, "ideological"), work(templeHours, "ideological"),
      offer("errands", ["errands"], ["07:00", "14:00"], "governance")] },
  { id: "rome-workplace", name: "Tabularium", district: "forum-capitoline", use: "archive",
    description: "The arcaded state records hall on the Capitoline slope preserving bronze law tablets, census rolls and land surveys.",
    affordances: [work(["07:00", "15:00"], "governance"), offer("errands", ["errands"], ["07:30", "14:30"], "governance")] },
  { id: "temple-jupiter", name: "Temple of Jupiter Optimus Maximus", district: "forum-capitoline", use: "temple",
    description: "The supreme hexastyle marble temple crowning the Capitoline summit, tended by pontifices and augurs.",
    affordances: [offer("worship", ["worship", "social"], templeHours, "ideological"), work(templeHours, "ideological")] },
  { id: "basilica-ulpia", name: "Basilica Ulpia", district: "forum-capitoline", use: "courthouse",
    description: "The grand marble basilica of Trajan's Forum with twin law apses and the Greek and Latin Ulpian libraries beside Trajan's Column.",
    affordances: [work(["07:00", "15:00"], "repressive"), offer("adjudicate", ["adjudicate", "errands"], ["08:00", "14:00"], "repressive"),
      offer("teach", ["teach", "leisure"], ["09:00", "17:00"], "ideological")] },
  { id: "basilica-aemilia", name: "Basilica Aemilia", district: "forum-capitoline", use: "bank",
    description: "The polychrome marble basilica and Tabernae Novae portico where argentarii change coin and settle contracts.",
    affordances: [work(["07:00", "15:30"], "economic"), offer("bank", ["bank", "errands", "shopping"], ["07:30", "15:00"], "economic")] },
  { id: "rome-forum", name: "Forum Romanum", district: "forum-capitoline", use: "plaza", outdoor: true,
    description: "The travertine civic heart of Rome ringed by rostra, temples and colonnades where citizens gather from dawn to dusk.",
    affordances: [offer("social", ["social", "leisure"], ["06:00", "21:00"]), offer("adjudicate", ["adjudicate", "errands", "shopping"], ["07:00", "16:00"])] },
  { id: "forum-trajan", name: "Forum of Trajan", district: "forum-capitoline", use: "plaza", outdoor: true,
    description: "The paved imperial square framed by porticoes and Trajan's Markets where patrons, scribes and rhetors confer.",
    affordances: [offer("social", ["social", "leisure"], ["06:00", "20:30"]), offer("shopping", ["shopping", "errands"], ["07:30", "17:00"])] },
  // Regio IV: Subura & Velia
  { id: "basilica-maxentius", name: "Basilica of Maxentius & Constantine", district: "subura", use: "courthouse",
    description: "The colossal vaulted brick-and-marble basilica on the Velia where the Urban Prefect hears petitions beneath Constantine's colossus.",
    affordances: [work(["07:30", "15:00"], "governance"), offer("adjudicate", ["adjudicate", "errands"], ["08:00", "14:30"], "governance")] },
  { id: "vigiles-subura", name: "Statio Vigilum Subura", district: "subura", use: "fire-station",
    description: "Fire-watch barrack and cistern post of the Vigiles Urbani patrolling the Subura's timber-framed insulae after dusk.",
    affordances: [work(["00:00", "24:00"], "repressive"), offer("enforce", ["enforce", "errands"], ["00:00", "24:00"], "repressive")] },
  { id: "subura-macellum", name: "Macellum Suburae", district: "subura", use: "market",
    description: "The busy courtyard provision market of the Subura selling bread, olive oil, fish, herbs and wine amphorae.",
    affordances: [offer("store_goods", ["store_goods", "shopping"], marketDay, "economic"),
      offer("eating", ["eating", "hunger", "social"], ["06:30", "20:00"], "economic"), work(["05:30", "19:00"], "economic")] },
  { id: "subura-fullonica", name: "Fullonica Clivi Suburani", district: "subura", use: "textiles",
    description: "A Subura fuller's workshop scouring and pressing woollen togas and tunics in stone vats fed by aqueduct water.",
    affordances: [work(["06:30", "17:30"], "economic"), offer("shopping", ["shopping", "errands"], ["07:30", "17:00"], "economic")] },
  { id: "subura-pistrinum", name: "Pistrinum Argileti", district: "subura", use: "workshop",
    description: "An Argiletum bakery milling grain before dawn and baking round loaves for Subura insula households.",
    affordances: [work(["04:30", "15:30"], "economic"), offer("eating", ["eating", "hunger", "shopping"], ["06:00", "16:00"], "economic")] },
  { id: "subura-lacus", name: "Compitum Suburae (Public Fountain)", district: "subura", use: "plaza", outdoor: true,
    description: "A Subura neighbourhood crossroads and stone lacus fountain fed by the Aqua Marcia where residents draw daily water.",
    affordances: [offer("errands", ["errands", "care"], ["05:30", "21:00"]), offer("social", ["social"], ["06:00", "21:00"])] },
  // Regio III: Colosseum & Oppian
  { id: "rome-amphitheater", name: "Flavian Amphitheatre (Colosseum)", district: "colosseum-oppian", use: "stadium",
    description: "The four-storey travertine amphitheatre hosting munera, venationes and imperial spectacles for fifty thousand spectators.",
    affordances: [work(["07:00", "19:00"], "ideological"), offer("leisure", ["leisure", "social"], ["10:00", "18:30"], "ideological")] },
  { id: "rome-thermae", name: "Baths of Trajan", district: "colosseum-oppian", use: "baths",
    description: "The monumental Oppian imperial baths with palaestrae, natatio pool, frigidarium, tepidarium, domed caldarium and libraries.",
    affordances: [work(["10:00", "20:00"], "economic"), offer("leisure", ["leisure", "social", "care"], bathHours, "economic")] },
  { id: "ludus-magnus", name: "Ludus Magnus", district: "colosseum-oppian", use: "workshop",
    description: "The imperial gladiatorial training school and armoury beside the Colosseum, linked to the arena hypogeum.",
    affordances: [work(["06:30", "17:00"], "ideological"), offer("errands", ["errands"], ["08:00", "16:00"], "ideological")] },
  { id: "temple-venus-roma", name: "Temple of Venus and Roma", district: "colosseum-oppian", use: "temple",
    description: "Rome's largest double-apsed temple overlooking the Colosseum valley, newly restored with coffered vaults.",
    affordances: [offer("worship", ["worship", "social"], templeHours, "ideological"), work(templeHours, "ideological")] },
  { id: "colosseum-plaza", name: "Area Colossei & Meta Sudans", district: "colosseum-oppian", use: "plaza", outdoor: true,
    description: "The travertine esplanade around the Arch of Constantine and the conical Meta Sudans fountain fed by the Arcus Neroniani.",
    affordances: [offer("social", ["social", "leisure"], ["06:00", "21:00"]), offer("errands", ["errands", "care"], ["06:00", "21:00"])] },
  // Regiones X & XI: Palatine, Circus Maximus & Tiber
  { id: "palatine-palace", name: "Palatine Imperial Palace", district: "palatine-circus", use: "city-hall",
    description: "Domus Flavia and Domus Augustana atop the Palatine: imperial chancery, Aula Regia and terraced gardens over the Circus.",
    affordances: [work(["07:00", "16:00"], "governance"), offer("errands", ["errands"], ["07:30", "14:00"], "governance")] },
  { id: "circus-maximus", name: "Circus Maximus", district: "palatine-circus", use: "stadium",
    description: "The vast chariot-racing stadium in the Vallis Murcia where Greens, Blues, Reds and Whites race around the spina.",
    affordances: [work(["07:00", "18:30"], "ideological"), offer("leisure", ["leisure", "social"], ["10:00", "18:00"], "ideological")] },
  { id: "theatre-marcellus", name: "Theatre of Marcellus", district: "palatine-circus", use: "theater",
    description: "The semicircular travertine theatre beside the Tiber hosting afternoon pantomimes, comedies and choral recitations.",
    affordances: [work(["09:00", "19:00"], "ideological"), offer("leisure", ["leisure", "social"], ["13:00", "18:30"], "ideological")] },
  { id: "portus-horrea", name: "Horrea Portus Tiberini", district: "palatine-circus", use: "granary",
    description: "Brick riverfront granaries storing African and Egyptian grain from Ostia barges for Rome's annona dole.",
    affordances: [work(["04:30", "21:30"], "economic"), offer("store_goods", ["store_goods", "errands"], ["06:00", "17:00"], "economic")] },
  { id: "forum-boarium", name: "Forum Boarium & River Fountain", district: "palatine-circus", use: "plaza", outdoor: true,
    description: "The riverside cattle market, marble temples of Hercules and Portunus, river quays and public lacus fountain by Pons Aemilius.",
    affordances: [offer("shopping", ["shopping", "social"], ["06:00", "19:00"]), offer("errands", ["errands", "care"], ["05:30", "21:00"])] },
  // Regio IX & W. Regio VII: Campus Martius & Via Lata
  { id: "cm-pantheon", name: "Pantheon", district: "campus-martius", use: "temple",
    description: "Hadrian's coffered concrete rotunda and Egyptian granite pronaos dedicated to all the gods.",
    affordances: [offer("worship", ["worship", "social"], templeHours, "ideological"), work(templeHours, "ideological")] },
  { id: "cm-basilica-neptuni", name: "Basilica of Neptune", district: "campus-martius", use: "courthouse",
    description: "Hadrianic three-bay groin-vaulted marble hall behind the Pantheon with marine dolphin-and-trident friezes.",
    affordances: [work(morningCivic, "governance"), offer("adjudicate", ["adjudicate", "errands", "social"], morningCivic, "governance")] },
  { id: "cm-thermae-agrippae", name: "Baths of Agrippa", district: "campus-martius", use: "baths",
    description: "Domed Arco della Ciambella bath complex and ornamental Stagnum Agrippae pool fed by Aqua Virgo.",
    affordances: [work(["10:00", "20:00"], "economic"), offer("leisure", ["leisure", "social", "care"], bathHours, "economic")] },
  { id: "cm-thermae-alexandrinae", name: "Baths of Nero & Severus Alexander", district: "campus-martius", use: "baths",
    description: "Symmetrical imperial thermae with red-granite natatio, vaulted frigidarium and twin palaestrae.",
    affordances: [work(["10:00", "20:00"], "economic"), offer("leisure", ["leisure", "social", "care"], bathHours, "economic")] },
  { id: "cm-stadium-domitiani", name: "Stadium of Domitian", district: "campus-martius", use: "stadium",
    description: "Travertine-arcaded athletic stadium hosting the Capitoline Games footraces and wrestling.",
    affordances: [work(["07:00", "18:30"], "ideological"), offer("leisure", ["leisure", "social"], ["10:00", "18:00"], "ideological")] },
  { id: "cm-theatre-pompei", name: "Theatre of Pompey", district: "campus-martius", use: "theater",
    description: "Rome's first stone theatre crowned by the Temple of Venus Victrix and Porticus Pompei gardens.",
    affordances: [work(["09:00", "19:00"], "ideological"), offer("leisure", ["leisure", "social"], ["13:00", "18:30"], "ideological")] },
  { id: "cm-saepta-julia", name: "Saepta Julia", district: "campus-martius", use: "market",
    description: "Marble quadriporticus housing Rome's finest booksellers, silversmiths, ivory dealers and bankers.",
    affordances: [offer("shopping", ["shopping", "social"], marketDay, "economic"), offer("bank", ["bank", "errands"], ["07:30", "16:00"], "economic"), work(["07:00", "17:30"], "economic")] },
  { id: "cm-porticus-octaviae", name: "Porticus Octaviae", district: "campus-martius", use: "archive",
    description: "Double marble colonnade enclosing the Greek and Latin libraries, Curia Octaviae and Turma Alexandri bronzes.",
    affordances: [work(["08:00", "16:30"], "ideological"), offer("teach", ["teach", "leisure", "social"], ["09:00", "17:00"], "ideological")] },
  { id: "cm-porticus-minucia", name: "Porticus Minucia Frumentaria", district: "campus-martius", use: "granary",
    description: "State grain-dole portico where citizens collect monthly wheat rations across forty-five numbered ostia.",
    affordances: [work(["06:00", "15:00"], "governance"), offer("errands", ["errands", "store_goods"], ["06:30", "14:00"], "governance")] },
  { id: "cm-fullonica", name: "Fullonica Teatro di Marcello", district: "campus-martius", use: "textiles",
    description: "Campus Martius wool-finishing fullery with stepped cocciopesto rinsing vats, treading stalls and screw press.",
    affordances: [work(["06:30", "17:30"], "economic"), offer("shopping", ["shopping", "errands"], ["07:30", "17:00"], "economic")] },
  { id: "cm-marble-yards", name: "Tor di Nona Marble Yards", district: "campus-martius", use: "workshop",
    description: "Imperial Tiber marble quay with A-frame treadwheel crane and quarry-marked porphyry, granite and giallo antico blocks.",
    affordances: [work(["05:30", "17:00"], "economic"), offer("store_goods", ["store_goods", "errands"], ["06:00", "16:30"], "economic")] },
  { id: "cm-horrea-regola", name: "Horrea San Paolo alla Regola", district: "campus-martius", use: "granary",
    description: "Three-storey vaulted brick riverside granary and commercial depot serving the western Campus Martius.",
    affordances: [work(["04:30", "21:30"], "economic"), offer("store_goods", ["store_goods", "errands"], ["06:00", "17:00"], "economic")] },
  { id: "cm-circus-flaminius", name: "Circus Flaminius & Fountain", district: "campus-martius", use: "plaza", outdoor: true,
    description: "Open travertine esplanade ringed by temples and porticoes where triumphal processions muster beside the Tiber.",
    affordances: [offer("social", ["social", "leisure"], ["06:00", "21:00"]), offer("errands", ["errands", "care"], ["05:30", "21:00"])] },
  // Regio XIV: Transtiberim & Insula Tiberina
  { id: "tr-temple-aesculapius", name: "Temple of Aesculapius", district: "transtiberim", use: "temple",
    description: "White marble healing sanctuary on Insula Tiberina with flanking incubation porticoes, sacred well and standing cult statue.",
    affordances: [offer("worship", ["worship", "care", "social"], templeHours, "ideological"), work(templeHours, "ideological")] },
  { id: "tr-lucus-furrinae", name: "Sanctuary of the Syrian Gods", district: "transtiberim", use: "temple",
    description: "Walled Janiculum hillside sanctuary (AD 320 Antonine/Severan phase) of Jupiter Heliopolitanus, Atargatis and the sacred spring of nymph Furrina.",
    affordances: [offer("worship", ["worship", "social"], templeHours, "ideological"), work(templeHours, "ideological")] },
  { id: "tr-excubitorium", name: "Excubitorium Cohortis VII Vigilum", district: "transtiberim", use: "fire-station",
    description: "Fire-watch guardhouse of Cohort VII of the Vigiles patrolling Transtiberim's riverfront warehouses and brick insulae after dark.",
    affordances: [work(["00:00", "24:00"], "repressive"), offer("enforce", ["enforce", "errands"], ["00:00", "24:00"], "repressive")] },
  { id: "tr-coriaria-septimiana", name: "Coriaria Septimiana", district: "transtiberim", use: "workshop",
    description: "Severan guild tannery courtyard with circular cocciopesto soaking vats, scraping beams and leather-curing racks.",
    affordances: [work(["06:00", "17:30"], "economic"), offer("shopping", ["shopping", "errands"], ["07:30", "17:00"], "economic")] },
  { id: "tr-janiculum-watermills", name: "Janiculum Watermills", district: "transtiberim", use: "workshop",
    description: "Water-powered flour mills on the Janiculum crest driven by the Aqua Traiana supplying milled wheat for AD 320 Rome.",
    affordances: [work(["04:30", "19:30"], "economic"), offer("store_goods", ["store_goods", "errands"], ["06:00", "16:30"], "economic")] },
  { id: "tr-cella-vinaria-nova", name: "Cellae Vinariae Novae", district: "transtiberim", use: "granary",
    description: "Vaulted brick Tiber-bank wine warehouses holding sunken dolia defossa, oak barrels and Campanian amphorae offloaded from river barges.",
    affordances: [work(["05:00", "20:00"], "economic"), offer("store_goods", ["store_goods", "shopping"], ["06:30", "17:30"], "economic")] },
  { id: "tr-domus-san-crisogono", name: "Domus & Titulus San Crisogono", district: "transtiberim", use: "temple",
    description: "Constantinian single-nave stuccoed brick assembly hall adapted from a Transtiberim domus beside Via Aurelia.",
    affordances: [offer("worship", ["worship", "social", "care"], templeHours, "ideological"), work(templeHours, "ideological")] },
  { id: "tr-balnea-ampelidis", name: "Balnea Ampelidis, Prisci et Dianae", district: "transtiberim", use: "baths",
    description: "Transtiberim neighbourhood brick baths along Via Aurelia with marble Diana vestibule, frigidarium and domed caldarium.",
    affordances: [work(["10:00", "20:00"], "economic"), offer("leisure", ["leisure", "social", "care"], bathHours, "economic")] },
  { id: "tr-campus-codetanus", name: "Campus Codetanus & Fountain", district: "transtiberim", use: "plaza", outdoor: true,
    description: "Open Transtiberim civic square and public Aqua Traiana fountain basin between Via Portuensis and the Nemus Caesarum.",
    affordances: [offer("social", ["social", "leisure"], ["06:00", "21:00"]), offer("errands", ["errands", "care"], ["05:30", "21:00"])] },
];

export function romePlace(id: string): RomePlace {
  const place = romePlaces.find((candidate) => candidate.id === id);
  if (!place) throw Error("Imperial Rome has no place " + id + ".");
  return place;
}
