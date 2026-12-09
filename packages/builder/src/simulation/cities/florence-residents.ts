// The sixteen Florentine households and the forty-eight people who live in them: given name, life stage, daily role,
// the place they spend the day at and how they get there. Addresses are street names a story can tell, never coordinates.

// A: working-age adult, C: child at school, S: student, E: elder.
export type Stage = "A" | "C" | "S" | "E";
// given name, life stage, role, daytime place, commute mode, trait, and an optional shift [start, end].
export type Resident = [given: string, stage: Stage, role: string, place: string, mode: string, trait: string, shift?: [string, string]];
export interface Household { id: string; surname: string; district: string; address: string; members: Resident[] }

const pupil = (given: string, school: string, mode: string, trait: string): Resident => [given, "C", "Pupil", school, mode, trait];

export const florenceHouseholds: readonly Household[] = [
  // San Giovanni: Via dei Calzaiuoli, Via dei Servi and Via Nazionale
  { id: "home-conti", surname: "Conti", district: "san-giovanni", address: "Via dei Calzaiuoli 24", members: [
    ["Marco", "A", "Sacristan", "duomo", "Walk", "Methodical"],
    ["Elena", "A", "Art restorer", "uffizi", "Walk", "Observant"],
    pupil("Giulia", "scuola-oltrarno", "Bus", "Curious"),
  ] },
  { id: "home-bellini", surname: "Bellini", district: "san-giovanni", address: "Via dei Servi 18", members: [
    ["Lorenzo", "A", "Art professor", "accademia", "Walk", "Patient", ["08:30", "17:00"]],
    ["Chiara", "A", "Exhibition curator", "palazzo-strozzi", "Walk", "Curious"],
    ["Matteo", "S", "Art student", "accademia", "Walk", "Inventive"],
  ] },
  { id: "home-ferrari", surname: "Ferrari", district: "san-giovanni", address: "Via Nazionale 42", members: [
    ["Davide", "A", "Market vendor", "mercato-centrale", "Walk", "Sociable", ["07:00", "16:30"]],
    ["Sara", "A", "Station clerk", "smn-station", "Walk", "Practical", ["06:30", "15:00"]],
    ["Franco", "E", "Bell-tower guide", "campanile", "Walk", "Patient"],
  ] },
  // Santa Maria Novella: Via della Scala, Borgo Ognissanti and Via dei Tornabuoni
  { id: "home-moretti", surname: "Moretti", district: "santa-maria-novella", address: "Via della Scala 31", members: [
    ["Stefano", "A", "Tram driver", "smn-station", "Walk", "Methodical", ["06:00", "14:30"]],
    ["Laura", "A", "Verger", "smn-basilica", "Walk", "Patient"],
    pupil("Tommaso", "scuola-oltrarno", "Tram", "Playful"),
  ] },
  { id: "home-marchetti", surname: "Marchetti", district: "santa-maria-novella", address: "Borgo Ognissanti 56", members: [
    ["Andrea", "A", "Goldsmith", "ponte-vecchio", "Bicycle", "Inventive"],
    ["Valentina", "A", "Museum educator", "palazzo-strozzi", "Walk", "Sociable"],
    ["Lucia", "E", "Cloister volunteer", "smn-basilica", "Walk", "Observant"],
  ] },
  { id: "home-galli", surname: "Galli", district: "santa-maria-novella", address: "Via dei Tornabuoni 14", members: [
    ["Federico", "A", "Archivist", "palazzo-vecchio", "Walk", "Methodical"],
    ["Beatrice", "A", "Gallery guide", "uffizi", "Walk", "Curious"],
    ["Sofia", "S", "Art student", "accademia", "Bus", "Playful"],
  ] },
  // Santa Croce: Via Ghibellina, Borgo Santa Croce, Via dei Neri and Corso dei Tintori
  { id: "home-ricci", surname: "Ricci", district: "santa-croce", address: "Via Ghibellina 78", members: [
    ["Alessandro", "A", "Council clerk", "palazzo-vecchio", "Walk", "Methodical"],
    ["Paola", "A", "Conservator", "basilica-santa-croce", "Walk", "Observant"],
    pupil("Nicolò", "scuola-oltrarno", "Bus", "Curious"),
  ] },
  { id: "home-rossi", surname: "Rossi", district: "santa-croce", address: "Borgo Santa Croce 19", members: [
    ["Gabriele", "A", "Curator", "uffizi", "Walk", "Observant"],
    ["Francesca", "A", "Leather artisan", "bottega-oltrarno", "Bicycle", "Practical"],
    ["Anna", "E", "Church volunteer", "basilica-santa-croce", "Walk", "Patient"],
  ] },
  { id: "home-esposito", surname: "Esposito", district: "santa-croce", address: "Via dei Neri 29", members: [
    ["Luca", "A", "Food vendor", "mercato-centrale", "Bicycle", "Sociable", ["07:00", "17:00"]],
    ["Martina", "A", "Ticket agent", "smn-station", "Tram", "Practical", ["07:30", "16:00"]],
    pupil("Giorgia", "scuola-oltrarno", "Walk", "Playful"),
  ] },
  { id: "home-santini", surname: "Santini", district: "santa-croce", address: "Corso dei Tintori 11", members: [
    ["Roberto", "E", "Baptistery custodian", "battistero", "Tram", "Methodical"],
    ["Teresa", "E", "Cathedral volunteer", "duomo", "Walk", "Patient"],
    ["Leonardo", "S", "Sculpture student", "accademia", "Bus", "Inventive"],
  ] },
  // Santo Spirito: Via Maggio, Via dei Serragli, Borgo San Frediano, Via dei Bardi, Via di San Niccolò and Via Romana
  { id: "home-lombardi", surname: "Lombardi", district: "santo-spirito", address: "Via Maggio 37", members: [
    ["Giovanni", "A", "Woodworker", "bottega-oltrarno", "Walk", "Inventive"],
    ["Silvia", "A", "Teacher", "scuola-oltrarno", "Walk", "Patient", ["07:45", "16:30"]],
    pupil("Pietro", "scuola-oltrarno", "Walk", "Sociable"),
  ] },
  { id: "home-barbieri", surname: "Barbieri", district: "santo-spirito", address: "Via dei Serragli 64", members: [
    ["Filippo", "A", "Palace curator", "palazzo-pitti", "Walk", "Observant"],
    ["Ilaria", "A", "Jeweler", "ponte-vecchio", "Walk", "Practical"],
    pupil("Greta", "scuola-oltrarno", "Walk", "Inventive"),
  ] },
  { id: "home-fontana", surname: "Fontana", district: "santo-spirito", address: "Borgo San Frediano 52", members: [
    ["Simone", "A", "Teacher", "scuola-oltrarno", "Walk", "Curious", ["07:45", "16:30"]],
    ["Alessia", "A", "Art restorer", "palazzo-pitti", "Walk", "Methodical"],
    ["Edoardo", "S", "Painting student", "accademia", "Bus", "Observant"],
  ] },
  { id: "home-rini", surname: "Rini", district: "santo-spirito", address: "Via dei Bardi 22", members: [
    ["Carlo", "A", "Tower warden", "campanile", "Walk", "Practical"],
    ["Michela", "A", "Shopkeeper", "ponte-vecchio", "Walk", "Sociable"],
    ["Vittorio", "E", "Palace volunteer", "palazzo-pitti", "Walk", "Curious"],
  ] },
  { id: "home-greco", surname: "Greco", district: "santo-spirito", address: "Via di San Niccolò 48", members: [
    ["Antonio", "A", "Mosaic restorer", "battistero", "Bicycle", "Methodical"],
    ["Camilla", "A", "Municipal clerk", "palazzo-vecchio", "Walk", "Sociable"],
    pupil("Bianca", "scuola-oltrarno", "Walk", "Playful"),
  ] },
  { id: "home-romano", surname: "Romano", district: "santo-spirito", address: "Via Romana 85", members: [
    ["Emanuele", "A", "Gilder", "bottega-oltrarno", "Walk", "Inventive"],
    ["Caterina", "A", "Exhibition guide", "palazzo-strozzi", "Tram", "Curious"],
    ["Rosa", "E", "Museum volunteer", "palazzo-pitti", "Walk", "Patient"],
  ] },
];

// Who is family across households: grandparents, siblings and cousins in other quartieri.
export const extendedFamilies: readonly [string, string, string][] = [
  ["home-conti", "home-ricci", "Marco Conti and Alessandro Ricci are brothers-in-law who meet in Piazza della Signoria."],
  ["home-santini", "home-bellini", "Roberto and Teresa Santini are Chiara Bellini's parents."],
  ["home-marchetti", "home-barbieri", "Andrea Marchetti and Ilaria Barbieri share goldsmithing supplies on Ponte Vecchio."],
  ["home-rossi", "home-lombardi", "Francesca Rossi and Giovanni Lombardi are cousins trained in Oltrarno workshops."],
  ["home-ferrari", "home-moretti", "Sara Ferrari and Stefano Moretti are siblings coordinating early morning station shifts."],
  ["home-rini", "home-galli", "Vittorio Rini is Beatrice Galli's uncle."],
];

// What a resident likes to do and wants to do this week, by trait.
export const interests: Readonly<Record<string, [hobby: string, goal: string]>> = {
  Methodical: ["cataloguing guild plaques along the Arno", "organize the parish ledger of historic stone repairs"],
  Patient: ["tending terracotta lemon pots in the courtyard", "teach a neighbor to bind handmade notebooks"],
  Curious: ["reading medieval street tabernacle inscriptions", "trace the history of the oldest palazzo doorway nearby"],
  Sociable: ["hosting an evening aperitivo in the courtyard", "gather neighbors for a walk across Ponte Vecchio"],
  Observant: ["sketching the Arno bridges at dawn", "compare seasonal river levels with a neighbor's notes"],
  Practical: ["oiling heavy timber shutters before the rain", "repair the stone bench outside the front door"],
  Inventive: ["mixing mineral pigments for plaster", "build a folding easel for sketching on the piazza"],
  Playful: ["playing evening card games under the loggia", "organize a neighborhood table-tennis match"],
};
