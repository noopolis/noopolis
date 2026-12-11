// People: a person of any age, build, face, hair and dress, drawn from their id (look-person-traits.ts) as a handful
// of shared parts: body, head, hair, hat, beard and what they carry from afar, plus the face and glasses close up.
// A crowd of thousands draws from a few dozen models, each instanced, in each person's own colours.
import type { CityMesh } from "./city-mesh.ts";
import { lookPart as sharedPart, type MeshSink } from "./look-kit.ts";
import { gaitKinds, robotSeatHeight, type BodyGait, type Palette } from "../layout/index.ts";
import { frameKey, frameOf, personOf, seatContact } from "./look-person-traits.ts";
import { drawBody, drawSleeper } from "./look-person-body.ts";
import { restPlaced } from "./look-rest.ts";
import { drawFace, drawGlasses, drawHead } from "./look-person-head.ts";
import { drawBeard, drawHair, drawHat, type Skull } from "./look-person-hair.ts";
import { drawFarBeard, drawFarHair, drawFarHat, farBeard, farHair } from "./look-person-hair-far.ts";
import { drawBag, drawCane, drawScarf, drawUmbrella } from "./look-person-gear.ts";
import { dressPerson } from "./look-person-dress.ts";
import type { WornLook } from "./worn-look.ts";
import { drawCloseBody } from "./look-person-torso.ts";
import { drawCloseFace } from "./look-person-face.ts";
import type { FaceExpression, ProfileLook } from "../../core/index.ts";

export type PersonPose = "standing" | "seated" | "sleeping";

export interface PersonModel {
  // The plain parts, drawn from afar and by the crowd; the first is the body.
  mid: readonly CityMesh[];
  // The parts drawn near, in place of the plain ones.
  readonly near: readonly CityMesh[];
  // The parts drawn closest, with the face apart: one model per expression (look-person-face.ts), none asleep.
  readonly close: readonly CityMesh[];
  // `shut`: the eyes closed mid-blink.
  face(expression: FaceExpression, shut?: boolean): CityMesh | undefined;
  shirt: string;
  palette: Palette;
  scale: number;
}

// Head-level parts never swing as arms or legs; they bob with the body.
const still: BodyGait = [gaitKinds.person, 1];

// Seated people are drawn in steps of height, so a crowd on chairs still shares its parts.
const seatedScale = (scale: number): number => Math.round(scale * 20) / 20;

/** The model of a person by id, in a pose. Seated, the thighs rest on the robot's seat; asleep, the head on its pillow.
 * A worn look (Clothing) dresses the person in its garments instead of their own; a presentation from the profile
 * (live-presentation.ts) settles whether it is drawn as a woman or a man, and its age and appearance. */
export function personModel(id: string, child: boolean, pose: PersonPose, worn?: WornLook, profile?: ProfileLook): PersonModel {
  const own = personOf(id, child, profile), p = worn ? dressPerson(own, worn) : own;
  const f = frameOf(p.build, p.age, p.presents), body = frameKey(p.build, p.age, p.presents), head = p.age === "child" ? "kid" : "adult";
  const walk: BodyGait = [gaitKinds.person, f.tune], seated = pose === "seated", soft = p.presents === "woman" && p.age !== "child";
  // Asleep under a blanket a person is drawn at the robot's size, which the bed is made for.
  const scale = pose === "sleeping" ? 1 : seated ? seatedScale(p.scale) : p.scale;
  const lift = seated ? robotSeatHeight - seatContact(f) * scale : 0;
  const shared = (key: string, gait: BodyGait, draw: (m: MeshSink) => void, smooth: boolean): CityMesh => {
    const mesh = sharedPart(seated ? key + "@" + body + "/" + scale : key, gait, seated ? restPlaced(draw, { scale, dx: 0, dy: lift }) : draw, smooth);
    // Seated, the model sits lifted onto the seat; its idle signals bend it in the standing frame (body-idle-pose.ts).
    if (seated) mesh.idleFrame = [1, 0, lift / scale, 0];
    return mesh;
  };
  const parts = (near: boolean): CityMesh[] => {
    const level = near ? "near" : "mid", lookPart = (key: string, gait: BodyGait, draw: (m: MeshSink) => void): CityMesh => shared(key, gait, draw, near);
    if (pose === "sleeping") return [lookPart(`person/sleep/${body}/${level}`, still, (m) => drawSleeper(m, f, near))];
    const list = [
      lookPart(`person/body/${body}/${p.garment}/${pose}/${level}`, walk, (m) => drawBody(m, f, p.garment, seated, near)),
      lookPart(`person/head/${head}/${p.shape}/${soft ? "f/" : ""}${level}`, still, (m) => drawHead(m, p.age, p.shape, near, undefined, soft)),
    ];
    if (near) list.push(lookPart(`person/face/${head}/${p.eyes}/${p.brows}/${p.nose}/${p.mouth}`, still, (m) => drawFace(m, p.age, p)));
    const { hair, hat, beard, glasses, bag } = p, skull: Skull = { age: p.age, shape: p.shape, soft }, fit = `${head}/${p.shape}${soft ? "/f" : ""}`;
    if (near) {
      // Close by, hair and hats lie over the head's own shape, the hair cut at the hat's band.
      if (hair !== "bald") list.push(lookPart(`person/hair/${fit}/${hair}/${hat}`, still, (m) => drawHair(m, skull, hair, hat)));
      if (hat !== "none") list.push(lookPart(`person/hat/${fit}/${hat}`, still, (m) => drawHat(m, skull, hat)));
      if (beard !== "none") list.push(lookPart(`person/beard/${fit}/${beard}`, still, (m) => drawBeard(m, skull, beard)));
    } else {
      const far = farHair(hair), whiskers = farBeard(beard);
      if (far) list.push(lookPart(`person/hair/${head}/${far}/${level}`, still, (m) => drawFarHair(m, p.age, far)));
      if (hat !== "none") list.push(lookPart(`person/hat/${head}/${hat}/${level}`, still, (m) => drawFarHat(m, p.age, hat)));
      if (whiskers) list.push(lookPart(`person/beard/${whiskers}/${level}`, still, (m) => drawFarBeard(m, p.age, whiskers)));
    }
    if (near && glasses !== "none") list.push(lookPart(`person/glasses/${head}/${glasses}`, still, (m) => drawGlasses(m, p.age, glasses)));
    if (bag !== "none" && !(seated && bag === "backpack"))
      list.push(lookPart(`person/bag/${body}/${bag}/${level}`, walk, (m) => drawBag(m, f, bag, near, seated)));
    if (p.cane && !seated) list.push(lookPart(`person/cane/${body}/${level}`, walk, (m) => drawCane(m, f, near)));
    if (p.scarf) list.push(lookPart(`person/scarf/${body}/${p.garment === "coat"}/${level}`, walk, (m) => drawScarf(m, f, p.garment === "coat", near)));
    const umbrella = worn?.carry === "umbrella-open" ? true : worn?.carry === "umbrella-furled" ? false : undefined;
    if (umbrella !== undefined && !seated)
      list.push(lookPart(`person/umbrella/${body}/${umbrella}/${level}`, umbrella ? still : walk, (m) => drawUmbrella(m, f, umbrella, near)));
    return list;
  };
  // Close up the body and the head are drawn afresh; what is worn on them is the near model's. Both levels are built
  // the first time a body comes that close, so a crowd seen from afar builds neither.
  const closeParts = (near: readonly CityMesh[]): CityMesh[] => pose === "sleeping" ? [...near] : [
    shared(`person/close-body/${body}/${p.garment}/${pose}`, walk, (m) => drawCloseBody(m, f, p.garment, seated, p.age), true),
    shared(`person/close-head/${head}/${p.shape}${soft ? "/f" : ""}`, still, (m) => drawHead(m, p.age, p.shape, true, 24, soft), true),
    // Past the near body, head and face: hair, hat, beard, glasses and what they carry.
    ...near.slice(3),
  ];
  const face = (expression: FaceExpression, shut: boolean): CityMesh =>
    shared(`person/close-face/${head}/${p.presents}/${p.eyes}/${p.brows}/${p.nose}/${p.mouth}/${expression}${shut ? "/shut" : ""}`,
      still, (m) => drawCloseFace(m, p.age, p, expression, shut), true);
  let near: CityMesh[] | undefined, close: CityMesh[] | undefined;
  const faces = new Map<string, CityMesh>();
  return {
    mid: parts(false), shirt: p.shirt, palette: p.palette, scale,
    get near() { return near ??= parts(true); },
    get close() { return close ??= closeParts(this.near); },
    face: (expression, shut = false) => {
      if (pose === "sleeping") return undefined;
      const key = shut ? expression + "/shut" : expression;
      let mesh = faces.get(key);
      if (!mesh) faces.set(key, mesh = face(expression, shut));
      return mesh;
    },
  };
}
