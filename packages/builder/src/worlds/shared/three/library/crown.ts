// Where the name of somebody the library draws stands: over the top of their head as the motion shows it now.
import { pedalAngle } from "./pedals.ts";
import type { Point, SceneCamera } from "../../layout/index.ts";
import { Choices } from "./choice.ts";
import { clipOf, showClip, type Shown } from "./figure.ts";
import type { Figure } from "./frame.ts";
import { BONES, FRAMES_ACROSS, MOTION_WIDTH, type LibraryPerson, type PeopleData } from "./pack.ts";

/** How far the back of a head shows over its top for an eye straight above, metres. */
const BEHIND = .12;

interface Top { at: Point; bone: number }
const tops = new WeakMap<LibraryPerson, Top>();

/** The middle of the highest three centimetres of a body at rest, and the bone it moves with. */
function topOf(person: LibraryPerson, { shape, span: [low, reach] }: PeopleData): Top {
  let top = tops.get(person);
  if (!top) {
    const [first, count] = person.levels[1], place = (i: number): [number, number, number] => {
      const a = shape[(first + i) * 8]!, b = shape[(first + i) * 8 + 1]!;
      return [(a & 65535) / 65535 * reach + low, (a >>> 16) / 65535 * reach + low, (b & 65535) / 65535 * reach + low];
    };
    let high = 0;
    for (let i = 1; i < count; i++) if (place(i)[1] > place(high)[1]) high = i;
    const y = place(high)[1];
    let x = 0, z = 0, n = 0;
    for (let i = 0; i < count; i++) { const p = place(i); if (p[1] > y - .03) { x += p[0]; z += p[2]; n++; } }
    const bones = shape[(first + high) * 8 + 3]!, weights = shape[(first + high) * 8 + 4]!;
    let most = 0;
    for (let k = 1; k < 4; k++) if ((weights >>> 8 * k & 255) > (weights >>> 8 * most & 255)) most = k;
    tops.set(person, top = { at: [x / n, y, z / n], bone: bones >>> 8 * most & 255 });
  }
  return top;
}

/** Finds the tops of everybody's heads while the page still has their shapes. */
export function findTops(data: PeopleData): void { for (const person of data.persons) topOf(person, data); }

/** A place that moves with a bone, in a frame of a motion, metres in the body's own frame (Z ahead, X to their left). */
function posed({ motion }: PeopleData, frame: number, bone: number, [x = 0, y = 0, z = 0]: Point): [number, number, number] {
  const at = Math.floor(frame / FRAMES_ACROSS) * MOTION_WIDTH * 4 + (frame % FRAMES_ACROSS) * BONES * 8 + bone * 8;
  const q = (i: number): number => motion[at + i]! / 32767, a = q(0), b = q(1), c = q(2), w = q(3);
  const u = b * z - c * y + w * x, v = c * x - a * z + w * y, s = a * y - b * x + w * z;
  return [x + 2 * (b * s - c * v) + q(4) * 4, y + 2 * (c * u - a * s) + q(5) * 4, z + 2 * (a * v - b * u) + q(6) * 4];
}

const choices = new Choices();
const shown: Shown = { a: 0, b: 0, mix: 0, hand: undefined, back: undefined };

/** The top of a figure's head in the world at `seconds`, moved up the screen by what shows of it over that. */
export function figureCrown(f: Figure, data: PeopleData, seconds: number, camera: Pick<SceneCamera, "down">): Point {
  const choice = choices.of(f, data.persons), { person, size } = choice, k = f.unit * size;
  showClip(clipOf(choice, f.act), choice, seconds, f.stride / k, shown, pedalAngle(f));
  const { at, bone } = topOf(person, data), p = posed(data, shown.a, bone, at), q = posed(data, shown.b, bone, at);
  const [x, y, z] = [0, 1, 2].map((i) => (p[i]! + (q[i]! - p[i]!) * shown.mix) * k) as [number, number, number];
  const [dx, dy, dz] = camera.down, lift = BEHIND * k * Math.min(1, Math.hypot(dx, dz));
  return [f.x + x * f.across + z * f.ahead - dx * lift, f.y + y - dy * lift, f.z - x * f.ahead + z * f.across - dz * lift];
}
