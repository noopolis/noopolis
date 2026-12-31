// The players of a theatre in a dressed body of the period: slaves of the play in a short bright tunic, masters in a tunic
// and a mantle, all with the painted mask of a comedy before the face, on wooden soles, and with the wide gestures that
// reach the last row. Who speaks moves his hands; the others listen and turn to him.
import { armsOf, headsFor, POSE, puppetOf, romanOf, TINTS, type Choice, type Figure } from "../../../shared/three/index.ts";
import { hash01 } from "../layout/pompeii-venue-crowd.ts";

type P = readonly [x: number, y: number, z: number];
const MASK = 6, AT_HEAD: P = [0, 0, 0], LONG = 5.2;
/** How high the wooden soles are that come with the mask, metres. */
export const SOLE = .055;
const arms = armsOf(MASK), players = new Map<string, { readonly wears: Choice; readonly draped: boolean; readonly pose: Float32Array; readonly borne: Float32Array }>();
const UPRIGHT = [0, 0, 0, 1] as const;
/** Where a hand of a speaker goes, one place after the other: open to the house, to the breast, raised, low and wide. */
const GESTURES: readonly P[] = [[.46, 1.30, .36], [.20, 1.22, .30], [.40, 1.66, .26], [.50, 1.06, .28]];
/** Under a mantle the elbow stays near the body, or the cloth would spread like a wing. */
const DRAPED: readonly P[] = [[.30, 1.13, .34], [.10, 1.17, .32], [.24, 1.27, .33], [.34, 1.02, .28]];

/** Whether an id is one of the players. */
export const isPlayer = (id: string): boolean => id.startsWith("theatre.actor.");

/** Gives a player his costume, mask and gesture of this second. */
export function plays(f: Figure, seconds: number): void {
  let one = players.get(f.id);
  if (!one) { // A mantle is of one colour, its edge too.
    const role = hash01(f.id, 3) < .5 ? "player" : "pallium"; players.set(f.id, one = { wears: romanOf(role, Math.floor(hash01(f.id, 4) * headsFor(role).count), Math.floor(hash01(f.id, 5) * TINTS / 2), [hash01(f.id, 6), hash01(f.id, role === "pallium" ? 6 : 7), hash01(f.id, 8), hash01(f.id, 9)]), draped: role === "pallium", pose: new Float32Array(POSE), borne: new Float32Array(POSE) });
  }
  const body = puppetOf(one.wears.person);
  if (!body) return;
  const n = Math.floor(hash01(f.id, 11) * 7), t = seconds + n, speaks = f.act === "talk";
  body.take("stand", t);
  if (speaks) {
    const spell = Math.floor(t / LONG), into = Math.min(1, (t / LONG - spell) * LONG / .9), k = into * into * (3 - 2 * into), beat = Math.sin(t * 2.1) * .03, ways = one.draped ? DRAPED : GESTURES;
    const hand = (side: 1 | -1, shift: number): P => { const from = ways[(spell * 3 + n + shift) % 4]!, to = ways[((spell + 1) * 3 + n + shift) % 4]!; return [(from[0] + (to[0] - from[0]) * k) * side, from[1] + (to[1] - from[1]) * k + beat, from[2] + (to[2] - from[2]) * k]; };
    body.bend(.05 + beat, 0, Math.sin(t * .5) * .18); body.look(-.08, Math.sin(t * .5) * .3);
    body.reach("right", hand(-1, 0), one.draped ? [-.25, -1, -.3] : [-.8, -1, -.4]); if (!one.draped) body.reach("left", hand(1, 2), [.8, -1, -.4]);
  } else if (one.draped) body.look(.03, Math.sin(t * .23) * .5); // the left arm carries the mantle, the right one rests in it
  else {
    // One arm lies across the body, as a cloak is held; the head turns to whoever speaks.
    body.look(.03, Math.sin(t * .23) * .5); body.reach(n % 2 ? "left" : "right", [n % 2 ? .06 : -.06, 1.16, .25], [n % 2 ? 1 : -1, -.8, 0]);
  }
  body.whole(UPRIGHT, [0, SOLE, 0]);
  one.pose.set(body.pose); one.borne.set(body.pose);
  body.crown(one.borne, 0, AT_HEAD); body.soles(one.borne);
  f.wears = one.wears; f.act = "stand"; f.pose = one.pose; f.bears = { wears: arms, pose: one.borne };
}
