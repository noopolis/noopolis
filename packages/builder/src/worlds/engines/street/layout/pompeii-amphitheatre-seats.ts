// Where the spectators of the Amphitheatre sit and which way each comes in. The places come from the same rows the bowl
// is drawn with (pompeii-amphitheatre-plan.ts), so a seated body has stone under it and a tread under its feet, and no
// one sits in an aisle, a gate or the mouth of a passage.
// Attested (Mau 1899 ch. XXX pp. 212 to 218): 35 rows in three ranges, the lowest set apart for officials; the lower two
// ranges are reached through the vaulted corridor (crypta) from the north and south entrances, the highest from the
// outside stairs, the terrace and the doors under the boxes. Inferred: how many came, who sat where above the first
// range, women in the topmost rows (the rule of Augustus for Rome). A full day fills about eight places in ten.
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import {
  AMPHITHEATRE_PLAN as P, VOMITORIUM_BAYS, amphitheatreFrame, bayAngles, clipBayForGate, mToU,
  type AmphitheatreFrame, type CaveaTierSpec,
} from "./pompeii-amphitheatre-plan.ts";
import { dressedId, hash01, type Body } from "./pompeii-venue-crowd.ts";

type TierId = CaveaTierSpec["id"];
type Outfits = Parameters<typeof dressedId>[1];

/** The aisles drawn in each range, by bay (pompeii-amphitheatre-cavea.ts), less two above a passage mouth. */
export const IMA_SCALAE: readonly number[] = [6, 12, 18, 24, 38, 52];
export const MEDIA_SCALAE: readonly number[] = [2, 7, 12, 17, 22, 32, 37, 42, 47, 52];
/** The doors under the boxes, each over an aisle of the highest range. */
export const SUMMA_DOORS: readonly number[] = Array.from({ length: 20 }, (_, i) => i * 3 + 1);
/** The honour boxes of the first range, between their low walls: reached from the walk above, not by an aisle. */
export const isBoxBay = (bay: number): boolean => (bay >= 13 && bay <= 16) || (bay >= 43 && bay <= 46);
/** Rows of the middle range the passage mouths cut through. */
export const MOUTH_ROWS = 4;
/** Metres kept clear on each side of a fire basket on the arena wall: nobody sits with their knees in it. */
const BASKET_CLEAR_M = 0.75;
export const isBasketBay = (bay: number): boolean => bay % 6 === 3;
/** Topmost rows of the highest range, where the women sat (inferred). */
const WOMEN_ROWS = 5;

/** Metres of stone one place takes, and the share of places taken on a full day. */
export const PLACE_M = 0.75;
const FILLED: Readonly<Record<TierId, number>> = { ima: 0.95, media: 0.93, summa: 0.91 };

/** Dress and body by rank: officials and citizens below, working men above them, the women in the topmost rows. */
const WEARS: Readonly<Record<string, readonly [Outfits, Body]>> = {
  rank: [["toga"], "man"], freeborn: [["tunica-citizen"], "man"],
  media: [["tunica-citizen", "toga", "tunica-opifex", "worker-cloak"], "man"],
  summa: [["tunica-poor", "tunica-opifex", "tunica-servus", "worker-cloak", "tunica-citizen", "miles-sagum"], "man"],
  women: [["tunica-femina", "stola-palla"], "woman"],
  seller: [["tunica-poor", "tunica-opifex"], "man"],
};

export interface AmphitheatreSeat {
  /** What the place is called; who sits there is `spectatorId`. */
  readonly base: string;
  readonly role: string;
  readonly at: readonly [number, number, number];
  readonly heading: number;
  /** How far the tread for the feet lies under the seat, world units. `at` is the seat itself. */
  readonly step: number;
  /** 0 to 1: when in the filling and the emptying this place has its turn. */
  readonly turn: number;
  readonly tier: TierId;
  readonly row: number;
  readonly bay: number;
  readonly theta: number;
  /** Metres from the arena's edge. */
  readonly radialM: number;
  /** The aisle that leads here, or undefined where the way comes down from the row above the mouths or from the walk. */
  readonly aisle: number | undefined;
  /** The bay whose passage mouth or outer door this place is reached by is the nearest to this one. */
  readonly from: number;
}

const offAisle = (s: Pick<AmphitheatreSeat, "theta" | "from">): number => Math.abs(wrapAngle(s.theta - bayAngles(s.from)[1]));
const wrap = (d: number): number => { const b = P.bays, r = ((d % b) + b) % b; return r > b / 2 ? r - b : r; };
const nearest = (bay: number, list: readonly number[]): number =>
  list.reduce((best, s) => (Math.abs(wrap(s - bay)) < Math.abs(wrap(best - bay)) ? s : best), list[0]!);
const sameSide = (a: number, b: number): boolean => (a < 30) === (b < 30);

/** The aisle of a place, or undefined when only a step down from above reaches it. */
export function aisleOf(tier: TierId, row: number, bay: number): { aisle: number | undefined; from: number } {
  if (tier === "summa") { const door = nearest(bay, SUMMA_DOORS); return { aisle: door, from: door }; }
  if (tier === "ima") {
    if (isBoxBay(bay)) return { aisle: undefined, from: bay };
    const range = bay < 13 ? [6, 12] : bay < 30 ? [18, 24] : bay < 43 ? [38] : [52];
    const aisle = nearest(bay, range);
    return { aisle, from: aisle };
  }
  const aisle = nearest(bay, MEDIA_SCALAE.filter((s) => sameSide(s, bay)));
  if (row >= MOUTH_ROWS) return { aisle, from: aisle };
  const step = Math.sign(wrap(bay - aisle));
  for (let i = aisle; i !== bay; i += step) if (VOMITORIUM_BAYS.has(i)) return { aisle: undefined, from: aisle };
  return { aisle, from: aisle };
}

/** The aisles cut through a range's rows in the drawing. */
const isScala = (tier: TierId, bay: number): boolean =>
  tier === "ima" ? IMA_SCALAE.includes(bay) : tier === "media" ? bay % 5 === 2 : bay % 3 === 1;

/** Unit vector from a point of a ring toward the arena, in the world. */
export function facingArena(f: AmphitheatreFrame, radialM: number, theta: number): number {
  const a = f.ringAt(radialM, theta - 0.01), b = f.ringAt(radialM, theta + 0.01), [x, z] = f.ringAt(radialM, theta);
  let nx = -(b[1] - a[1]), nz = b[0] - a[0];
  if (nx * (f.cx - x) + nz * (f.cz - z) < 0) { nx = -nx; nz = -nz; }
  return Math.atan2(nz, nx);
}

/** The radius a body sits at on a row: at the front of the tread, a little further back over the narrow wall tops. */
export const seatRadial = (tier: CaveaTierSpec, row: number): number =>
  tier.rStartM + row * tier.rowDepthM + (row === 0 && tier.id !== "ima" ? 0.3 : 0.17);

const ids = new WeakMap<AmphitheatreSeat, string>();
/** Who sits here: an id that wears the dress of the place's rank. Searched for when first asked, since there are thousands. */
export function spectatorId(seat: AmphitheatreSeat): string {
  let id = ids.get(seat);
  if (!id) ids.set(seat, (id = dressedId(seat.base, ...WEARS[seat.role]!)));
  return id;
}

const tables = new WeakMap<MapBuilding, readonly AmphitheatreSeat[]>();

/** Every spectator of a full day, built once per building. */
export function amphitheatreSeats(map: CityMap, b: MapBuilding): readonly AmphitheatreSeat[] {
  const hit = tables.get(b);
  if (hit) return hit;
  const f = amphitheatreFrame(map, b), seats: AmphitheatreSeat[] = [];
  /** Places reached by stepping down over the rows from above, and the row they step down from: the lowest fills first. */
  const columns = new Map<string, Omit<AmphitheatreSeat, "turn">[]>();
  for (const tier of P.tiers) for (let row = 0; row < tier.rows; row++) {
    const rIn = tier.rStartM + row * tier.rowDepthM, topM = tier.yStartM + (row + 1) * tier.rowRiseM, r = seatRadial(tier, row);
    const y = f.arenaY + mToU(topM), groups = new Map<string, Omit<AmphitheatreSeat, "turn">[]>();
    for (let bay = 0; bay < P.bays; bay++) {
      if (tier.id === "media" && row < MOUTH_ROWS && VOMITORIUM_BAYS.has(bay)) continue;
      const [raw0, , raw1] = bayAngles(bay), span = clipBayForGate(bay, raw0, raw1, rIn, topM);
      if (!span) continue;
      const width = span[1] - span[0];
      const parts = isScala(tier.id, bay) ? [[span[0], span[0] + width * 0.36], [span[0] + width * 0.64, span[1]]] : [span];
      parts.forEach(([a0 = 0, a1 = 0], part) => {
        const p = f.ringAt(r, a0), q = f.ringAt(r, a1), count = Math.floor((Math.hypot(q[0] - p[0], q[1] - p[1]) / mToU(1)) / PLACE_M);
        for (let k = 0; k < count; k++) {
          const theta = a0 + ((k + 0.5) / count) * (a1 - a0), base = `amphitheatre.${tier.id}.${row}.${bay}.${part}.${k}`;
          // Friends and households sit together: the filling varies from bench to bench.
          const company = 0.4 * hash01(`amphitheatre.company.${tier.id}.${row}.${bay}.${part}.${k >> 2}`) - 0.2;
          if (hash01(base) >= FILLED[tier.id] + company || inGate(r, theta) || (tier.id === "ima" && row === 0 && nearBasket(f, r, theta, bay))) continue;
          const women = tier.id === "summa" && row >= tier.rows - WOMEN_ROWS;
          const role = women ? "women" : tier.id !== "ima" ? tier.id : hash01(base + ".rank") < 0.7 ? "rank" : "freeborn";
          const [x, z] = f.ringAt(r, theta), { aisle, from } = aisleOf(tier.id, row, bay);
          const seat = { base, role, at: [x, y, z] as const, heading: facingArena(f, r, theta) + (hash01(base + ".turn") - 0.5) * 0.3, step: mToU(tier.rowRiseM), tier: tier.id, row, bay, theta, radialM: r, aisle, from };
          const line = `${from}.${Math.sign(wrapAngle(theta - bayAngles(from)[1]))}`;
          const [kept, key] = tier.id === "media" && row <= MOUTH_ROWS && (aisle === undefined || row === MOUTH_ROWS) ? [columns, line] as const : aisle === undefined ? [columns, `box.${bay}`] as const : [groups, line] as const;
          const group = kept.get(key);
          if (group) group.push(seat); else kept.set(key, [seat]);
        }
      });
    }
    // Along a row the place furthest from the aisle fills first and empties last, so nobody climbs over a neighbour.
    for (const group of groups.values()) takeTurns(group, seats, (s) => -offAisle(s));
  }
  for (const group of columns.values()) takeTurns(group, seats, (s) => (s.row === MOUTH_ROWS ? s.row + 4 - offAisle(s) : s.row));
  tables.set(b, seats);
  return seats;
}

/** Hands the places of one line of people their turns, the smallest `order` first. */
function takeTurns(group: Omit<AmphitheatreSeat, "turn">[], seats: AmphitheatreSeat[], order: (s: Omit<AmphitheatreSeat, "turn">) => number): void {
  const draws = group.map((s) => hash01(s.base + ".turn-in")).sort((m, n) => m - n);
  group.sort((m, n) => order(m) - order(n)).forEach((s, i) => seats.push({ ...s, turn: draws[i]! }));
}

export const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

function nearBasket(f: AmphitheatreFrame, r: number, theta: number, bay: number): boolean {
  const [x, z] = f.ringAt(r, theta), [bx, bz] = f.ringAt(r, bayAngles(bay)[1]);
  return isBasketBay(bay) && Math.hypot(x - bx, z - bz) < mToU(BASKET_CLEAR_M);
}

/** On the cheek wall of an arena gate or over its opening. */
function inGate(radialM: number, theta: number): boolean {
  const u = (P.arenaMajorM / 2 + radialM) * Math.cos(theta), v = (P.arenaMinorM / 2 + radialM) * Math.sin(theta);
  return (Math.abs(v) < (radialM > 6 ? 3.9 : 3) && radialM < 10) || (v > 0 && Math.abs(u) < 1.9 && radialM < 7.4);
}
