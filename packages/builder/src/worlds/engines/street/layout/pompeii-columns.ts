// The columns of Pompeii in AD 79: one record per building and space (the archaeology record format: object, context,
// date, location, scale, material, surviving parts, later repairs, source, uncertainty), the order each space draws,
// the look it is dressed with, and the building-type to order table. `attested` rows cite Mau 1899 (Pompeii, Its Life and
// Art, Kelsey transl., public domain, Project Gutenberg #42715) by chapter, and Vitruvius (Morgan transl., Gutenberg
// #20239) by book, chapter and section; every other row is `reconstructed` with its basis. Nothing here is traced.
import type { MapLandmark } from "./city-landmark-types.ts";
import type { AncientOrder } from "./ancient-orders.ts";
import { withColumnStyle, type ColumnLook, type ColumnStyle } from "./ancient-column-style.ts";

export type ColumnStatus = "attested" | "reconstructed";
const WHITE = "#efe6d2", RED = "#9e3824", YELLOW = "#d9a93c";
const MAU = "Mau 1899, ch. ";

export interface ColumnRecord {
  // Where it is drawn: a pompeiiLandmarks key and the mapped name of its building, and the space within it.
  landmark: string;
  name: string;
  space: string;
  view: "exterior" | "interior" | "both";
  // The order drawn there and the look it wears.
  order: AncientOrder;
  look: Partial<ColumnLook>;
  status: ColumnStatus;
  // Archaeology record: what it is and how well it is known.
  object: string;
  date: string;
  material: string;
  surviving: string;
  repairs: string;
  source: string;
  uncertainty: string;
}

const row = (r: ColumnRecord): ColumnRecord => r;
const stucco = { stucco: WHITE } as const;

export const columnRecords: readonly ColumnRecord[] = [
  row({ landmark: "pompeii/temple-of-jupiter", name: "Temple of Jupiter", space: "pronaos", view: "exterior", order: "corinthian", look: stucco,
    status: "attested", object: "six columns of the front porch, about 28 ft high", date: "pre-Roman core, Roman Capitolium", material: "tufa under white stucco",
    surviving: "the podium and bases", repairs: "the temple stood in ruins after AD 62 or 63 and was not rebuilt by AD 79",
    source: MAU + "VIII (the temple of Jupiter)", uncertainty: "the capital forms and the lower diameter are restored, so the ratio is Vitruvian" }),
  row({ landmark: "pompeii/temple-of-jupiter", name: "Temple of Jupiter", space: "cella", view: "both", order: "ionic", look: { ...stucco, flutes: 24 },
    status: "attested", object: "the Ionic columns inside the cella, Greek type with volutes on two sides", date: "pre-Roman core",
    material: "tufa under white stucco", surviving: "the egg-and-dart capitals", repairs: "ruined by AD 79",
    source: MAU + "LII (the orders at Pompeii, 'the Ionic columns in the cella of the temple of Jupiter')", uncertainty: "how many and how high is restored" }),
  row({ landmark: "pompeii/basilica", name: "Basilica of Pompeii", space: "nave and entrance", view: "exterior", order: "ionic",
    look: { flutes: 0, ratio: 9.1 }, status: "reconstructed", object: "28 brick columns of 4 Oscan feet around the hall; half columns on the walls; Ionic capitals at the entrance and rear",
    date: "Tufa period, 2nd century BC", material: "small special bricks, left as brick in the draw", surviving: "the lower brick courses and some Ionic capitals",
    repairs: "repaired after AD 62 or 63", source: MAU + "IX (the Basilica)", uncertainty: "reconstructed: Mau gives Ionic capitals only at the entrance and rear, and the capitals of the big columns have wholly disappeared, so Ionic for the big columns is inferred; the height is at least 32 ft for a diameter over 3.5 ft, so the ratio 9.1 is a floor; whether the brick was stuccoed is not stated" }),
  row({ landmark: "pompeii/temple-of-apollo", name: "Temple of Apollo", space: "temenos court", view: "both", order: "ionic",
    look: { ...stucco, lower: YELLOW, plain: 1 / 3, capital: "#b5452f", capitalOrder: "corinthian" }, status: "attested", object: "the colonnade round the court: Roman Ionic columns under a Doric entablature, tufa coated with white stucco",
    date: "Tufa period, restored after the earthquake of AD 62 or 63", material: "tufa under thick white stucco", surviving: "the stuccoed colonnade, drawn by Mazois soon after the dig",
    repairs: "in the restoration after the earthquake the projecting parts of the Ionic and Corinthian capitals were cut off, shaft and capital were covered with a thick layer of stucco, and new capitals were moulded in it, in general resembling the Corinthian, painted red, blue and yellow; the unfluted lower shaft was painted yellow",
    source: MAU + "X (the temple of Apollo); ch. LII for the Ionic columns under a Doric entablature",
    uncertainty: "the stucco has fallen off, so the colours follow Mazois. Choice recorded: the column is the Roman Ionic one Mau names, drawn with the recast stucco capital (Corinthian form, painted red; the blue and yellow details are not drawn), in white stucco with the lower shaft yellow, not marble; the order is recorded as Ionic because Mau gives the shaft and entablature that way and the capital only 'in general resembling the Corinthian'" }),
  row({ landmark: "pompeii/temple-of-apollo", name: "Temple of Apollo", space: "temple", view: "both", order: "corinthian", look: stucco,
    status: "attested", object: "the colonnade round the cella: Corinthian columns", date: "Roman, rebuilt after AD 62 or 63",
    material: "tufa under stucco", surviving: "the podium; height and diameter can be calculated", repairs: "restored after the earthquake and in good order in AD 79",
    source: MAU + "X (the temple of Apollo)", uncertainty: "the entablature and everything above is lost" }),
  row({ landmark: "pompeii/eumachia", name: "Building of Eumachia", space: "court colonnade", view: "exterior", order: "corinthian", look: { flutes: 0 },
    status: "attested", object: "two tiers of Corinthian columns round the court, 30 ft in all, in marble", date: "Augustan to Tiberian",
    material: "marble", surviving: "a Corinthian capital and shafts lying in the court", repairs: "being rebuilt in AD 79; the columns and entablature had not yet been set up",
    source: MAU + "XV (the building of Eumachia)", uncertainty: "whether the court shafts were fluted is not stated, so they are drawn smooth" }),
  row({ landmark: "pompeii/eumachia", name: "Building of Eumachia", space: "portico on the Forum", view: "both", order: "doric", look: { flutes: 0, ratio: 6 },
    status: "attested", object: "the front portico: Doric columns below, Ionic above, in whitish limestone, unfluted", date: "Augustan to Tiberian",
    material: "whitish limestone", surviving: "parts found in the Forum", repairs: "being re-erected in AD 79",
    source: MAU + "XV (the building of Eumachia)", uncertainty: "only the lower order is drawn; the ratio 6 is reconstructed from 'more slender' than the Forum's 5" }),
  row({ landmark: "pompeii/stabian-baths", name: "Stabian Baths", space: "palaestra", view: "both", order: "doric",
    look: { stucco: WHITE, lower: RED, plain: 1 / 3, ratio: 6.8 }, status: "attested", object: "the palaestra colonnade, three sides, Doric", date: "Tufa period, remodelled before AD 63",
    material: "tufa under stucco", surviving: "the columns and a restored capital (Fig. 89)", repairs: "before AD 63 the stucco was given incised flutes and the lower third painted red, the upper left white",
    source: MAU + "XXVII (the Stabian Baths)", uncertainty: "height a little over 9 ft for a diameter of 16 in gives the ratio 6.8" }),
  row({ landmark: "pompeii/quadriporticus", name: "Quadriporticus of the Theatres", space: "colonnade", view: "both", order: "doric",
    look: { stucco: YELLOW, lower: RED, plain: 1 / 3 }, status: "attested", object: "74 Doric columns round the open area; three Ionic columns at the entrance hall", date: "Tufa period, rebuilt as gladiators' barracks",
    material: "tufa under stucco", surviving: "the colonnade", repairs: "after the rebuilding the unfluted lower part was red and the upper part yellow, two columns in each side differently painted",
    source: MAU + "XXIII (the theatre colonnade)", uncertainty: "the Ionic entrance columns are not in this building's exterior draw" }),
  row({ landmark: "pompeii/fortuna", name: "Temple of Fortuna Augusta", space: "portico", view: "both", order: "corinthian", look: {},
    status: "reconstructed", object: "the portico columns with Corinthian capitals", date: "Augustan", material: "marble",
    surviving: "walls, columns and entablature allow a certain reconstruction", repairs: "the portico was thrown down by the earthquake of AD 63 and had not been rebuilt by AD 79; only the cella was restored (Mau XIX)", source: MAU + "XIX (the temple of Fortuna Augusta)",
    uncertainty: "the draw stands the portico up as it was before AD 63, not as it lay in AD 79; Mau gives eight columns; the draw counts what the plan allows" }),
  row({ landmark: "pompeii/temple-of-isis", name: "Temple of Isis", space: "colonnade", view: "both", order: "corinthian",
    look: { stucco: WHITE, lower: RED, plain: 1 / 3 }, status: "reconstructed", object: "the court colonnade: the lower third red, above white",
    date: "rebuilt after AD 62 or 63", material: "tufa under stucco", surviving: "walls and column drums", repairs: "rebuilt by Numerius Popidius Celsinus after the earthquake",
    source: MAU + "XXV (the temple of Isis) and LII", uncertainty: "the colour is attested; the order is reconstructed. Mau XXV says the rebuild reused the shafts and Corinthian capitals of the old temple, coated with white stucco, so the AD 79 capitals were probably Corinthian; the draw stays Doric because its call site (pompeii-landmark-isis-parts.ts) belongs to the Isis and sacred lanes, which can switch the order token" }),
  row({ landmark: "pompeii/temple-of-venus", name: "Temple of Venus", space: "porticoes", view: "exterior", order: "corinthian", look: stucco,
    status: "reconstructed", object: "the sanctuary porticoes and the hexastyle temple", date: "Roman colony, damaged AD 62 or 63", material: "marble and stucco",
    surviving: "foundations only", repairs: "not finished by AD 79", source: "basis: the Roman colony temples, Vitruvius IV.1 for the Corinthian",
    uncertainty: "no order is recorded by Mau; Corinthian is the usual order of a Roman colony's temple" }),
  row({ landmark: "pompeii/triangular-forum", name: "Triangular Forum", space: "portico", view: "interior", order: "doric", look: { stucco: WHITE },
    status: "attested", object: "95 Doric columns in one storey, more slender than the Forum's; the entrance portico has four-faced Roman Ionic capitals", date: "Tufa period",
    material: "tufa", surviving: "the colonnade and capitals", repairs: "none recorded", source: MAU + "XX (the Forum Triangulare), LII (Fig. 249)", uncertainty: "the Doric ratio is Vitruvian" }),
];

/** Doric below, Ionic above: the Forum colonnade, with the Doric five diameters high and fluted only above the lower third. */
export const forumColonnade: ColumnRecord = row({ landmark: "pompeii/forum-colonnade", name: "Forum", space: "colonnade", view: "exterior", order: "doric",
  look: { stucco: WHITE, ratio: 5, plain: 1 / 3 }, status: "attested", object: "the Forum colonnade of the Tufa period, Doric below with an Ionic gallery above",
  date: "2nd century BC, replaced in the Augustan reign by a limestone colonnade without fluting or triglyph guttae", material: "tufa, then whitish limestone",
  surviving: "the Doric columns; only scanty fragments of the Ionic", repairs: "the new colonnade was in place in AD 79",
  source: MAU + "VII (the Forum), Figs. 13 to 15", uncertainty: "the new colonnade is unfluted, the old fluted only above the lower third; the draw follows the old" });

/** Building type to order: what a space of that type draws in Pompeii in AD 79. Each row names the records that give it. */
export const buildingTypeOrders: readonly { type: string; orders: readonly AncientOrder[]; status: ColumnStatus; basis: string }[] = [
  { type: "temple porch (Roman temple, Forum)", orders: ["corinthian"], status: "attested", basis: "Jupiter, Apollo temple (Mau ch. VIII, X); Fortuna Augusta portico (ch. XIX) fell in AD 63 and is drawn as before the quake" },
  { type: "temple cella interior", orders: ["ionic", "corinthian"], status: "attested", basis: "Jupiter cella Ionic (Mau ch. LII)" },
  { type: "sanctuary court colonnade", orders: ["ionic", "doric"], status: "attested", basis: "Apollo Ionic (ch. X; the capitals were recast in stucco to resemble Corinthian after the AD 63 earthquake), Triangular Forum Doric (ch. XX); Isis Doric is reconstructed (ch. XXV gives Corinthian capitals)" },
  { type: "Forum colonnade, lower and upper", orders: ["doric", "ionic"], status: "attested", basis: "Mau ch. VII; Eumachia portico ch. XV" },
  { type: "basilica", orders: ["ionic"], status: "reconstructed", basis: "Mau ch. IX: Ionic capitals survive only at the entrance and rear; those of the big columns are lost" },
  { type: "guild hall court", orders: ["corinthian"], status: "attested", basis: "Eumachia, Mau ch. XV" },
  { type: "palaestra and baths colonnade", orders: ["doric"], status: "attested", basis: "Stabian Baths, Quadriporticus (Mau ch. XXVII, XXIII)" },
  { type: "market portico", orders: ["corinthian", "ionic"], status: "attested", basis: "Macellum, Mau ch. XII: Ionic or Corinthian" },
  { type: "domus: Tuscan atrium", orders: ["tuscan"], status: "attested", basis: "House of the Faun, Mau ch. XXXVI" },
  { type: "domus: tetrastyle or Corinthian atrium", orders: ["corinthian"], status: "attested", basis: "Faun tetrastyle atrium, Silver Wedding atrium (Mau ch. XXXVI, XXXVIII)" },
  { type: "domus: grand peristyle", orders: ["ionic", "doric"], status: "attested", basis: "Faun first peristyle Ionic, second Doric (Mau ch. XXXVI)" },
  { type: "domus: ordinary peristyle", orders: ["doric"], status: "reconstructed", basis: "Mau ch. LII: the Doric column lengthened in many private houses" },
  { type: "domus: exedra", orders: ["corinthian"], status: "attested", basis: "Faun exedra, columns and pilasters painted wine red (Mau ch. LII)" },
];

const orderLook = (landmark: string, order: AncientOrder): Partial<ColumnLook> | undefined =>
  [...columnRecords, forumColonnade].find((r) => r.landmark === landmark && r.order === order)?.look;

/** The style of the Forum's colonnades (courts and holitorium draw them): Doric below, Ionic above. */
export const forumColonnadeStyle: ColumnStyle = (order) => (order === "doric" ? forumColonnade.look : { stucco: WHITE });

/** The style a Pompeii landmark's columns wear. Any landmark with no record keeps the Vitruvian default of its order. */
export const pompeiiColumnStyle = (landmark: string): ColumnStyle => (order) => orderLook(landmark, order);

/** A Pompeii landmark whose exterior, cutaway fixtures and flat fixtures draw their columns in its own style. */
export function withPompeiiColumns(key: string, landmark: MapLandmark): MapLandmark {
  const style = pompeiiColumnStyle(key), scoped = <A extends unknown[], R>(draw: (...a: A) => R) => (...a: A): R => withColumnStyle(style, () => draw(...a));
  const home = landmark.home;
  return {
    ...landmark,
    draw: scoped(landmark.draw.bind(landmark)),
    plan: (...a) => {
      const plan = landmark.plan(...a);
      return { ...plan, fixtures: scoped(plan.fixtures.bind(plan)) };
    },
    ...(home && { home: (...a: Parameters<typeof home>) => {
      const found = home.apply(landmark, a);
      return found.fixtures ? { ...found, fixtures: scoped(found.fixtures) } : found;
    } }),
  };
}

export const withPompeiiColumnScopes = (landmarks: Readonly<Record<string, MapLandmark>>): Readonly<Record<string, MapLandmark>> =>
  Object.fromEntries(Object.entries(landmarks).map(([key, landmark]) => [key, withPompeiiColumns(key, landmark)]));
