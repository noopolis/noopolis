// People: a person of any age, build, face, hair and dress, drawn from their id (look-person-traits.ts) as a handful
// of shared parts: body, head, hair, hat, beard and what they carry from afar, plus the face and glasses close up.
// A crowd of thousands draws from a few dozen models, each instanced, in each person's own colours.
import type { CityMesh } from "./city-mesh.ts";
import { lookPart as sharedPart, type MeshSink } from "./look-kit.ts";
import { gaitKinds, robotSeatHeight, type BodyGait, type Palette } from "../layout/index.ts";
import { frameKey, frameOf, personOf, seatContact } from "./look-person-traits.ts";
import { drawBody, drawSleeper } from "./look-person-body.ts";
import { restPlaced } from "./look-rest.ts";
import { drawBeard, drawFace, drawGlasses, drawHair, drawHat, drawHead } from "./look-person-head.ts";
import { drawBag, drawCane, drawScarf, drawUmbrella } from "./look-person-gear.ts";
import { dressPerson } from "./look-person-dress.ts";
import type { WornLook } from "./worn-look.ts";

export type PersonPose = "standing" | "seated" | "sleeping";

export interface PersonModel {
  // The plain parts, drawn from afar and by the crowd; the first is the body.
  mid: readonly CityMesh[];
  // The parts drawn close up, in place of the plain ones.
  near: readonly CityMesh[];
  shirt: string;
  palette: Palette;
  scale: number;
}

// Head-level parts never swing as arms or legs; they bob with the body.
const still: BodyGait = [gaitKinds.person, 1];

// Seated people are drawn in steps of height, so a crowd on chairs still shares its parts.
const seatedScale = (scale: number): number => Math.round(scale * 20) / 20;

/** The model of a person by id, in a pose. Seated, the thighs rest on the robot's seat; asleep, the head on its pillow.
 * A worn look (Clothing) dresses the person in its garments instead of their own. */
export function personModel(id: string, child: boolean, pose: PersonPose, worn?: WornLook): PersonModel {
  const own = personOf(id, child), p = worn ? dressPerson(own, worn) : own, f = frameOf(p.build, p.age), body = frameKey(p.build, p.age), head = p.age === "child" ? "kid" : "adult";
  const walk: BodyGait = [gaitKinds.person, f.tune], seated = pose === "seated";
  // Asleep under a blanket a person is drawn at the robot's size, which the bed is made for.
  const scale = pose === "sleeping" ? 1 : seated ? seatedScale(p.scale) : p.scale;
  const lift = seated ? robotSeatHeight - seatContact(f) * scale : 0;
  const lookPart = (key: string, gait: BodyGait, draw: (m: MeshSink) => void): CityMesh =>
    sharedPart(seated ? key + "@" + body + "/" + scale : key, gait, seated ? restPlaced(draw, { scale, dx: 0, dy: lift }) : draw);
  const parts = (near: boolean): CityMesh[] => {
    const level = near ? "near" : "mid";
    if (pose === "sleeping") return [lookPart(`person/sleep/${body}/${level}`, still, (m) => drawSleeper(m, f, near))];
    const list = [
      lookPart(`person/body/${body}/${p.garment}/${pose}/${level}`, walk, (m) => drawBody(m, f, p.garment, seated, near)),
      lookPart(`person/head/${head}/${p.shape}/${level}`, still, (m) => drawHead(m, p.age, p.shape, near)),
    ];
    if (near) list.push(lookPart(`person/face/${head}/${p.eyes}/${p.brows}/${p.nose}/${p.mouth}`, still, (m) => drawFace(m, p.age, p)));
    const { hair, hat, beard, glasses, bag } = p;
    if (hair !== "bald") list.push(lookPart(`person/hair/${head}/${hair}/${level}`, still, (m) => drawHair(m, p.age, hair, near)));
    if (hat !== "none") list.push(lookPart(`person/hat/${head}/${hat}/${level}`, still, (m) => drawHat(m, p.age, hat, near)));
    if (beard !== "none") list.push(lookPart(`person/beard/${beard}/${level}`, still, (m) => drawBeard(m, p.age, beard, near)));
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
  return { mid: parts(false), near: parts(true), shirt: p.shirt, palette: p.palette, scale };
}
