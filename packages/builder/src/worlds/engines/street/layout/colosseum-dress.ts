// What everybody in the Colosseum wears by the place they sit in, and which face goes on which seat. Attested: senators in
// bordered togas at the arena, knights and citizens in white togas above them, dark wool higher up, women under the colonnade
// (Suetonius, Augustus 40 and 44; Calpurnius, Eclogue 7). The shares are ours.
import { finishSteps, type WorkSteps } from "../../../core/index.ts";
import { BAYS, RANKS } from "./colosseum-plan.ts";

export type Dress = "senator" | "knight" | "citizen" | "elder" | "belted" | "worker" | "poor" | "matron" | "dyed" | "dress";
type Shares = readonly (readonly [Dress, number])[];
/** The first rows of the first rank were the knights'. */
export const KNIGHTS = 8;
const SHARES = {
  podium: [["senator", .8], ["knight", .2]], knights: [["knight", .84], ["senator", .08], ["elder", .08]], first: [["citizen", .84], ["elder", .1], ["belted", .06]],
  second: [["citizen", .56], ["elder", .14], ["belted", .18], ["worker", .12]], third: [["poor", .42], ["worker", .28], ["elder", .18], ["citizen", .12]],
  wood: [["matron", .2], ["dyed", .26], ["dress", .36], ["poor", .1], ["worker", .08]],
} as const satisfies Record<string, Shares>;

export const dressOf = (rank: string, row: number, roll: number): Dress => {
  const shares: Shares = rank === "box" ? SHARES.podium : rank === "first" && row < KNIGHTS ? SHARES.knights : SHARES[rank as keyof typeof SHARES];
  return (shares.find(([, share]) => (roll -= share) < 0) ?? shares[0]!)[0];
};

export interface Face { readonly head: number; readonly tint: number }
interface Placed<D> { readonly rank: string; readonly row: number; readonly bay: number; readonly at: readonly [number, number, number]; readonly dress: D }
/** Nobody has the face of somebody nearer than this, metres. */
export const APART = 5;

/** A head and its colours for every seat. `heads`: how many heads go with a dress, and the group that shares them; `tints`: how
 *  many colours of hair and skin a head comes in. The same head in the same colours never sits within `APART`, and among
 *  the heads left the one farthest off is taken. `unit`: metres to a world unit; `order` and `bays`: the ranks from the arena up, and into how many parts the ring is cut. */
export function facesOf<D = Dress>(...args: Parameters<typeof faceSteps<D>>): Face[] {
  return finishSteps(faceSteps(...args));
}

export function* faceSteps<D = Dress>(seats: readonly Placed<D>[], heads: (dress: D) => { readonly group: string; readonly count: number }, tints: number, unit: number,
  order: readonly string[] = RANKS.map(({ id }) => id), bays = BAYS): WorkSteps<Face[]> {
  // Who sits near: the places of the same rank and the ones above and below it, by bay.
  const cells = new Map<number, number[]>(), faces: Face[] = [], groups: string[] = [];
  const cell = (rank: string, bay: number): number => order.indexOf(rank) * bays + (bay + bays) % bays;
  const near = new Float32Array(64), used = new Uint32Array(64), far = (APART / unit) ** 2;
  for (let i = 0; i < seats.length; i++) {
    if (i && i % 64 === 0) yield;
    const seat = seats[i]!, { group, count } = heads(seat.dress), level = Math.max(0, order.indexOf(seat.rank));
    groups.push(group);
    near.fill(Infinity); used.fill(0);
    for (let rank = Math.max(0, level - 1); rank <= Math.min(order.length - 1, level + 1); rank++) for (let bay = seat.bay - 3; bay <= seat.bay + 3; bay++) for (const j of cells.get(cell(order[rank]!, bay)) ?? []) {
      if (groups[j] !== group) continue;
      const other = seats[j]!.at, d = (other[0] - seat.at[0]) ** 2 + (other[1] - seat.at[1]) ** 2 + (other[2] - seat.at[2]) ** 2;
      if (d >= far) continue;
      const { head, tint } = faces[j]!;
      used[head]! |= 1 << tint; near[head] = Math.min(near[head]!, d);
    }
    // From a place of its own in the list, so the heads do not follow each other in one order.
    const from = (Math.imul(i, 0x9e3779b1) >>> 0) % count;
    const every = 2 ** tints - 1, free = (h: number): boolean => used[h] !== every;
    let head = from;
    for (let k = 1; k < count; k++) { const h = (from + k) % count; if (free(h) && (!free(head) || near[h]! > near[head]!)) head = h; }
    let tint = (Math.imul(i + 7, 0x85ebca6b) >>> 8) % tints;
    for (let k = 0; k < tints && used[head]! >>> tint & 1; k++) tint = (tint + 1) % tints;
    faces.push({ head, tint });
    const at = cell(order[level]!, seat.bay), list = cells.get(at);
    if (list) list.push(i); else cells.set(at, [i]);
  }
  return faces;
}
