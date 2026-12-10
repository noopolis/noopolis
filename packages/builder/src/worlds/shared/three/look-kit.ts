// Shared parts of the body look models (look-*.ts): the model cache, a rounded ball, an id hash and palettes.
// Every model faces +X with its feet on y = 0 in the normalised frame of its gait (body-gait.ts). A part painted
// `tinted` takes the instance's paint (a shirt, a coat, a robot's enamel), so one model serves many colours.
import { cityMesh, illuminated, type CityMesh, type Material, type MeshSink } from "./city-mesh.ts";
import { finishTintedMesh, instanceEnamel, shell } from "./robot-body-geometry.ts";
import type { BodyGait } from "../layout/index.ts";

export const tinted = instanceEnamel;
export { illuminated };
export type { Material, MeshSink };

// What a look draws at one level of detail: far enough away, the plain model; close up, the near one.
export type LookDraw = (m: MeshSink, near: boolean) => void;

const models = new Map<string, CityMesh>();

/** The cached model of a look variant at one level of detail, with its gait for the shader. */
export function lookMesh(key: string, near: boolean, gait: BodyGait, draw: LookDraw): CityMesh {
  const full = key + (near ? "/near" : "/mid");
  let mesh = models.get(full);
  if (!mesh) {
    const sink = cityMesh();
    draw(sink, near);
    const radius = .22 + sink.faces.reduce((r, f) => Math.max(r, ...f.points.map((p) => Math.hypot(...p))), 0);
    mesh = finishTintedMesh(sink, radius);
    mesh.gait = gait;
    models.set(full, mesh);
  }
  return mesh;
}

/** A rounded lump centred at x, y, z with radii along x, y and z. */
export function ball(m: MeshSink, x: number, y: number, z: number, rx: number, ry: number, rz: number, paint: Material, sides = 8): void {
  shell(m, "y", [
    [x, y - ry, z, rx * .35, rz * .35], [x, y - ry * .62, z, rx * .86, rz * .86], [x, y, z, rx, rz],
    [x, y + ry * .62, z, rx * .86, rz * .86], [x, y + ry, z, rx * .35, rz * .35],
  ], paint, sides, .8);
}

/** A seeded 32-bit hash of an id and a salt, so each trait of a body varies on its own. */
export function idHash(id: string, salt = 0): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
  return h >>> 0;
}

export const pickOf = <T>(list: readonly T[], id: string, salt: number): T => list[idHash(id, salt) % list.length]!;

// Clothes and coats the instance paint picks from.
export const shirtColors = ["#3f6fb0", "#c9453f", "#e0b13a", "#3e8f62", "#efe9dc", "#2f3438", "#8a5aa8", "#e07a3e",
  "#5bb0c8", "#b8475f", "#6b7d3a", "#d99aa5", "#2e4a7a", "#9c8466", "#f2d24b", "#47a39a"] as const;
export const dogCoats = ["#c8964f", "#2a2523", "#7a4a2a", "#efe6d6", "#8c8c88", "#b5703a", "#d8b98a"] as const;
export const catCoats = ["#26231f", "#d9893f", "#8e8e8a", "#f1ece2", "#e3cfa6", "#6d5a48"] as const;
export const horseCoats = ["#6f4127", "#9a5a32", "#b9b4ab", "#2b2522", "#b89466"] as const;
export const pigeonGreys = ["#8c8f99", "#9a9aa3", "#767883", "#b7b4ad", "#857568"] as const;
export const robotPaints = ["#e0cda3", "#68c6c6", "#91b563", "#ebbe50", "#e88a62", "#7c9ee1", "#be90cf", "#cf8098", "#d9dee0"] as const;
