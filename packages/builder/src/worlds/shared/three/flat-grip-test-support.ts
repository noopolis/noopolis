import { BufferAttribute, BufferGeometry } from "three";
import { handShapes, updateHands } from "./flat-hand-shapes.ts";
import { loadHeadFile } from "./heads/files-node.ts";
import type { NearResident } from "./library/index.ts";
import { readNear } from "./library/pack.ts";

/** Apply the same position corrections as the dressed body, without a renderer or textures. */
export async function gripMesh(tall: boolean, phone: boolean) {
  const name = tall ? "jumper-beige-home" : "jumper-white-home";
  const bytes = (await loadHeadFile(phone ? name + "-small" : name))!;
  const body = await readNear(bytes), geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(body.places, 4, true));
  const resident = { rows: { mesh: { geometry } } } as NearResident;
  await handShapes(resident, bytes, tall);
  return (pose: Int16Array) => {
    updateHands(resident, pose);
    return body;
  };
}
