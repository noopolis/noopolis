// The general look of a Pompeian statue: its type with a label, real proportions, a plinth of the period and a finish
// (bronze, marble, painted marble). A statue is drawn into the solids it stands in, so it adds no draw call.
// The model API is keyed by record id: `statueModels[id]`, `drawStatue(sink, id, at)`. Which statue stands where, and the
// identity, pose and attributes of the gods' statues, belong to the sacred archaeology records; this file only gives the
// look of a type. Records follow the archaeology record format (object, context, date, location, scale, material, pose,
// surviving parts, later repairs, source, uncertainty). Nothing here is traced from a photograph or a catalogue plate.
import { ancientPaint, type Material } from "../../../shared/layout/index.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { cuirassed, dancingSatyr, equestrian, stolate, togate, type Paints } from "./pompeii-statue-figures.ts";
import { block, type StatueSink, type V3 } from "./pompeii-statue-geometry.ts";
import type { Point2 } from "./street-path-types.ts";

export type StatueType = "togate" | "stolate" | "cuirassed" | "dancing-satyr" | "equestrian";
export type StatueFinish = "bronze" | "marble" | "painted-marble";
export type StatuePlinth = "block" | "stepped" | "round";
export type Status = "attested" | "reconstructed";

/** A statue type: its label, its proportions in heads and where the type comes from. */
export interface StatueTypeInfo { label: string; heads: number; status: Status; basis: string }
export const statueTypes: Readonly<Record<StatueType, StatueTypeInfo>> = {
  togate: { label: "Togatus, standing honorific statue", heads: 7.5, status: "reconstructed", basis: "the Roman honorific statue of a citizen or magistrate in the toga, with a scroll; type known from many Italian forums, drawn from the type not from one find" },
  stolate: { label: "Stolata, standing honorific statue of a woman", heads: 7.5, status: "reconstructed", basis: "the draped honorific statue of a woman of rank (stola and palla, veiled), the type of the statues of priestesses and patronesses" },
  cuirassed: { label: "Loricatus, cuirassed honorific statue", heads: 7.5, status: "reconstructed", basis: "the cuirassed statue of an emperor or general with pteryges and paludamentum, the Augustan type" },
  "dancing-satyr": { label: "Dancing satyr, Hellenistic bronze", heads: 8, status: "attested", basis: "the bronze dancing faun of the House of the Faun, found in the atrium (Mau 1899, ch. XXXVI, Fig. 258); pose simplified" },
  equestrian: { label: "Equestrian honorific statue, bronze", heads: 7.5, status: "reconstructed", basis: "the bronze equestrian honorific group, for which the Pompeian Forum and Basilica kept bases; the group itself is restored" },
};

/** A model of a statue, by record id: its type, finish, height in metres (without plinth) and plinth. */
export interface StatueModel { id: string; type: StatueType; finish: StatueFinish; heightM: number; plinth: StatuePlinth; plinthM: number }

export interface StatueRecord extends StatueModel {
  object: string; context: string; date: string; location: string; scale: string; material: string; pose: string;
  surviving: string; repairs: string; source: string; uncertainty: string; status: Status;
}

const R = (r: StatueRecord): StatueRecord => r;
export const statueRecords: readonly StatueRecord[] = [
  R({ id: "faun-dancing-satyr", type: "dancing-satyr", finish: "bronze", heightM: .7, plinth: "block", plinthM: 1.0, status: "attested",
    object: "bronze dancing satyr (the Dancing Faun)", context: "House of the Faun, impluvium of the Tuscan atrium (space 27)", date: "2nd century BC",
    location: "VI.12.2", scale: "statuette about 0.7 m on a plinth", material: "bronze", pose: "dancing, weight on the left leg, right leg raised, arm over the head",
    surviving: "found in the impluvium, now in Naples; a copy stands in place", repairs: "none recorded", source: "Mau 1899, ch. XXXVI (Fig. 258)",
    uncertainty: "the height is as the type is usually given, not measured here" }),
  R({ id: "eumachia-honorific", type: "stolate", finish: "painted-marble", heightM: 1.9, plinth: "block", plinthM: 1.1, status: "reconstructed",
    object: "honorific statue of Eumachia in the rear niche of her building", context: "Building of Eumachia, eastern cryptoporticus (spaces 13-14)", date: "Augustan to Tiberian",
    location: "VII.9.1", scale: "about 1.9 m on a 1.1 m plinth", material: "marble, painted", pose: "standing, veiled, hand at the veil",
    surviving: "the inscription of the base (CIL X 810-811) and a statue in Naples", repairs: "building being rebuilt in AD 79", source: "Mau 1899, ch. XV; type as in statueTypes.stolate",
    uncertainty: "the pose is of the type; the colours are a reconstruction" }),
  R({ id: "basilica-equestrian", type: "equestrian", finish: "bronze", heightM: 3.1, plinth: "block", plinthM: 1.25, status: "reconstructed",
    object: "bronze equestrian honorific statue before the western tribunal", context: "Basilica, in front of the tribunal", date: "Roman",
    location: "VIII.1.1", scale: "about 3.1 m on a 1.25 m base", material: "bronze, gilded in part", pose: "rider cuirassed on a walking horse",
    surviving: "the base only", repairs: "none recorded", source: "the base is in the plan; the group follows the type (statueTypes.equestrian)",
    uncertainty: "whether the statue stood here and whose it was are not known" }),
];
export const statueModels: Readonly<Record<string, StatueModel>> = Object.fromEntries(statueRecords.map((r) => [r.id, r]));

const bronze = ancientPaint("bronze", "#8a6a3a"), stone = ancientPaint("whiteMarble", "#eee1c6");
const paints = (type: StatueType, finish: StatueFinish): Paints => {
  if (finish === "bronze") {
    const b = bronze;
    return { flesh: b, cloth: b, trim: ancientPaint("bronze", "#a78243"), hair: ancientPaint("bronze", "#5a4426"), metal: b };
  }
  if (finish === "marble") {
    const w = ancientPaint("whiteMarble", "#ece3d0");
    return { flesh: w, cloth: w, trim: ancientPaint("whiteMarble", "#ddd2b8"), hair: ancientPaint("whiteMarble", "#dfd2b4"), metal: w };
  }
  // Painted marble: pale pigment on the skin, dyed cloth, brown hair, gilt arms.
  const skin = ancientPaint("whiteMarble", "#e2c3a4"), toga = ancientPaint("whiteMarble", "#f1e9d6");
  return {
    flesh: skin, hair: ancientPaint("plaster", "#6b4a2a"), metal: ancientPaint("bronze", "#c9a24a"),
    cloth: type === "togate" ? toga : type === "stolate" ? ancientPaint("plaster", "#3f6aa3") : ancientPaint("plaster", "#a53a2e"),
    trim: type === "togate" ? ancientPaint("plaster", "#7a2f5a") : ancientPaint("plaster", "#c0412f"),
  };
};

const FIGURES: Readonly<Record<StatueType, (s: StatueSink, height: number, p: Paints) => void>> = {
  togate, stolate, cuirassed, "dancing-satyr": dancingSatyr, equestrian,
};

// The plinth under a statue, height `h` (m): a moulded block (foot, die, crown), a stepped base, or a round drum.
function plinth(s: StatueSink, kind: StatuePlinth, w: number, d: number, h: number): void {
  if (kind === "stepped") {
    for (let i = 0; i < 3; i++) block(s, -w / 2 - (2 - i) * .1, h * i / 3, -d / 2 - (2 - i) * .1, w + (2 - i) * .2, h / 3, d + (2 - i) * .2, stone);
    return;
  }
  if (kind === "round") {
    const a = Array.from({ length: 12 }, (_, i): V3 => [Math.cos(i / 12 * Math.PI * 2) * w * .5, 0, Math.sin(i / 12 * Math.PI * 2) * w * .5]);
    for (let i = 0; i < 12; i++) {
      const [p, q] = [a[i]!, a[(i + 1) % 12]!];
      s.face([[q[0], 0, q[2]], [p[0], 0, p[2]], [p[0], h, p[2]], [q[0], h, q[2]]], stone, .8 + .2 * Math.cos(i));
    }
    s.face(a.map((p): V3 => [p[0], h, p[2]]).reverse(), stone, 1.04);
    return;
  }
  block(s, -w / 2 - .09, 0, -d / 2 - .09, w + .18, h * .12, d + .18, stone);
  block(s, -w / 2, h * .12, -d / 2, w, h * .76, d, stone);
  block(s, -w / 2 - .07, h * .88, -d / 2 - .07, w + .14, h * .12, d + .14, stone);
}

/** Where a statue stands in the sink's local metres: its plinth's foot at (x, y, z), facing `yaw` (0 faces +x). */
export interface StatueAt { x: number; y: number; z: number; yaw: number }

function placed(sink: StatueSink, at: StatueAt): StatueSink {
  const c = Math.cos(at.yaw), s = Math.sin(at.yaw);
  return { face: (points, paint, light) => sink.face(points.map(([x, y, z]): V3 => [at.x + x * c - z * s, at.y + y, at.z + x * s + z * c]), paint, light) };
}

/** Draw a model on its plinth: the figure stands on the plinth's top. */
export function drawStatueModel(sink: StatueSink, model: StatueModel, at: StatueAt): void {
  const s = placed(sink, at), width = Math.max(.7, model.heightM * .3), depth = model.type === "equestrian" ? model.heightM * .85 : width;
  if (model.plinthM > 0) plinth(s, model.plinth, model.type === "equestrian" ? depth : width, width, model.plinthM);
  const up: StatueSink = { face: (points, paint, light) => s.face(points.map(([x, y, z]): V3 => [x, y + model.plinthM, z]), paint, light) };
  FIGURES[model.type](up, model.heightM, paints(model.type, model.finish));
}

/** Draw a statue by its record id. Throws on an unknown id, so a record can never silently go missing. */
export function drawStatue(sink: StatueSink, id: string, at: StatueAt): void {
  const model = statueModels[id];
  if (!model) throw Error("no statue model " + id);
  drawStatueModel(sink, model, at);
}

/** A sink over a solids in metres (a house's mesh: x east, y up, z south). */
export const solidsSink = (m: { face(points: [number, number, number][], paint: Material, light?: number): void }): StatueSink =>
  ({ face: (points, paint, light) => m.face(points.map((p): [number, number, number] => [p[0], p[1], p[2]]), paint, light) });

/** A sink over a cutaway's metre frame: local x is along u, local z along v, y up, all in metres. */
export function frameSink(f: { m: { face(points: [number, number, number][], paint: Material, light?: number): void }; base: number; at(uM: number, vM: number): Point2 }): StatueSink {
  return {
    face: (points, paint, light) => f.m.face(points.map(([u, y, v]): [number, number, number] => {
      const [x, z] = f.at(u, v);
      return [x, f.base + y / CITY_UNIT, z];
    }), paint, light),
  };
}
