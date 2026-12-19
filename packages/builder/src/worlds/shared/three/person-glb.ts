// Characters in the noopolis.person-glb.v1 export contract:
// self-contained glTF 2.0 people on the 65-joint MPFB2 skeleton, metres, +Y up, facing +Z, soles at y = 0, with the 52
// ARKit face shapes across the head meshes. Read with stock three.js (GLTFLoader, with the meshopt decoder for the
// builder's packed copies, scripts/pack-person-glb.mjs, and EXT_texture_webp). The loader uses only
// the documented contract. The loader and decoder come in a lazy chunk on the first character asked for.
import type { Object3D } from "three";

export const personGlbContract = "noopolis.person-glb.v1";

/** The 52 ARKit blend shape names the contract's head meshes carry between them. */
export const arkitShapes: readonly string[] = [
  "browDownLeft", "browDownRight", "browInnerUp", "browOuterUpLeft", "browOuterUpRight", "cheekPuff", "cheekSquintLeft",
  "cheekSquintRight", "eyeBlinkLeft", "eyeBlinkRight", "eyeLookDownLeft", "eyeLookDownRight", "eyeLookInLeft", "eyeLookInRight",
  "eyeLookOutLeft", "eyeLookOutRight", "eyeLookUpLeft", "eyeLookUpRight", "eyeSquintLeft", "eyeSquintRight", "eyeWideLeft",
  "eyeWideRight", "jawForward", "jawLeft", "jawOpen", "jawRight", "mouthClose", "mouthDimpleLeft", "mouthDimpleRight",
  "mouthFrownLeft", "mouthFrownRight", "mouthFunnel", "mouthLeft", "mouthLowerDownLeft", "mouthLowerDownRight",
  "mouthPressLeft", "mouthPressRight", "mouthPucker", "mouthRight", "mouthRollLower", "mouthRollUpper", "mouthShrugLower",
  "mouthShrugUpper", "mouthSmileLeft", "mouthSmileRight", "mouthStretchLeft", "mouthStretchRight", "mouthUpperUpLeft",
  "mouthUpperUpRight", "noseSneerLeft", "noseSneerRight", "tongueOut",
];

/** The skeleton's named joints the contract fixes (paired ones per side); the rest are finger links. */
export const personJoints: readonly string[] = ["root", "spine04", "spine02", "spine01", "neck01", "head", "hair", "twist.L", "twist.R",
  ...["clavicle", "upperarm", "lowerarm", "wrist", "thigh", "shin", "foot", "chest", "eye"].flatMap((name) => [name + ".L", name + ".R"])];

/** The head meshes under the `Portrait` group. */
export const portraitMeshes: readonly string[] = ["Skin", "Eyes", "Teeth", "Tongue", "Hair", "Brows", "Lashes"];

/** What the contract's metadata says of a character. */
export interface PersonGlbInfo {
  detail: "close" | "crowd";
  headModel: string;
  kind: "adult" | "child";
  heightM: number;
  name: string;
}

interface Gltf {
  asset?: { version?: string; extras?: Record<string, unknown> };
  buffers?: { uri?: string }[];
  nodes?: { name?: string }[];
  skins?: { joints: number[] }[];
  meshes?: { name?: string; extras?: { targetNames?: string[] } }[];
  scenes?: { extras?: { personRecipe?: { name?: unknown; kind?: unknown; body?: { heightM?: unknown } } } }[];
}

/** The JSON chunk of a binary glTF. */
export function glbJson(bytes: Uint8Array): Gltf {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 20 || data.getUint32(0, true) !== 0x46546c67 || data.getUint32(16, true) !== 0x4e4f534a)
    throw new Error("person GLB: not a binary glTF");
  return JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + data.getUint32(12, true)))) as Gltf;
}

/** Checks a character against the contract and reads its metadata; throws naming the first rule it breaks. */
export function personGlbInfo(doc: Gltf): PersonGlbInfo {
  const fail = (rule: string): never => { throw new Error("person GLB breaks " + personGlbContract + ": " + rule); };
  const extras = doc.asset?.extras ?? {};
  if (doc.asset?.version !== "2.0") fail("asset.version 2.0");
  if (extras["exportContract"] !== personGlbContract) fail("asset.extras.exportContract");
  if (extras["rig"] !== "mpfb2-65") fail("rig mpfb2-65");
  const detail = extras["detail"], headModel = extras["headModel"];
  if (detail !== "close" && detail !== "crowd") fail("detail close or crowd");
  if (typeof headModel !== "string") fail("headModel");
  if (extras["speech"] !== undefined) fail("no speech");
  if (doc.buffers?.some((buffer) => buffer.uri)) fail("one embedded binary, no external files");
  const joints = doc.skins?.[0]?.joints.map((index) => doc.nodes?.[index]?.name) ?? [];
  if (joints.length !== 65) fail("65 skin joints");
  for (const name of personJoints) if (!joints.includes(name)) fail("joint " + name);
  const names = new Set<string>();
  for (const mesh of doc.meshes ?? []) for (const name of mesh.extras?.targetNames ?? []) {
    if (!arkitShapes.includes(name)) fail("ARKit morph names, not " + name);
    names.add(name);
  }
  if (names.size !== arkitShapes.length) fail("all 52 ARKit shapes");
  const recipe = doc.scenes?.[0]?.extras?.personRecipe, height = recipe?.body?.heightM;
  if (!recipe || typeof height !== "number" || !(height > .5 && height < 2.5)) fail("scenes[0].extras.personRecipe with body.heightM");
  return { detail: detail as PersonGlbInfo["detail"], headModel: headModel as string, kind: recipe?.kind === "child" ? "child" : "adult",
    heightM: height as number, name: typeof recipe?.name === "string" ? recipe.name : "" };
}

/** A loaded character: its scene (bones and skinned meshes, cloned for each body that wears it) and metadata. */
export interface PersonCharacter {
  scene: Object3D;
  info: PersonGlbInfo;
}

/** Parses a character's bytes with stock three.js; checks the contract first. Browser only (images decode on the DOM). */
export async function parsePersonGlb(bytes: Uint8Array): Promise<PersonCharacter> {
  const info = personGlbInfo(glbJson(bytes));
  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
    import("three/examples/jsm/loaders/GLTFLoader.js"), import("three/examples/jsm/libs/meshopt_decoder.module.js")]);
  await MeshoptDecoder.ready;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const copy = bytes.slice().buffer;
  const gltf = await loader.parseAsync(copy, "");
  return { scene: gltf.scene, info };
}
