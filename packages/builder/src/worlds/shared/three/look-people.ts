// People: a person of any age, build, face, hair and dress, drawn from their id (look-person-traits.ts) as a handful
// of shared parts: body, head, hair, hat, beard and what they carry from afar, plus the face and glasses close up.
// A crowd of thousands draws from a few dozen models, each instanced, in each person's own colours.
import type { CityMesh } from "./city-mesh.ts";
import { heldMemo, lookPart as sharedPart, type MeshSink } from "./look-kit.ts";
import { bone, gaitKinds, hasInteriorKit, restSkeleton, robotSeatHeight, screenPictureKey, type BodyGait, type MeshSkin, type Palette, type PhoneScreen,
  type Prop } from "../layout/index.ts";
import { phonePicture } from "./phone-picture.ts";
import { drawProp, kitProp, propBone } from "./look-person-props.ts";
import { frameKey, frameOf, personOf, seatContact, type PersonPose } from "./look-person-traits.ts";
import { drawBody, drawSleeper } from "./look-person-body.ts";
import { remapped, restPlaced } from "./look-rest.ts";
import { drawFace, drawGlasses, drawHead } from "./look-person-head.ts";
import { drawBeard, drawHair, drawHat, type Skull } from "./look-person-hair.ts";
import { drawFarBeard, drawFarHair, drawFarHat, farBeard, farHair } from "./look-person-hair-far.ts";
import { drawApron, drawBag, drawCane, drawScarf, drawUmbrella } from "./look-person-gear.ts";
import { drawPutBy, drawTray } from "./look-person-tray.ts";
import { dressPerson } from "./look-person-dress.ts";
import { drawPersonPeriodBody, drawPersonPeriodHead, hasPersonPeriodHead } from "./look-person-period.ts";
import type { WornLook } from "./worn-look.ts";
import { drawCloseBody } from "./look-person-torso.ts";
import { drawCloseFace } from "./look-person-face.ts";
import type { FaceExpression, ProfileLook } from "../../core/index.ts";
import type { Point } from "../layout/index.ts";
import { authoredPerson, type AuthoredPerson } from "./look-authored-person.ts";
import { authoredFrame, peopleFile, type PersonFrame } from "./look-authored-skin.ts";
import { periodCloth } from "./look-person-period-cloth.ts";
import type { Carry } from "./people-motion.ts";
import { finishPerson } from "./person-surface.ts";

export type { PersonPose };

export interface PersonModel {
  // The closest body's skeleton and what it carries, known without building a mesh.
  readonly frame: PersonFrame;
  readonly carry: Carry | undefined;
  // The plain parts, drawn from afar and by the crowd; the first is the body.
  mid: readonly CityMesh[];
  // The parts drawn near, in place of the plain ones.
  readonly near: readonly CityMesh[];
  // The parts drawn closest, with the face apart: one model per expression (look-person-face.ts), none asleep.
  readonly close: readonly CityMesh[];
  // `shut`: the eyes closed mid-blink.
  face(expression: FaceExpression, shut?: boolean): CityMesh | undefined;
  // What the person uses at rest, skinned to the bone that carries it (look-person-props.ts); a phone shows `screen`.
  prop(prop: Prop, screen?: PhoneScreen): CityMesh;
  shirt: string;
  palette: Palette;
  scale: number;
}

// Head-level parts never swing as arms or legs; they bob with the body.
const still: BodyGait = [gaitKinds.person, 1];

// A real head is an eighth of an adult's height and a sixth of a young child's. The head parts are drawn about the
// neck (0.01, 0.8) at this fraction of the frame's head: close up true to life, from afar a little larger to read.
export const headScale = (child: boolean, near: boolean): number => child ? (near ? .82 : .92) : near ? .75 : .88;
const headSized = (draw: (m: MeshSink) => void, k: number): ((m: MeshSink) => void) =>
  remapped(draw, ([x = 0, y = 0, z = 0]) => [.01 + (x - .01) * k, .8 + (y - .8) * k, z * k]);

// Seated people are drawn in steps of height, so a crowd on chairs still shares its parts.
// A person's near and close parts, built when first drawn and held by the look cache (look-kit.ts heldMemo), which lets
// them go when close-up bodies outgrow it.
interface Detail { near?: CityMesh[]; close?: CityMesh[]; artNear?: AuthoredPerson | undefined; artClose?: AuthoredPerson | undefined; faces: Map<string, CityMesh>; meshes(): Iterable<CityMesh> }

const seatedScale = (scale: number): number => Math.round(scale * 20) / 20;

/** The model of a person by id, in a pose. Seated, the thighs rest on the robot's seat; asleep, the head on its pillow.
 * A worn look (Clothing) dresses the person in its garments instead of their own; a presentation from the profile
 * (live-presentation.ts) settles whether it is drawn as a woman or a man, and its age and appearance. */
export function personModel(id: string, child: boolean, pose: PersonPose, worn?: WornLook, profile?: ProfileLook): PersonModel {
  const own = personOf(id, child, profile), p = worn ? dressPerson(own, worn) : own;
  const f = frameOf(p.build, p.age, p.presents), body = frameKey(p.build, p.age, p.presents), head = p.age === "child" ? "kid" : "adult";
  const walk: BodyGait = [gaitKinds.person, f.tune], seated = pose === "seated", kid = p.age === "child", soft = p.presents === "woman" && p.age !== "child";
  // A tray in the right hand takes that arm (look-person-tray.ts); a seated body holds none.
  const tray = !!p.tray && !seated;
  const umbrella = seated || tray || worn?.settled ? undefined : worn?.carry === "umbrella-open" ? true : worn?.carry === "umbrella-furled" ? false : undefined;
  // Asleep under a blanket a person is drawn at the robot's size, which the bed is made for.
  const scale = pose === "sleeping" ? 1 : seated ? seatedScale(p.scale) : p.scale;
  const lift = seated ? robotSeatHeight - seatContact(f) * scale : 0;
  // The near and close models are skinned to the body's skeleton, so a body at rest can take any pose (body-acting.ts).
  let skins: readonly [MeshSkin, MeshSkin] | undefined;
  const skin = (head: boolean): MeshSkin => {
    if (!skins) {
      const rest = restSkeleton(pose === "sleeping" ? "lying" : seated ? "seated" : "standing", f, seated ? lift / scale : 0);
      skins = [{ rest, measures: f }, { rest, measures: f, bone: bone.head }];
    }
    return skins[head ? 1 : 0];
  };
  let frame: PersonFrame | undefined;
  const prop = (kind: Prop, screen?: PhoneScreen): CityMesh => {
    const built = detailOf();
    const { rest, measures } = (built.artClose ?? built.artNear)?.skin ?? skin(false);
    const kit = kitProp(kind) && hasInteriorKit("near") ? "/kit" : "";
    // A kit phone shows its holder's screen: one mesh per picture, shared by everyone whose screens look the same.
    const shown = kit && screen && kind !== "controller" ? screen : undefined, face = shown ? "/" + screenPictureKey(shown) : "";
    const mesh = sharedPart(`person/prop/${kind}${kit}${face}/${body}/${pose}/${scale}/${measures.armZ}`, still,
      (m) => drawProp(m, kind, rest, shown && phonePicture(shown)));
    mesh.skin = { rest, measures, bone: propBone(kind) };
    return mesh;
  };
  const shared = (key: string, gait: BodyGait, draw: (m: MeshSink) => void, smooth: boolean, head = false): CityMesh => {
    const mesh = sharedPart(seated ? key + "@" + body + "/" + scale : key, gait, seated ? restPlaced(draw, { scale, dx: 0, dy: lift }) : draw, smooth);
    // Seated, the model sits lifted onto the seat; its idle signals bend it in the standing frame (body-idle-pose.ts).
    if (seated) mesh.idleFrame = [1, 0, lift / scale, 0];
    if (smooth) mesh.skin = skin(head);
    return mesh;
  };
  const parts = (detail: "mid" | "near" | "close"): CityMesh[] => {
    const near = detail !== "mid";
    const level = near ? "near" : "mid", lookPart = (key: string, gait: BodyGait, draw: (m: MeshSink) => void, head = false): CityMesh =>
      shared(key, gait, draw, near, head);
    const headPart = (key: string, draw: (m: MeshSink) => void): CityMesh => lookPart(key, still, headSized(draw, headScale(kid, near)), true);
    if (pose === "sleeping") return [lookPart(`person/sleep/${body}/${level}`, still, (m) => drawSleeper(m, f, near))];
    // A close shot shares the near accessories, but uses its own body, head and expression.
    const list = detail === "close" ? [
      shared(`person/close-body/${body}/${p.garment}/${pose}${tray ? "/tray" : ""}`, walk, (m) => drawCloseBody(m, f, p.garment, seated, p.age, tray), true),
      shared(`person/close-head/${head}/${p.shape}${soft ? "/f" : ""}`, still, headSized((m) => drawHead(m, p.age, p.shape, true, 24, soft), headScale(kid, true)), true, true),
    ] : [
      lookPart(`person/body/${body}/${p.garment}/${pose}${tray ? "/tray" : ""}/${level}`, walk, (m) => drawBody(m, f, p.garment, seated, near, tray)),
      headPart(`person/head/${head}/${p.shape}/${soft ? "f/" : ""}${level}`, (m) => drawHead(m, p.age, p.shape, near, undefined, soft)),
    ];
    if (detail === "near") list.push(headPart(`person/face/${head}/${p.eyes}/${p.brows}/${p.nose}/${p.mouth}`, (m) => drawFace(m, p.age, p)));
    const { hair, hat, beard, glasses, bag } = p, skull: Skull = { age: p.age, shape: p.shape, soft, waves: p.diner }, fit = `${head}/${p.shape}${soft ? "/f" : ""}`;
    if (near) {
      // Close by, hair and hats lie over the head's own shape, the hair cut at the hat's band.
      if (hair !== "bald") list.push(headPart(`person/hair/${fit}/${hair}/${hat}${p.diner ? "/waves" : ""}`, (m) => drawHair(m, skull, hair, hat)));
      if (hat !== "none") list.push(headPart(`person/hat/${fit}/${hat}`, (m) => drawHat(m, skull, hat)));
      if (beard !== "none") list.push(headPart(`person/beard/${fit}/${beard}`, (m) => drawBeard(m, skull, beard)));
    } else {
      const far = farHair(hair), whiskers = farBeard(beard);
      if (far) list.push(headPart(`person/hair/${head}/${far}/${level}`, (m) => drawFarHair(m, p.age, far)));
      if (hat !== "none") list.push(headPart(`person/hat/${head}/${hat}/${level}`, (m) => drawFarHat(m, p.age, hat)));
      if (whiskers) list.push(headPart(`person/beard/${head}/${whiskers}/${level}`, (m) => drawFarBeard(m, p.age, whiskers)));
    }
    if (near && glasses !== "none") list.push(headPart(`person/glasses/${head}/${glasses}`, (m) => drawGlasses(m, p.age, glasses)));
    if (bag !== "none")
      list.push(lookPart(`person/bag/${body}/${bag}/${pose}/${level}`, !seated && bag === "briefcase" ? walk : still, (m) => drawBag(m, f, bag, near, seated)));
    if (p.cane && !seated) list.push(lookPart(`person/cane/${body}/${level}`, walk, (m) => drawCane(m, f, near)));
    if (p.scarf) list.push(lookPart(`person/scarf/${body}/${p.garment === "coat"}/${level}`, walk, (m) => drawScarf(m, f, p.garment === "coat", near)));
    if (p.apron && !seated) list.push(lookPart(`person/apron/${body}/${level}`, walk, (m) => drawApron(m, f, near)));
    if (p.period) {
      list.push(lookPart(`person/period-body/${body}/${p.period}/${pose}/${level}`, walk, (m) => drawPersonPeriodBody(m, f, p.period!, seated, near, (b) => drawBody(b, f, p.garment, seated, near, tray))));
      if (hasPersonPeriodHead(p.period))
        list.push(headPart(`person/period-head/${head}/${p.period}/${level}`, (m) => drawPersonPeriodHead(m, p.age, p.period!, near)));
    }
    if (tray) list.push(lookPart(`person/tray/${body}/${p.garment}/${p.tray}/${level}`, still, (m) => drawTray(m, f, p.garment, p.tray === "full", near)));
    const { putBy } = p;
    if (putBy && seated) list.push(lookPart(`person/put-by/${body}/${putBy.coat}/${putBy.bag}/${putBy.hat ?? ""}/${level}`, still, (m) => drawPutBy(m, f, putBy, near)));
    if (umbrella !== undefined && !seated && !tray && !worn?.settled)
      list.push(lookPart(`person/umbrella/${body}/${umbrella}/${level}`, umbrella ? still : walk, (m) => drawUmbrella(m, f, umbrella, near)));
    return list;
  };
  const face = (expression: FaceExpression, shut: boolean): CityMesh =>
    shared(`person/close-face/${head}/${p.presents}/${p.eyes}/${p.brows}/${p.nose}/${p.mouth}/${expression}${shut ? "/shut" : ""}`,
      still, headSized((m) => drawCloseFace(m, p.age, p, expression, shut), headScale(kid, true)), true, true);
  const held: { memo?: WeakRef<Detail> } = {};
  const detailOf = (): Detail => heldMemo(held, () => ({ faces: new Map(), meshes() {
    return [...this.near ?? [], ...this.close ?? [], ...this.artNear?.parts ?? [], ...this.artClose?.parts ?? [], ...this.faces.values()];
  } }));
  const headDetail = (art: AuthoredPerson, name: string, draw: (sink: MeshSink) => void, coordinates?: WeakMap<Point, Point>): CityMesh => {
    const fit = pose === "seated" ? art.skin.rest.seat + "/" + art.skin.measures.legR : pose;
    const mesh = sharedPart(`art/head/${fit}/${coordinates ? p.age : head}/${p.shape}/${soft}/${name}`, still,
      coordinates ? draw : remapped(headSized(draw, headScale(kid, true)), art.headMap), true);
    mesh.skin ??= { ...art.skin, bone: bone.head };
    if (coordinates || name.startsWith("hair/true")) finishPerson(mesh, coordinates ? "face" : "hair", coordinates);
    return mesh;
  };
  const authored = (fine: boolean): AuthoredPerson | undefined => {
    const art = authoredPerson(p, f, pose, scale, fine, umbrella);
    if (!art) return undefined;
    const { hair, hat, beard, glasses } = p, skull: Skull = { age: p.age, shape: p.shape, soft, waves: p.diner };
    const detail = (name: string, draw: (sink: MeshSink) => void): void => { art.parts.push(headDetail(art, name, draw)); };
    if (pose === "sleeping") {
      if (fine) {
        const points = new WeakMap<Point, Point>();
        art.parts.push(headDetail(art, "sleep/" + p.eyes + p.brows + p.nose + p.mouth, art.portrait("neutral", true, points), points));
      }
      if (hair !== "bald") detail("sleep/hair", (sink) => drawHair(sink, skull, "short", "none"));
      return art;
    }
    const simple = !p.diner && !fine && hat === "none" && farHair(hair);
    if (simple) detail("mid/" + simple, (sink) => drawFarHair(sink, p.age, simple, true));
    else if (hair !== "bald") detail("hair/" + fine + hair + hat + (p.diner ? "/waves" : ""), (sink) => drawHair(sink, skull, hair, hat, fine));
    if (beard !== "none") detail("beard/" + beard, (sink) => drawBeard(sink, skull, beard));
    if (!fine && glasses !== "none") detail("glasses/" + glasses, (sink) => drawGlasses(sink, p.age, glasses));
    if (p.period) {
      const cloth = periodCloth(art, `${peopleFile(fine)}/${body}/${p.physique}/${pose}${seated ? "/" + scale : ""}`, p.period, seated, fine);
      if (cloth) art.parts.push(cloth);
      if (hasPersonPeriodHead(p.period)) detail("period-head/" + p.period, (sink) => drawPersonPeriodHead(sink, p.age, p.period!, true));
    }
    return art;
  };
  return {
    mid: parts("mid"), shirt: p.shirt, palette: p.palette, scale, prop,
    get frame() { return (frame ??= authoredFrame(p, pose, scale, umbrella)) ?? { skin: skin(false) }; },
    get carry() { const d = detailOf(); return (d.artClose ?? d.artNear)?.carry; },
    get near() { const d = detailOf(); return (d.artNear ??= authored(false))?.parts ?? (d.near ??= parts("near")); },
    get close() { const d = detailOf(); return (d.artClose ??= authored(true))?.parts ?? (d.close ??= parts("close")); },
    face: (expression, shut = false) => {
      if (pose === "sleeping") return undefined;
      const d = detailOf(), { faces } = d, artClose = d.artClose ??= authored(true);
      if (artClose) {
        const key = "face/" + p.presents + p.eyes + p.brows + p.nose + p.mouth + expression + shut + (p.diner ? "/liner" : "");
        const held = faces.get(key);
        if (held) return held;
        const jaw = new WeakMap<Point, number>(), points = new WeakMap<Point, Point>();
        const mesh = headDetail(artClose, key, artClose.portrait(expression, shut, points, jaw), points);
        if (expression === "talking" && !mesh.skin?.buffer) {
          const weights = new WeakMap<Point, readonly [number, number]>(), buffer = new Float32Array(mesh.vertexCount * 2);
          let cursor = 0;
          for (const { points } of mesh.faces) for (let i = 1; i + 1 < points.length; i++) {
            for (const point of [points[0]!, points[i]!, points[i + 1]!]) {
              const pair = [bone.head, bone.jaw + .995 * (jaw.get(point) ?? 0)] as const;
              weights.set(point, pair);
              buffer.set(pair, cursor);
              cursor += 2;
            }
          }
          mesh.skin = { ...artClose.skin, weights, buffer };
        }
        faces.set(key, mesh);
        return mesh;
      }
      const key = shut ? expression + "/shut" : expression;
      let mesh = faces.get(key);
      if (!mesh) faces.set(key, mesh = face(expression, shut));
      return mesh;
    },
  };
}
