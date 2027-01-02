import { BufferAttribute, BufferGeometry, Quaternion, Vector3 } from "three";
import { handShapes, updateHands } from "./flat-hand-shapes.ts";
import { loadHeadFile } from "./heads/files-node.ts";
import type { NearResident } from "./library/index.ts";
import { armTwist, seatStep } from "./flat-twist.ts";
import { openPack, readNear, unzip, type NearBody } from "./library/pack.ts";

/** Apply the same position corrections as the dressed body, without a renderer or textures. */
export async function gripMesh(tall: boolean, phone: boolean) {
  const name = tall ? "jumper-beige-home" : "jumper-white-home";
  const bytes = (await loadHeadFile(phone ? name + "-small" : name))!;
  return preparedHands(bytes, tall);
}

async function preparedHands(bytes: Uint8Array, tall: boolean) {
  const body = await readNear(bytes), geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(body.places, 4, true));
  const resident = { rows: { mesh: { geometry } } } as NearResident;
  await handShapes(resident, bytes, tall);
  return (pose: Int16Array) => {
    updateHands(resident, pose);
    return body;
  };
}

export function garmentPose(tall: boolean, data: Int16Array, offsets: Int8Array) {
  const twist = armTwist(tall);
  twist.update(data);
  const { armElbow, armSpan, armHalfTurn, seated } = twist.uniforms;
  const [x, y, z, inv] = armSpan.value, rotation = new Quaternion();
  const sides = [1, -1].map(sign => ({
    elbow: new Vector3(...armElbow.value).multiply(new Vector3(sign, 1, 1)),
    axis: new Vector3(x! * sign, y!, z!).multiplyScalar(inv!),
  }));
  const shift = seated.value * seatStep;
  return (p: Vector3, i: number, bone: number) => {
    p.x += offsets[3 * i]! * shift;
    p.y += offsets[3 * i + 1]! * shift;
    p.z += offsets[3 * i + 2]! * shift;
    if (bone !== 8 && bone !== 32) return;
    const side = bone === 8 ? 0 : 1, { elbow, axis } = sides[side]!;
    const fraction = Math.max(0, Math.min(1, p.sub(elbow).dot(axis) * inv!));
    p.applyQuaternion(rotation.setFromAxisAngle(axis, 2 * (fraction - 1) * armHalfTurn.value[side]!)).add(elbow);
  };
}

export type DressedBody = NearBody & { dress?(data: Int16Array): ReturnType<typeof garmentPose> };
export async function clothesOf(tall: boolean, phone = false): Promise<DressedBody> {
  const name = tall ? "jumper-beige-home" : "jumper-white-home";
  const bytes = (await loadHeadFile(phone ? name + "-small" : name))!;
  const offsets = new Int8Array(await unzip(openPack(bytes).part("seated")));
  const prepare = await preparedHands(bytes, tall), body = prepare(new Int16Array());
  return { ...body, dress(data) {
    prepare(data);
    return garmentPose(tall, data, offsets);
  } };
}
