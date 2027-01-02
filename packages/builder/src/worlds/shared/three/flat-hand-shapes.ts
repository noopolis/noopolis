// Small wrist-local offsets from the library's pose shapes. Only a change of
// grip writes a vertex buffer. Reflected hands share the same compressed bank.
import { BufferAttribute, type IUniform } from "three";
import type { NearResident } from "./library/index.ts";
import { openPack, unzip } from "./library/pack.ts";
import { selectedHand } from "./flat-hand.ts";
import { handData } from "./flat-hand-data.ts";
import type { JointTurns } from "./flat-fingers.ts";

type Location = ArrayLike<number>;
type Update = (dst: Int16Array, at?: Location, size?: number) => void;
const updates = new WeakMap<NearResident, Update>();
export const updateHands = (body: NearResident, ...args: Parameters<Update>) => updates.get(body)?.(...args);

// One draw and one index buffer. Slide the range across [far hands, body, near hands].
// Phones already use the small mesh at every distance.
async function levels(body: NearResident, bytes: Uint8Array, eye?: IUniform) {
  const { list, part } = openPack(bytes);
  if (!list.farHands || !eye) return;
  const g = body.rows.mesh.geometry, near = g.getIndex()!;
  const far = new Uint16Array(await unzip(part("farHands")));
  const first = g.getAttribute("position").count - 2 * Number(list.handSize);
  const all = new Uint16Array(far.length + near.count);
  for (let i = 0; i < far.length; i++) all[i] = first + far[i]!;
  all.set(near.array, far.length);
  g.setIndex(new BufferAttribute(all, 1));
  g.groups[0]!.count = all.length;
  g.setDrawRange(far.length, near.count);
  let distant = false;
  return (at: Location, size: number) => {
    const v = eye.value as Location;
    const distance = Math.hypot(v[0]! - at[0]!, v[1]! - at[1]! - size, v[2]! - at[2]!);
    const next = distance > size * (distant ? 2.8 : 3.2);
    if (next === distant) return;
    distant = next;
    if (distant) g.setDrawRange(0, far.length + Number(list.handStart));
    else g.setDrawRange(far.length, near.count);
  };
}

export async function handShapes(body: NearResident, bytes: Uint8Array, tall: boolean, eye?: IUniform): Promise<void> {
  const select = await levels(body, bytes, eye);
  const { list, part } = openPack(bytes);
  if (!list.handShapes) return;
  const count = Number(list.handSize), keys = list.handKeys as string[];
  const steps = new Int8Array(await unzip(part("handShapes")));
  const data = handData(tall), stride = count * 3;
  const ids = new Map<JointTurns, number>();
  for (const [k, q] of Object.entries(data.neutral)) ids.set(q, keys.indexOf(k));
  for (const [k, contact] of Object.entries(data.contacts)) ids.set(contact.fingers, keys.indexOf(k));
  const attr = body.rows.mesh.geometry.getAttribute("position") as BufferAttribute;
  if (steps.length !== stride * keys.length || count < 1 || 2 * count > attr.count || [...ids.values()].some(index => index < 0)) {
    throw new Error("Invalid hand shape bank");
  }
  const positions = attr.array, first = (attr.count - 2 * count) * 4;
  const bind = positions.slice(first), scale = Number(list.handStep) * 65535 / (list.span as number[])[1]!;
  const relaxed = keys.indexOf("rest");
  function side(sign: number, start: number) {
    let last = -1, previous = -1;
    return (dst: Int16Array) => {
      const selection = selectedHand(dst, sign);
      const key = selection && ids.get(selection.fingers);
      const index = key === undefined || key < 0 ? relaxed : key, weight = selection?.weight ?? 1;
      if (index === last && weight === previous) return;
      last = index;
      previous = weight;
      for (let i = 0; i < count; i++) {
        for (let c = 0; c < 3; c++) {
          const k = start + i * 4 + c, j = i * 3 + c;
          const shift = steps[index * stride + j]! * weight + steps[relaxed * stride + j]! * (1 - weight);
          positions[first + k] = bind[k]! + Math.round(shift * (c ? scale : -sign * scale));
        }
      }
      attr.addUpdateRange(first + start, count * 4);
      attr.needsUpdate = true;
    };
  }
  const right = side(-1, 0), left = side(1, count * 4);
  updates.set(body, (dst, at, size) => {
    if (at && size) select?.(at, size);
    right(dst);
    left(dst);
  });
}
