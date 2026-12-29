// People of a great crowd, drawn as one instanced model each instead of the many parts of a body near by
// (robot-body-render.ts). At a middle distance the model is a person's own near parts, joined and set in one of a few
// poses that everyone in the same clothes shares; further off it is a figure of a few faces in the same colours.
import type { OutfitId } from "@noopolis/model";
import { bakeBones, gaitKinds, materialRgb, robotSeatHeight, type Palette, type Point } from "../layout/index.ts";
import { restingPose } from "./body-rest-acting.ts";
import type { CityMesh } from "./city-mesh.ts";
import { ball, hair as hairSlot, lookPart, shell, shin, skin, tinted, type MeshSink } from "./look-kit.ts";
import { personModel } from "./look-people.ts";
import { dressPeriodPerson } from "./look-person-period.ts";
import { personOf } from "./look-person-traits.ts";
import { crowdStride } from "./people-motion.ts";

export type CrowdPosture = "seated" | "standing";
export type CrowdAct = "cheer" | "applaud" | undefined;

/** What one person of a crowd wears, for the models below. */
export interface CrowdLook { readonly ink: readonly number[]; readonly palette: Palette; readonly outfit: OutfitId; readonly woman: boolean; readonly scale: number }
export function crowdLook(id: string, outfit: OutfitId): CrowdLook {
  const person = dressPeriodPerson(personOf(id, false), outfit), { palette, hair } = person;
  const bald = hair === "bald" ? palette.map((v, i) => (i === 1 ? palette[0]! : v)) : palette;
  return { ink: materialRgb(person.shirt), palette: bald, outfit, woman: person.presents === "woman", scale: person.scale };
}

/** What someone in the crowd does: rests or stands about, cheers, claps, or walks with this step (sine and cosine of the stride). */
export type CrowdMove = { readonly act?: CrowdAct; readonly stride?: readonly [number, number] | undefined };
export interface CrowdBody { readonly mesh: CityMesh; readonly scale: number; readonly of: readonly [OutfitId, woman: boolean, CrowdPosture, tread: number]; pose(n: number, move: CrowdMove): Float32Array | undefined }
const bodies = new Map<string, CrowdBody>();
/** Models of one outfit, and poses of one model: enough that neighbours differ. */
const VARIANTS = 3, POSES = 5;

/** The joined near parts of a person in `outfit`; `n` picks a variant, and `tread` is how far under the seat the feet
 * rest, in world units. While `ready` refuses to build it, the nearest thing that is built stands in; undefined when
 * nothing in that posture is. */
export function crowdBody(look: CrowdLook, posture: CrowdPosture, n: number, tread: number, ready: () => boolean): CrowdBody | undefined {
  const variant = n % VARIANTS, step = Math.round(tread * 100) / 100, key = [look.outfit, look.woman, posture, variant, posture === "seated" ? step : ""].join("/");
  const hit = bodies.get(key);
  if (hit) return hit;
  if (!ready()) return standIn(look, posture, step);
  let id = "";
  for (let k = 0, left = variant + 1; left; k++) { const person = personOf((id = `crowd.${k}`), false); if ((person.presents === "woman") === look.woman && person.hair !== "bald") left--; }
  const model = personModel(id, false, posture, { period: look.outfit }), mesh = joined(model.near), skeleton = mesh.skin!, { carry } = model, poses = new Map<string, Float32Array | undefined>();
  const body: CrowdBody = { mesh, scale: model.scale, of: [look.outfit, look.woman, posture, step], pose(k, { act, stride }) {
    if (stride) return carry && crowdStride(skeleton, stride[0], stride[1], carry);
    const one = k % POSES, name = `${act}/${one}`;
    if (!poses.has(name)) poses.set(name, posture === "standing" && !act ? carry && crowdStride(skeleton, 0, 1, carry)
      : restingPose(skeleton, `crowd.${variant}.${name}`, posture === "seated" ? { kind: "chair", step: step / (PEOPLE * model.scale) } : { kind: "stand", act }, one * 7.3, undefined, () => false, true)?.pose.slice());
    return poses.get(name);
  } };
  bodies.set(key, body);
  return body;
}
/** A built model in the same posture: of the same clothes and body if there is one, on a tread as near as can be. */
function standIn(look: CrowdLook, posture: CrowdPosture, step: number): CrowdBody | undefined {
  let best: CrowdBody | undefined, least = Infinity;
  for (const body of bodies.values()) {
    const [outfit, woman, held, tread] = body.of, off = (outfit === look.outfit ? 0 : 1) + (woman === look.woman ? 0 : 2) + (posture === "seated" ? Math.abs(tread - step) * 20 : 0);
    if (held === posture && off < least) { best = body; least = off; }
  }
  return best;
}
/** The size a map of true scale draws people at (city-map-levels.ts PEOPLE_SCALE). */
const PEOPLE = 0.5875;

/** A figure of a few faces for the far tiers. */
export function crowdFigure(posture: CrowdPosture, act: CrowdAct): CityMesh {
  return lookPart(`person/crowd-figure/${posture}/${act ? "up" : "down"}`, [gaitKinds.person, .11], (m) => { drawFigure(m, posture === "seated", !!act); });
}

function drawFigure(m: MeshSink, seated: boolean, up: boolean): void {
  const low = seated ? robotSeatHeight / 1.17 : .24, hip = seated ? low + .06 : .46, top = hip + .33, box = (list: Parameters<typeof shell>[2], paint: Parameters<typeof shell>[3], sides = 4): void => shell(m, "y", list, paint, sides, 1);
  // The tunic from the shoulders to the seat or the knees, the head, and its cap of hair.
  box([[0, low, 0, seated ? .1 : .13, seated ? .12 : .14], [0, hip + .05, 0, .085, .105], [0, top, 0, .075, .13]], tinted, 6);
  box([[.012, top, 0, .035, .04], [.018, top + .09, 0, .075, .066], [.012, top + .17, 0, .06, .055]], skin, 5);
  box([[-.012, top + .09, 0, .078, .073], [-.006, top + .185, 0, .055, .055]], hairSlot, 5);
  for (const side of [-1, 1]) {
    const z = side * .055;
    if (seated) {
      m.face([[.02, hip + .035, z - .05], [.27, hip + .03, z - .045], [.27, hip + .03, z + .045], [.02, hip + .035, z + .05]], tinted, 1.02);
      m.face([[.27, hip + .03, z - .045], [.28, low - .02, z - .04], [.28, low - .02, z + .04], [.27, hip + .03, z + .045]], tinted, .82);
      box([[.27, low - .19, z, .03, .028], [.25, low, z, .035, .035]], shin, 4);
    } else box([[.015, 0, z, .045, .03], [0, .06, z, .025, .025], [0, .26, z, .04, .04]], shin, 4);
    const hand = up ? [.05, top + .3, side * .13] as const : seated ? [.2, hip + .07, side * .07] as const : [.04, hip - .02, side * .16] as const;
    const elbow = up ? [.05, top + .06, side * .17] as const : [.03, hip + .12, side * .16] as const;
    limbTo(m, [0, top - .02, side * .125], elbow, tinted); limbTo(m, elbow, hand, skin);
  }
}
/** The same figure where a person is only a few pixels tall: a tunic, the knees and a head under its hair. */
export function crowdSpeck(posture: CrowdPosture, act: CrowdAct): CityMesh {
  return lookPart(`person/crowd-speck/${posture}/${act ? "up" : "down"}`, [gaitKinds.person, .11], (m) => {
    const seated = posture === "seated", low = seated ? robotSeatHeight / 1.17 : .24, hip = seated ? low + .06 : .46, top = hip + .33;
    shell(m, "y", [[0, low, 0, .11, .13], [0, top, 0, .075, act ? .19 : .15]], tinted, 4, 1);
    shell(m, "y", [[.012, top, 0, .06, .06], [.012, top + .11, 0, .065, .062]], skin, 4, 1);
    shell(m, "y", [[-.006, top + .1, 0, .078, .073], [-.006, top + .185, 0, .05, .05]], hairSlot, 4, 1);
    if (seated) {
      m.face([[.02, hip + .035, -.1], [.27, hip + .03, -.1], [.27, hip + .03, .1], [.02, hip + .035, .1]], tinted, 1.02);
      m.face([[.27, hip + .03, -.09], [.28, low - .19, -.08], [.28, low - .19, .08], [.27, hip + .03, .09]], shin, .82);
    } else m.face([[.03, 0, -.08], [.03, .26, -.09], [.03, .26, .09], [.03, 0, .08]], shin, .9);
  });
}
/** A three-sided stick between two points. */
function limbTo(m: MeshSink, a: readonly [number, number, number], b: readonly [number, number, number], paint: Parameters<typeof shell>[3]): void {
  const r = .024, ring = ([x, y, z]: readonly [number, number, number]): Point[] => [[x + r, y, z], [x - r, y, z - r], [x - r, y, z + r]], p = ring(a), q = ring(b);
  for (let i = 0; i < 3; i++) m.face([p[i]!, p[(i + 1) % 3]!, q[(i + 1) % 3]!, q[i]!], paint, .8 + .1 * i);
}

/** A flat basket of loaves on the head of a seller, to stand where the seller does. */
export function headBasket(): CityMesh {
  return lookPart("person/crowd-basket", [gaitKinds.person, 1], (m) => {
    shell(m, "y", [[0, .985, 0, .1, .1], [0, 1.0, 0, .19, .19], [0, 1.06, 0, .215, .215], [0, 1.062, 0, .19, .19], [0, 1.03, 0, .17, .17]], "#8a6a42", 10, 1);
    for (let i = 0; i < 6; i++) { const a = (i / 5) * Math.PI * 2, r = i === 5 ? 0 : .115; ball(m, Math.cos(a) * r, 1.055, Math.sin(a) * r, .056, .035, .056, i % 2 ? "#b98648" : "#a87339", 6); }
  });
}

/** The parts of one person as one mesh on one skeleton. */
function joined(parts: readonly CityMesh[]): CityMesh {
  const count = parts.reduce((n, p) => n + p.vertexCount, 0), vertices: number[] = [], buffer = new Float32Array(count * 2), normals = new Float32Array(count * 3);
  let at = 0;
  for (const part of parts) {
    const s = part.skin!;
    buffer.set(s.buffer ?? bakeBones(part.vertices, s.rest, s.measures, s.bone), at * 2);
    if (part.normals) normals.set(part.normals, at * 3);
    for (const v of part.vertices) vertices.push(v);
    at += part.vertexCount;
  }
  const base = parts[0]!, faces = parts.flatMap((p) => p.faces);
  return Object.create(base, {
    vertices: { value: vertices }, faces: { value: faces }, vertexCount: { value: count }, packedVertices: { value: undefined }, normals: { value: normals },
    radius: { value: Math.max(...parts.map((p) => p.radius ?? 1)) }, skin: { value: { ...base.skin!, buffer, bone: undefined } },
  }) as CityMesh;
}
