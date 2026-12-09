// Florence's four historic quartieri and the places in them, as world-agnostic data: each place names its district,
// what it is for (building use and multi-function affordances with opening hours) and never where it stands.
import { minuteOf, type PlaceAffordance } from "@noopolis/model";

export interface FlorenceDistrict { id: string; name: string; streets: string; description: string }
export interface FlorencePlace {
  id: string;
  name: string;
  district: string;
  // The building use (a place kind); an outdoor place (a piazza or garden) is laid out as a park.
  use: string;
  outdoor?: true;
  school?: true;
  description: string;
  affordances: PlaceAffordance[];
}

export const florenceDistricts: readonly FlorenceDistrict[] = [
  { id: "san-giovanni", name: "San Giovanni", streets: "Via dei Calzaiuoli, Via dei Servi and Via Nazionale",
    description: "The northern cathedral quarter around the Duomo, Baptistery, San Lorenzo market and the Accademia." },
  { id: "santa-maria-novella", name: "Santa Maria Novella", streets: "Via della Scala, Borgo Ognissanti and Via dei Tornabuoni",
    description: "The western quarter linking the central rail and tram station, the Dominican basilica and Palazzo Strozzi." },
  { id: "santa-croce", name: "Santa Croce", streets: "Via Ghibellina, Borgo Santa Croce, Via dei Neri and Corso dei Tintori",
    description: "The eastern civic and artisan quarter around Palazzo Vecchio, the Uffizi and the Basilica of Santa Croce." },
  { id: "santo-spirito", name: "Santo Spirito", streets: "Via Maggio, Via dei Serragli, Borgo San Frediano, Via dei Bardi, Via di San Niccolò and Via Romana",
    description: "The Oltrarno quarter south of the Arno, from Ponte Vecchio and Palazzo Pitti to neighborhood workshops and schools." },
];

const hours = (open: string, close: string): [number, number] => [minuteOf(open), minuteOf(close)];
type Hours = readonly [string, string];
const offer = (kind: string, satisfies: string[], [open, close]: Hours, apparatus?: string): PlaceAffordance =>
  ({ kind, satisfies, hours: hours(open, close), ...(apparatus && { apparatus }) });
const work = (open: Hours, apparatus: string): PlaceAffordance => offer("work", ["work"], open, apparatus);

const day: Hours = ["08:00", "18:00"];
const marketHours: Hours = ["07:00", "19:00"];

export const florencePlaces: readonly FlorencePlace[] = [
  // San Giovanni
  { id: "duomo", name: "Cattedrale di Santa Maria del Fiore", district: "san-giovanni", use: "temple",
    description: "The cathedral crowned by Brunelleschi's dome: daily services, sacristy work and visitors from every quarter.",
    affordances: [offer("worship", ["worship"], ["07:30", "19:30"], "ideological"),
      offer("social", ["social", "leisure"], ["09:30", "19:30"], "ideological"), work(["07:00", "20:00"], "ideological")] },
  { id: "campanile", name: "Campanile di Giotto", district: "san-giovanni", use: "museum",
    description: "The marble bell tower beside the cathedral, staffed by custodians who welcome climbers to the terrace.",
    affordances: [offer("leisure", ["leisure", "social"], ["08:15", "19:00"], "ideological"), work(["08:00", "19:30"], "ideological")] },
  { id: "battistero", name: "Battistero di San Giovanni", district: "san-giovanni", use: "temple",
    description: "The octagonal marble baptistery facing the cathedral, cared for by custodians and mosaic restorers.",
    affordances: [offer("worship", ["worship"], ["08:30", "19:00"], "ideological"),
      offer("social", ["social", "leisure"], ["08:30", "19:00"], "ideological"), work(["08:00", "19:30"], "ideological")] },
  { id: "mercato-centrale", name: "Mercato di San Lorenzo", district: "san-giovanni", use: "market",
    description: "The covered food hall and market stalls of San Lorenzo with produce, bread and long lunch tables.",
    affordances: [offer("store_goods", ["store_goods", "shopping"], marketHours, "economic"),
      offer("eating", ["eating", "hunger", "social"], ["08:00", "22:00"], "economic"), work(marketHours, "economic")] },
  { id: "accademia", name: "Accademia delle Belle Arti", district: "san-giovanni", use: "school", school: true,
    description: "The historic fine arts academy where professors and students sculpt, paint and study.",
    affordances: [offer("teach", ["school", "teach", "social"], ["08:00", "18:00"], "ideological"), work(["07:30", "18:30"], "ideological")] },
  { id: "piazza-duomo", name: "Piazza del Duomo", district: "san-giovanni", use: "park", outdoor: true,
    description: "The paved cathedral square where neighbors meet between errands and linger in the evening.",
    affordances: [offer("social", ["social", "leisure"], ["00:00", "24:00"]), offer("rest", ["energy", "leisure"], ["00:00", "24:00"])] },
  // Santa Maria Novella
  { id: "smn-basilica", name: "Basilica di Santa Maria Novella", district: "santa-maria-novella", use: "temple",
    description: "The Dominican basilica and cloister facing the square, with services, organ music and quiet study.",
    affordances: [offer("worship", ["worship"], ["08:30", "19:00"], "ideological"),
      offer("social", ["social", "leisure"], ["09:00", "19:00"], "ideological"), work(["08:00", "19:30"], "ideological")] },
  { id: "smn-station", name: "Stazione di Santa Maria Novella", district: "santa-maria-novella", use: "depot",
    description: "The modernist rail terminus and tramvia hub where dispatchers, drivers and ticket agents coordinate routes.",
    affordances: [work(["00:00", "24:00"], "economic"), offer("errands", ["errands"], ["05:30", "23:30"], "economic"),
      offer("eating", ["eating", "hunger"], ["06:00", "22:30"], "economic")] },
  { id: "palazzo-strozzi", name: "Palazzo Strozzi", district: "santa-maria-novella", use: "museum",
    description: "The Renaissance stone palazzo hosting exhibitions, lectures and evening cultural gatherings in its courtyard.",
    affordances: [offer("social", ["social", "leisure"], ["10:00", "23:00"], "ideological"), work(["09:00", "23:00"], "ideological")] },
  { id: "piazza-smn", name: "Piazza Santa Maria Novella", district: "santa-maria-novella", use: "park", outdoor: true,
    description: "The broad square between the basilica and the station loggia, shaded by benches and obelisks.",
    affordances: [offer("social", ["social", "leisure"], ["00:00", "24:00"]), offer("rest", ["energy", "leisure"], ["00:00", "24:00"])] },
  // Santa Croce
  { id: "palazzo-vecchio", name: "Palazzo Vecchio", district: "santa-croce", use: "city-hall",
    description: "The crenelated town hall where municipal clerks sit, records are archived and civic disputes are heard.",
    affordances: [work(day, "governance"), offer("errands", ["errands"], ["09:00", "17:00"], "governance"),
      offer("adjudicate", ["adjudicate", "errands"], ["09:00", "17:00"], "governance")] },
  { id: "uffizi", name: "Galleria degli Uffizi", district: "santa-croce", use: "museum",
    description: "The Vasari wing beside the Arno housing paintings, restoration studios and public galleries.",
    affordances: [offer("leisure", ["leisure", "teach", "social"], ["08:30", "19:00"], "ideological"), work(["08:00", "19:30"], "ideological")] },
  { id: "basilica-santa-croce", name: "Basilica di Santa Croce", district: "santa-croce", use: "temple",
    description: "The Franciscan basilica at the eastern end of the center, tended by conservators and parish volunteers.",
    affordances: [offer("worship", ["worship"], ["09:00", "18:30"], "ideological"),
      offer("social", ["social", "leisure"], ["09:30", "18:30"], "ideological"), work(["08:30", "19:00"], "ideological")] },
  { id: "piazza-signoria", name: "Piazza della Signoria", district: "santa-croce", use: "park", outdoor: true,
    description: "The civic square before Palazzo Vecchio and the Loggia dei Lanzi where Florence gathers day and night.",
    affordances: [offer("social", ["social", "leisure"], ["00:00", "24:00"]), offer("rest", ["energy", "leisure"], ["00:00", "24:00"])] },
  // Santo Spirito
  { id: "ponte-vecchio", name: "Ponte Vecchio", district: "santo-spirito", use: "market",
    description: "The medieval stone bridge lined with goldsmith and artisan shops linking both banks of the Arno.",
    affordances: [offer("store_goods", ["store_goods", "shopping"], ["09:00", "20:00"], "economic"),
      offer("social", ["social", "leisure"], ["08:00", "23:30"], "economic"), work(["08:30", "20:00"], "economic")] },
  { id: "palazzo-pitti", name: "Palazzo Pitti", district: "santo-spirito", use: "museum",
    description: "The grand Oltrarno palace housing royal apartments, galleries and restoration workshops.",
    affordances: [offer("leisure", ["leisure", "teach", "social"], ["08:30", "19:00"], "ideological"), work(["08:00", "19:30"], "ideological")] },
  { id: "bottega-oltrarno", name: "Bottega di Via Maggio", district: "santo-spirito", use: "workshop",
    description: "An Oltrarno artisan workshop crafting woodwork, gilding and leather goods for local households.",
    affordances: [work(["08:00", "18:00"], "economic"), offer("errands", ["errands"], ["09:00", "18:00"], "economic"),
      offer("shopping", ["shopping", "errands"], ["09:30", "18:30"], "economic")] },
  { id: "scuola-oltrarno", name: "Scuola di San Frediano", district: "santo-spirito", use: "school", school: true,
    description: "The neighborhood primary school in the Oltrarno, a short walk from San Frediano and Via Maggio.",
    affordances: [offer("teach", ["school", "teach", "social"], ["08:00", "16:00"], "ideological"), work(["07:30", "17:00"], "ideological")] },
  { id: "piazza-pitti", name: "Piazza dei Pitti", district: "santo-spirito", use: "park", outdoor: true,
    description: "The sloping stone forecourt before Palazzo Pitti where neighbors sit in the sun and meet after work.",
    affordances: [offer("social", ["social", "leisure"], ["00:00", "24:00"]), offer("rest", ["energy", "leisure"], ["00:00", "24:00"])] },
];

/** The place with this id; the tables are written so every lookup lands. */
export function florencePlace(id: string): FlorencePlace {
  const place = florencePlaces.find((candidate) => candidate.id === id);
  if (!place) throw Error("Florence has no place " + id + ".");
  return place;
}
