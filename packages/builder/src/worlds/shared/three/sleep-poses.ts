import { liveNoise, smooth } from "../../core/index.ts";
import type { BedMotion, OpenFlat } from "../layout/index.ts";
import type { HomeResident } from "./library/split.ts";

// Angles from the mattress, lengths as fractions of the corresponding limb.
// Side, back and front weights are time in bed, normalised over these three groups.
export const sleepPoses = {
  curled: { weight: 23, roll: 1.48, face: 1.47, thigh: 1.08, shin: -.62, reach: .52 },
  side: { weight: 16, roll: 1.45, face: 1.29, thigh: .23, shin: -.16, reach: .12 },
  reaching: { weight: 15.1, roll: 1.51, face: 1.33, thigh: .44, shin: -.27, reach: .77 },
  stomach: { weight: 7.3, roll: 2.98, face: 1.79, thigh: .68, shin: -.45, reach: .60 },
  raised: { weight: 12, roll: .06, face: .36, thigh: .14, shin: -.09, reach: .63 },
  back: { weight: 25.5, roll: .03, face: .24, thigh: .12, shin: -.08, reach: .14 },
} as const;

export type Position = keyof typeof sleepPoses;
export type Contact = "spoon" | "shoulder" | "facing" | "backs" | "apart";
export interface Hold { pose: Position; direction: number; contact: Contact; behind: boolean }
export interface Support { x: number; z: number; height: number; low: number }
export interface Night {
  supports?: Support[];
  from: Hold;
  to: Hold;
  phase: number;
  side: number;
  lane: number;
  size: number;
  other: number;
  strength: number;
}

const entries = Object.entries(sleepPoses) as [Position, typeof sleepPoses[Position]][];
const together = ["spoon", "shoulder", "facing", "backs"] as const;
function pick(u: number): Position {
  let draw = u * 98.9;
  for (const [pose, p] of entries) if ((draw -= p.weight) < 0) return pose;
  return "back";
}

export function sleepingPair(a: string, b: string): string {
  return a < b ? a + "/" + b : b + "/" + a;
}

// The same night crosses midnight. Every half hour has one change, with jitter
// inside the slot. Neither the last drawn frame nor the order of the berths matters.
export function nightAt(seed: string, id: string, minute: number, side: number, mate?: string) {
  const who = mate ? sleepingPair(id, mate) : id;
  const night = Math.floor((minute + 720) / 1440), clock = minute - night * 1440;
  const noise = (n: number, part: string) => liveNoise(seed, who, night, "/", n, part);
  const slot = Math.floor(clock / 30), start = slot * 30 + 4 + 22 * noise(slot, "start");
  const phase = Math.max(0, Math.min(1, (clock - start) * 60 / (11 + noise(slot, "duration") * 7)));
  const favourite = pick(liveNoise(seed, id, "favourite"));
  const hold = (n: number): Hold => {
    const near = 1 - smooth(-120, 45, n * 30) + .43 * smooth(245, 375, n * 30);
    const contact = mate && noise(n, "near") < Math.max(.075, near)
      ? together[(Math.floor(noise(0, "pair") * 4) + n + 24) % 4]! : "apart";
    const direction = ((n & 1) === 0) === (liveNoise(seed, id, "flank") < .5) ? 1 : -1;
    const behind = side === (noise(n, "arms") < .5 ? 1 : -1);
    switch (contact) {
      case "spoon": return { pose: "curled", direction: behind ? -side : side, contact, behind };
      case "shoulder": return { pose: behind ? "back" : "side", direction: -side, contact, behind };
      case "facing": return { pose: "reaching", direction: -side, contact, behind };
      case "backs": return { pose: "side", direction: side, contact, behind };
      default: {
        const pose = noise(n, "habit" + id) < .28 ? favourite : pick(noise(n, "pick" + id));
        return { pose, direction, contact, behind: false };
      }
    }
  };
  const n = phase === 0 ? slot - 1 : slot, to = hold(n);
  return { from: phase === 0 || phase === 1 ? to : hold(n - 1), to, phase: phase || 1 };
}

export interface SleeperMotion extends BedMotion { night?: Night }

export function settleSleepers(flat: OpenFlat, people: Map<string, SleeperMotion>, metre: number,
  roster?: ReadonlyMap<string, HomeResident>): void {
  if (!flat.night) return;
  const { minute, seed, partners } = flat.night;
  const size = (id: string) => roster?.get(id)?.choice.size ?? 1;
  for (const { plan } of flat.beds) {
    for (const { id, cover } of plan.berths) {
      const sleep = people.get(id);
      if (!sleep || sleep.exit >= .23) continue;
      const side = Math.sign(cover.offset) || 1;
      const partner = partners.get(id);
      const mate = partner && plan.berths.length === 2 && plan.berths.some(b => b.id === partner)
        && !roster?.get(id)?.child && !roster?.get(partner)?.child && people.has(partner) ? partner : undefined;
      const state = nightAt(seed, id, minute, side, mate);
      const exit = Math.max(sleep.exit, mate ? people.get(mate)!.exit : 0);
      const night: Night = { ...state, side, size: size(id), other: mate ? size(mate) : 1,
        lane: cover.offset / metre, strength: 1 - smooth(0, .23, exit) };
      people.set(id, { ...sleep, night });
    }
  }
}

// A shared contact in metres, relative to the pillow centre. The two palm
// ends stop a millimetre either side of the centre line, regardless of build.
export function facingHand(side: number, reach: number) {
  return { x: side * (reach + .0023), y: .248, z: .222 };
}

export const mixSleep = (a: number, b: number, k: number): number => a + (b - a) * k;

export function alignment(n: Night) {
  const { from, to, phase, side, lane, size, other } = n;
  const a = sleepPoses[from.pose], b = sleepPoses[to.pose];
  const head = smooth(0, .54, phase), shoulder = smooth(.11, .68, phase);
  const hip = smooth(.22, .82, phase), knee = smooth(.36, 1, phase);
  const angle = (x: number, y: number, k: number) => mixSleep(x * from.direction, y * to.direction, k);
  const roll = angle(a.roll, b.roll, hip), chest = angle(a.roll, b.roll, shoulder);
  const face = angle(a.face, b.face, head);
  const distance = (h: Hold) => {
    const scale = (size + other) / 2;
    switch (h.contact) {
      case "spoon": return side * .219 * scale;
      case "shoulder": return side * .236 * scale;
      case "backs": return side * .132 * scale;
      case "facing": return side * .267 * scale;
      default: return lane;
    }
  };
  // Separate first and come back together after the knees have cleared.
  const x = mixSleep(mixSleep(distance(from), lane, smooth(0, .23, phase)), distance(to), smooth(.77, 1, phase));
  const strength = (kind: Contact, behind?: boolean) => {
    const match = (h: Hold) => h.contact === kind && (behind === undefined || h.behind === behind) ? 1 : 0;
    return match(from) * (1 - smooth(0, .37, phase)) + match(to) * smooth(.59, 1, phase);
  };
  const lean = strength("shoulder", false), spoon = strength("spoon");
  const z = .167 * lean + (.081 + .63 * (other - size)) * (spoon - strength("spoon", true));
  const skull = x - side * (.186 * lean - .018 * strength("backs"));
  const limb = (h: Hold, i: number) => {
    const p = sleepPoses[h.pose], front = h.pose === "stomach", raised = h.pose === "raised";
    const bend = front && i !== h.direction ? .15 : h.contact === "spoon" ? .62 : h.contact === "facing" ? .33 : h.contact === "shoulder" ? .23 : 1;
    return { thigh: p.thigh * bend * h.direction, shin: p.shin * bend * h.direction,
      reach: (front && i === h.direction ? .11 : p.reach) * h.direction,
      high: front && i === -h.direction ? -1 : +(raised && h.direction === i) };
  };
  return { x, z, skull, lean, roll, chest, face, strength, shoulder, hip, head, knee,
    limb(i: number) {
      const start = limb(from, i), end = limb(to, i);
      return { thigh: mixSleep(start.thigh, end.thigh, knee), shin: mixSleep(start.shin, end.shin, knee),
        reach: mixSleep(start.reach, end.reach, shoulder), high: mixSleep(start.high, end.high, shoulder) };
    } };
}
