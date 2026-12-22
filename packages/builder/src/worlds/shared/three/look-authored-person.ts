import { bone, gaitKinds, restSkeleton, robotSeatHeight, type MeshSkin, type Point, type Triple } from "../layout/index.ts";
import type { GlbModels } from "./body-glb.ts";
import { bodyModels } from "./body-models.ts";
import type { CityMesh } from "./city-mesh.ts";
import { accent, hair, lookPart, lower, shin, shoes, skin, sleeve, tinted, trim, type Material, type MeshSink } from "./look-kit.ts";
import { hemOf, lapSkirt, type DrawnPart } from "./look-person-lap.ts";
import { headOf, skullRing } from "./look-person-head.ts";
import { drawPutBy, drawTrayOnly } from "./look-person-tray.ts";
import { drawCane, drawScarf, drawSeatedBag, drawUmbrella } from "./look-person-gear.ts";
import { seatContact, type Frame, type Person, type PersonPose, type Physique } from "./look-person-traits.ts";
import { remapped } from "./look-rest.ts";
import { surfaceLight } from "./robot-body-geometry.ts";
import type { Carry } from "./people-motion.ts";
import { drawPortrait, portraitGlasses } from "./look-portrait.ts";
import { finishPerson } from "./person-surface.ts";
import { lingeriePaint } from "./look-lingerie.ts";
import { selfLit } from "../layout/index.ts";
import type { FaceExpression } from "../../core/index.ts";

export const peopleFile = (close: boolean): string => close ? "people-near" : "people-mid";
const still = [gaitKinds.person, 1] as const;
type Joint = readonly [string, Triple, number];
export type Weights = Map<readonly number[], readonly [number, number]>;

// Morph the same rings on the torso, its clothes and the thigh openings. The
// width also sets the stance and identifies the cached build. Heads, bags and
// hand contacts keep the original rig dimensions.
interface BuildFit { width: number; hip: number; waist: number; chest: number; belly: number }

function fitBuild(point: Triple, build: BuildFit): void {
  const [x, y, z] = point;
  const hip = Math.max(0, 1 - Math.abs(y - .445) / .117);
  const waist = Math.max(0, 1 - Math.abs(y - .555) / .1);
  const chest = Math.max(0, 1 - Math.abs(y - .682) / .108);
  point[2] = z * (1 + build.hip * hip + build.waist * waist + build.chest * chest);
  point[0] = x * (1 + build.hip * hip + build.chest * chest + build.belly * waist * (x > 0 ? 1 : .25));
}

// The standing skeleton uses a longer leg than the compact seat frame.
// Move the joint and its weighted loops together. Keep the sole and palm contacts.
function stature(y: number, arm = false): number {
  if (arm) return y + .02 + .013 * Math.max(0, 1 - Math.abs(y - .572) / .193);
  if (y < .24) return y + .042 * Math.max(0, (y - .055) / .185);
  if (y < .45) return y + .042 + .02 * (y - .24) / .21;
  return y + .062 - .04 * Math.min(1, (y - .45) / .315);
}

function modelSkin(file: GlbModels, pose: PersonPose, width: number, scale: number): MeshSkin {
  const measures = { armZ: .118 * width, legZ: .051 * width, legR: .049 * width, tune: .095 * width };
  const raised = pose === "seated" ? robotSeatHeight / scale - (.42 - measures.legR * 1.2) : 0;
  const rest = restSkeleton(pose === "sleeping" ? "lying" : pose, measures, raised);
  if (pose !== "standing") return { rest, measures };
  const joints = (file.extras["joints"] as Joint[]).map(([, [ahead, height, across]], i): Triple =>
    [ahead, stature(height, i >= 3 && i < 9), across * width]);
  joints.unshift([0, 0, 0]);
  joints.push([0, .898, 0]);
  return { rest: { ...rest, joints }, measures };
}

function seated([ahead, height, across]: Triple, joint: number, base: MeshSkin): Triple {
  const { rest, measures } = base, hip = rest.joints[bone.pelvis]![1], seat = rest.seat;
  if (joint === bone.pelvis) return [ahead, Math.max(seat, hip + (height - .45) * 1.2), across];
  if (joint === bone.thigh[0] || joint === bone.thigh[1]) {
    const along = (.45 - height) / .21;
    return [.255 * along, Math.max(seat, hip + (ahead - .012 * along) * measures.legR / .049), across];
  }
  if (joint >= 10 && joint <= 15) {
    const ankle = rest.joints[bone.foot[0]!]!;
    const along = Math.max(0, (height - .055) / .185);
    return [ankle[0] + ahead - .017 * along, ankle[1] + Math.min(0, height - .055) + (hip - ankle[1]) * along, across];
  }
  if (joint >= 4 && joint <= 9) {
    if (joint === 4 || joint === 7) return [ahead + .039 * (.759 - height) / .187, height + hip - .42, across];
    const along = (.572 - height) / .147, offset = ahead + .024 - .039 * along;
    if (joint === 6 || joint === 9) return [.205 + .425 - height, .472 + hip - .42 + ahead - .015, across];
    return [.015 + .19 * along + .48 * offset, .578 + hip - .42 - .106 * along + .87 * offset, across];
  }
  return [ahead, height + hip - .42, across];
}

function skull(person: Person, [ahead, height, across]: Triple): Triple {
  const head = headOf(person.age, true), level = (height - .83) / .176, kid = person.age === "child";
  const square = person.shape === "square", aged = person.age === "elder";
  const [center, line, depth, width] = skullRing(head, square ? "oval" : person.shape, !kid && person.presents === "woman", level);
  const [old, , originalDepth, originalWidth] = skullRing(headOf("adult", true), "oval", false, level);
  const size = kid ? .82 : .75;
  const bridge = Math.max(0, ahead - .094) * ({ broad: .05, button: -.18, long: .17, straight: 0, small: -.22 }[person.nose]);
  const jaw = Math.exp(-(((level - .15) / .2) ** 2)), cheek = Math.exp(-(((level - .4) / .135) ** 2));
  const full = kid ? .044 : aged ? -.028 : person.shape === "round" ? .046 : .027;
  const flare = 1 + (square ? .19 : aged ? .05 : kid ? .03 : .036) * jaw + full * cheek;
  const chin = square ? .003 * jaw : kid ? -.003 * jaw : 0;
  const plane = (aged ? -.002 : kid ? .001 : 0) * cheek * Math.exp(-(((Math.abs(across) - .04) / .021) ** 2));
  // Ease the square edge of the bottom ring into the sides of the chin.
  const taper = Math.max(0, 1 - level / .14) ** 2;
  const round = Math.min(1, Math.abs(across) / .026) ** 2;
  return [.01 + (center + (ahead + bridge + plane + chin - old) * depth / originalDepth - .01) * size,
    .8 + (line - .8) * size + .0027 * taper * round, across * width * .96 / originalWidth * size * flare * (1 - .18 * taper)];
}

// The bones of a part's points as the drawing set them, kept as a buffer of two floats a corner, in face order, for the
// GPU. Only drawing on the CPU (the software painter, a name over a head) asks for them by point: then, and only for
// that part, they are read back from the buffer, into a plain map that goes with the part. A weak map of every point
// of every close-up body would hold hundreds of thousands of weak entries, which slow every full garbage collection.
export function weightedPart(key: string, base: MeshSkin, draw: (sink: MeshSink, weights: Weights) => void): CityMesh {
  const weights: Weights = new Map();
  const mesh = lookPart(key, still, (sink) => draw(sink, weights), true);
  if (!mesh.skin) {
    // A negative red is the shirt tint. Its original magenta marker's blue no longer carries paint.
    const vertices = mesh.vertices;
    for (let i = 3; i < vertices.length; i += 6) if (vertices[i]! < 0) vertices[i + 2] = 0;
    const buffer = new Float32Array(mesh.vertexCount * 2), faces = mesh.faces;
    let offset = 0;
    for (const face of faces) for (const point of face.points) {
      buffer.set(weights.get(point)!, offset);
      offset += 2;
    }
    let byPoint: Weights | undefined;
    mesh.skin = Object.defineProperty({ ...base, buffer }, "weights", { get: () => byPoint ??= pointWeights(faces, buffer) });
  }
  return mesh;
}

function pointWeights(faces: CityMesh["faces"], buffer: Float32Array): Weights {
  const weights: Weights = new Map();
  let offset = 0;
  for (const face of faces) for (const point of face.points) {
    weights.set(point, [buffer[offset]!, buffer[offset + 1]!]);
    offset += 2;
  }
  return weights;
}

export interface AuthoredPerson {
  parts: CityMesh[];
  carry: Carry;
  skin: MeshSkin;
  /** The body's parts by name; the trunk is "torso" on every build. */
  drawn: ReadonlyMap<string, DrawnPart>;
  headMap(point: Point): Triple;
  portrait(expression: FaceExpression, shut: boolean, coordinates: WeakMap<Point, Point>, jaw?: WeakMap<Point, number>): (sink: MeshSink) => void;
}

export function authoredPerson(person: Person, frame: Frame, pose: PersonPose, scale: number, close: boolean,
  umbrella: boolean | undefined): AuthoredPerson | undefined {
  const level = peopleFile(close), file = bodyModels(level);
  if (!file) return undefined;
  const builds = file.extras["builds"] as Record<Physique, BuildFit>;
  const build = builds[person.physique], { width } = build;
  const depth = 1 + (width - 1) * .65;
  const base = modelSkin(file, pose, width, scale), { rest, measures } = base;
  const sitting = pose === "seated", lying = pose === "sleeping", cut = person.garment;
  const coat = cut === "coat" || cut === "jacket", top = coat ? accent : tinted;
  const skirt = cut === "skirt" || cut === "dress";
  const lap = sitting && skirt && !!person.period;
  const untucked = cut === "tee" || cut === "hoodie";
  const trousers = !skirt && person.palette[5] === person.palette[2];
  const long = person.palette[4] !== person.palette[0];
  const palette: Record<string, Material> = { top, lower: skirt ? shin : lower, sleeve: !close || long ? sleeve : skin, shin, shoe: shoes, skin, collar: top, coat: accent, jacket: accent,
    eye: trim, hair, lips: "#703d33", hat: accent, lace: "#aaa398",
    lapel: tinted, dress: tinted, skirt: lower, tie: "#d8d0c2", apron: "#efe9de", button: "#cda967", strap: "#392b23", bag: accent, belt: "#493526" };
  if (person.diner) Object.assign(palette, { collar: "#fff5db", button: "#fff1dc", lips: "#bd1633" });
  const key = level + "/" + pose + "/" + width + (sitting ? "/" + scale : "") + "/";
  const offset = sitting ? rest.joints[bone.pelvis]![1] - .42 : 0;
  // Keep the crown fixed while fitting the face, hair, hats and spectacles as a unit.
  const fit = person.age === "child" ? 1 : person.shape === "round" ? .99 : person.shape === "long" ? .87 : .905;
  const breadth = person.age === "child" ? 1 : .89;
  const crown = sitting || person.age === "child" ? .954 : .983;
  const headMap = ([ahead = 0, height = 0, across = 0]: Point): Triple => lying
    ? [height - .56, .164 + ahead, -across] : [.015 + (ahead - .01) * breadth, crown + (height - .954) * fit + offset, across * breadth];
  const portrait = (expression: FaceExpression, shut: boolean, coordinates: WeakMap<Point, Point>, jaw?: WeakMap<Point, number>) => (sink: MeshSink) =>
    drawPortrait(sink, file.meshes.get("head")!, person, expression, shut, (point, weight) => {
      const fitted = headMap(skull(person, point));
      coordinates.set(fitted, point);
      if (weight) jaw?.set(fitted, weight);
      return fitted;
    });
  const underwear = person.lingerie, outfit = underwear?.outfit;
  // A window figure's set in its own colours; white and neon glow after dusk under the window's black light.
  if (outfit) {
    const fabric = (hex: string): Material => outfit.glow ? selfLit(hex) : hex;
    Object.assign(palette, { top: fabric(outfit.set), lower: fabric(outfit.set), lips: outfit.lips, shoe: outfit.shoes });
  }
  // The authored figure in its lingerie and heels, where the kit has it; a robe keeps the plain torso it is cut for.
  const figure = !!outfit && !coat && file.meshes.has("figure"), heels = !!outfit && file.meshes.has("legs-heels");
  const outfitKey = outfit ? "/" + [outfit.set, outfit.glow].join(",") : "";
  const drawn = new Map<string, DrawnPart>();
  const part = (name: string, variant = "", onHead = false): CityMesh => {
    let coordinates: WeakMap<Point, Point> | undefined;
    const fittedLeg = name === "legs" && person.presents === "woman" && person.age === "adult" && pose === "standing";
    const authored = name.startsWith("figure") || name === "legs-heels";
    const fitted = authored || name === shape || name === "legs" || name === "waist" || name === "untucked" || name === cut || name === "apron";
    const repaint = underwear && !authored && lingeriePaint(name, underwear.stockings);
    const mesh = weightedPart((onHead && !sitting ? level + "/" + pose + "/" : key)
      + name + variant + (fittedLeg ? "/woman" : "") + (person.diner ? "/diner" : "") + (repaint ? "/lingerie" + underwear.stockings : "") + (name.startsWith("figure") ? outfitKey : ""), base, (sink, weights) => {
      const source = file.meshes.get(name);
      if (!source) throw new Error("Missing person mesh: " + name);
      const { indices, positions, partOf, fields } = source;
      if (close && name === "head") coordinates = new WeakMap();
      // On a seat the thighs would come through the cloth on the lap: they end just inside its hem.
      const hem = sitting && skirt && !lap && name === "legs" ? hemOf(file.meshes.get(cut)!.positions) + .012 : Infinity;
      const points = Array.from(partOf, (_, index): Triple => {
        const first = Math.round(fields[index * 4 + 1]! * 255), second = Math.round(fields[index * 4 + 2]! * 255);
        const blend = fields[index * 4 + 3]!;
        const raw: Triple = [positions[index * 3]!, Math.min(positions[index * 3 + 1]!, hem), positions[index * 3 + 2]!];
        const partName = source.parts[partOf[index]!]!;
        if (person.diner && name === "apron") {
          raw[1] = .47 + (raw[1] - .47) * .79;
          // Follow the flare of the skirt below the waist.
          raw[0] += .013 + .031 * Math.min(1, Math.max(0, (.475 - raw[1]) / .077));
        }
        // Coats share the pleated skirt base in the kit; trim only the excess front/back bell bulge and wide side flare
        // so the coat hangs straight over both thighs without pinching the corners, and rests gently over the seated lap.
        if (name === "coat" && partName === "coat" && raw[1] < .45) {
          const drop = Math.min(1, (.45 - raw[1]) / .13);
          const capX = .088 + .007 * drop, capZ = .114 + .005 * drop;
          if (Math.abs(raw[0]) > capX) raw[0] = Math.sign(raw[0]) * (capX + (Math.abs(raw[0]) - capX) * .18);
          if (Math.abs(raw[2]) > capZ) raw[2] = Math.sign(raw[2]) * (capZ + (Math.abs(raw[2]) - capZ) * .22);
          if (sitting && raw[0] > .066) raw[0] = .066 + (raw[0] - .066) * .25;
        }
        // Follow the elder torso's slight forward lean so coat/jacket lapels and buttons stay seated on the chest.
        if ((name === "coat" || name === "jacket") && (partName === "lapel" || partName === "button")) {
          if (person.age === "elder") raw[0] -= .016 * Math.max(0, 1 - Math.abs(raw[1] - .687) / .12);
          if (partName === "lapel" && (person.presents !== "woman" || person.age !== "adult")) raw[0] -= .005;
        }
        // Widen the shirt into the stitched hem instead of putting a second shell over the waist.
        if (untucked && name === shape && raw[1] >= .46 && raw[1] < .54) {
          const drape = (.54 - raw[1]) / .079;
          raw[0] *= 1 + .24 * drape;
          raw[2] *= 1 + .125 * drape;
        }
        // Hang the cloth from the calf over the shoe. Bare shins and tights follow the leg.
        if (trousers && name === "legs" && source.parts[partOf[index]!] === "shin") {
          const cuff = Math.max(0, 1 - (raw[1] - .046) / .12);
          raw[0] *= 1 + .59 * cuff;
          raw[2] += (raw[2] - Math.sign(raw[2]) * .051) * .59 * cuff;
        }
        if (fittedLeg && (source.parts[partOf[index]!] === "lower" || source.parts[partOf[index]!] === "shin")) {
          // Follow the centre of each femur. Let the trouser hem meet the
          // shoe and preserve the common loop on both sides of the knee.
          const y = raw[1], sign = Math.sign(raw[2]);
          const thigh = Math.exp(-(((y - .341) / .075) ** 2));
          const calf = Math.exp(-(((y - .157) / .071) ** 2));
          const aboveHem = Math.min(1, Math.max(0, (y - .052) / .055));
          const lean = person.physique === "slim" ? .185 : person.physique === "heavy" ? .04 : .12;
          const taper = (lean * thigh + .13 * calf) * aboveHem;
          raw[2] += (.051 * sign - raw[2]) * taper + sign * .002 * thigh;
          raw[0] *= 1 - .42 * taper;
        }
        if (lap && name === "legs" && raw[1] > .25) {
          const under = Math.min(1, (raw[1] - .25) / .04) * .36;
          raw[0] *= 1 - under; raw[2] += (Math.sign(raw[2]) * .051 - raw[2]) * under;
        }
        if (lap && name === torso && raw[1] < .5) for (const axis of [0, 2] as const) raw[axis] *= .84;
        if (fitted && person.physique !== "average") fitBuild(raw, build);
        let value: Triple = [raw[0] * depth, raw[1], raw[2] * width];
        if (name === "head") value = headMap(skull(person, raw));
        else if (onHead) {
          const factor = person.age === "child" ? .82 * 1.14 : .75;
          value = headMap([.01 + (raw[0] - .01) * factor, .8 + (raw[1] - .8) * factor, raw[2] * factor]);
        }
        else if (sitting) {
          let f2 = second, bl = blend;
          // Smooth the coat's transition from pelvis to thighs when seated so the front hem drapes over the lap
          // instead of dipping between the legs and jumping up into a floating arch.
          if (name === "coat" && partName === "coat" && raw[1] < .42 && raw[0] > 0) {
            const knee = Math.min(1, Math.max(0, (.42 - raw[1]) / .09));
            if (first === bone.pelvis && (f2 === bone.pelvis || f2 === bone.thigh[0] || f2 === bone.thigh[1])) {
              f2 = raw[2] >= 0 ? bone.thigh[1]! : bone.thigh[0]!;
              bl = Math.max(bl, .25 + .75 * knee);
            }
          }
          const primary = seated(value, first, base), other = seated(value, f2, base);
          value = primary.map((coord, axis) => coord + bl * (other[axis]! - coord)) as Triple;
        }
        else if (!lying) {
          const y = value[1];
          if (name === "shoulder") value[1] += .022 * Math.max(0, Math.min(1, (y - .52) / .23));
          else if (name === "tote" || name === "briefcase") value[1] += .02;
          else value[1] = stature(y, name.startsWith("arms"));
          // Blend the upper arm into the shoulder cap. Taper the trapezius
          // only above the straps so the two fabric edges remain seated.
          if (authored && name.startsWith("figure")) {
            const neck = Math.max(0, Math.min(1, (value[1] - .812) / .026));
            const edge = Math.max(0, Math.min(1, (Math.abs(value[2]) / width - .075) / .024));
            value[2] *= 1 - .135 * neck - .078 * edge * Math.max(0, Math.min(1, (value[1] - .768) / .028));
          } else if (name === "arms-bare") {
            value[1] += .008 * Math.max(0, Math.min(1, (value[1] - .762) / .04));
          }
        }
        if (close && name === "head" && !lying && raw[1] < .874) {
          const weight = Math.min(.98, (.874 - raw[1]) / .012) * Math.max(0, Math.min(1, (raw[0] + .02) / .084));
          weights.set(value, [bone.head, bone.jaw + weight]);
        } else weights.set(value, [first, second + blend]);
        coordinates?.set(value, raw);
        return value;
      });
      for (let index = 0; index < indices.length; index += 3) {
        const vertex = indices[index]!, own = source.parts[partOf[vertex]!]!;
        if (sitting && name === "coat" && own === "coat") continue;
        if (own === "lower" && [0, 1, 2].every((k) => positions[indices[index + k]! * 3 + 1]! > hem)) continue;
        const height = (positions[vertex * 3 + 1]! + positions[indices[index + 1]! * 3 + 1]! + positions[indices[index + 2]! * 3 + 1]!) / 3;
        const paint = repaint ? repaint(own, height) : own;
        if (lying && paint === "eye") continue;
        const triangle = [points[vertex]!, points[indices[index + 1]!]!, points[indices[index + 2]!]!];
        const a = fields[vertex * 4]!, b = fields[indices[index + 1]! * 4]!, c = fields[indices[index + 2]! * 4]!;
        // The canvas reads one paint per face. Keep the precise baked light in the corner shades for the GPU.
        // Rounding light to a different RGB byte on each face otherwise splits almost every smooth vertex.
        const material = palette[paint]!;
        const light = surfaceLight(triangle[0]!, triangle[1]!, triangle[2]!);
        const unit = material === tinted ? 255 : 200;
        const flat = Math.min(1, Math.round(a * light * unit) / unit), ratio = light / flat;
        sink.face(triangle, material, flat, [a * ratio, b * ratio, c * ratio]);
      }
    });
    if (close) finishPerson(mesh, name === "head" ? "head" : "body", coordinates);
    drawn.set(name === shape ? "torso" : name, { source: file.meshes.get(name)!, mesh });
    return mesh;
  };
  const fixed = (name: string, joint: number, draw: (sink: MeshSink) => void): CityMesh => {
    const mesh = lookPart(key + name, still, draw, true);
    mesh.skin ??= { ...base, bone: joint };
    return mesh;
  };
  const shape = person.age === "adult" ? person.presents : person.age;
  const torso = figure ? (outfit.full ? "figure-full" : "figure") : shape;
  const parts = lying ? [part("quilt")] : [part(torso, top + untucked + (lap ? "/lap" : "")), figure ? part("arms-bare") : part(close && long ? "arms-long" : "arms", top),
    heels ? part("legs-heels", "/" + outfit.shoes) : part("legs", lap ? "/lap" : skirt ? "/bare" + (sitting ? "/" + cut : "") : trousers ? "/trousers" : "/shorts")];
  parts.push(part("head", "/" + person.age + "/" + person.presents + "/" + person.shape + (close ? "/" + person.nose : ""), true));
  if (!lying && person.hat !== "none") parts.push(part(person.hat, "/" + person.age, true));
  const carry: Carry = {};
  const result = { parts, carry, skin: base, drawn, headMap, portrait };
  if (lying) return result;
  const { glasses } = person;
  if (close && glasses !== "none") {
    const name = "frames/" + glasses + person.shape + person.age + person.presents + person.nose;
    parts.push(fixed(name, bone.head, remapped((sink) => portraitGlasses(sink, glasses),
      ([x = 0, y = 0, z = 0]) => headMap(skull(person, [x, y, z])))));
  }
  if (!skirt && !coat && !figure) parts.push(part(untucked ? "untucked" : "waist"));
  if (lap) {
    const skirt = lapSkirt(close, palette[cut]!, rest.joints[bone.pelvis]![1], rest.seat, (raw, joint) => {
      if (person.physique !== "average") fitBuild(raw, build);
      return seated([raw[0] * depth, raw[1], raw[2] * width], joint, base);
    });
    const mesh = weightedPart(key + "lap/" + cut, base, skirt.draw);
    if (close) finishPerson(mesh, "body");
    drawn.set(cut, { source: skirt.source, mesh });
    parts.push(mesh);
  } else if (cut !== "fitted" && cut !== "tee") parts.push(part(cut));
  if (person.apron && !sitting) parts.push(part("apron"));
  if (person.diner && !sitting) parts.push(fixed("diner-collar", bone.chest, sink => {
    const point = (x: number, y: number, z: number): Triple => {
      const p: Triple = [x, y, z];
      fitBuild(p, build);
      return [p[0] * depth, stature(y), p[2] * width];
    };
    for (const side of [-1, 1]) {
      const a = point(.047, .783, side * .002), b = point(.024, .777, side * .059);
      const c = point(.067, .736, side * .068), d = point(.07, .74, side * .023);
      sink.face([a, b, c, d], "#fff3da");
      sink.face([d, c, point(.078, .713, side * .047)], "#ffe9ca", .94);
    }
  }));
  if (person.scarf) {
    // Start in the shirt's rest frame so the tails expand with the chest.
    const wrap = { ...frame, depth: .092, shoulder: .115, belly: 0 };
    parts.push(fixed("scarf/" + top, bone.chest, remapped((sink) => drawScarf(sink, wrap, coat, true),
      ([ahead = 0, height = 0, across = 0]) => {
        const point: Triple = [ahead, height, across * .76];
        fitBuild(point, build);
        return [point[0] * depth, sitting ? height + offset : stature(height), point[2] * width];
      })));
  }
  const { bag, putBy, tray } = person;
  if (!sitting && bag !== "none") {
    parts.push(part(bag));
    carry.shoulder = bag === "shoulder";
    carry.left = bag === "tote" || bag === "briefcase";
  }
  if (sitting && putBy) {
    parts.push(fixed("stored/" + putBy.coat + putBy.bag + (putBy.hat ?? ""), 0, remapped((sink) => drawPutBy(sink, frame, putBy, true),
      ([ahead = 0, height = 0, across = 0]) => [ahead, height + rest.seat - seatContact(frame), across])));
  } else if (sitting && bag !== "none") {
    // Seated with a bag kept on hand (e.g. on a train or bench): stand it flat on the floor beside the feet.
    const floorY = rest.joints[bone.foot[0]!]![1] - .052;
    parts.push(fixed("floor-bag/" + bag, 0, remapped((sink) => drawSeatedBag(sink, frame, bag, true),
      ([ahead = 0, height = 0, across = 0]) => [ahead, height + floorY, across])));
  }
  if (sitting) return result;
  const wrist = rest.joints[bone.hand[1]!]!;
  if (tray) {
    carry.tray = true;
    parts.push(fixed("tray/" + tray, bone.hand[1]!, remapped((sink) => drawTrayOnly(sink, measures.armZ, tray === "full", close),
      ([ahead = 0, height = 0, across = 0]) => [wrist[0] - (across - measures.armZ + .014), wrist[1] - (ahead - .16), wrist[2] + height - .558])));
  } else if (umbrella !== undefined || person.cane) {
    carry.umbrella = umbrella;
    carry.cane = !umbrella && person.cane;
    const hand = { ...frame, armZ: measures.armZ, tune: measures.armZ + .02 };
    parts.push(fixed("grip/" + umbrella, bone.hand[1]!, remapped((sink) => umbrella === undefined ? drawCane(sink, hand, close)
      : drawUmbrella(sink, hand, umbrella, close), ([ahead = 0, height = 0, across = 0]) =>
      [ahead - (umbrella ? .036 : .008), height - (umbrella ? .12 : .04), across])));
  }
  return result;
}
