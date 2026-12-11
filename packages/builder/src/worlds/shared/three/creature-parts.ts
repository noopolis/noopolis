import type { Point } from "../layout/index.ts";
import type { GlbModels } from "./body-glb.ts";
import { bodyModels, loadedBodyModels } from "./body-models.ts";
import { illuminated, type MeshSink } from "./city-mesh.ts";
import { instanceEnamel, surfaceLight } from "./robot-body-geometry.ts";

export function creatureFile(name: "robot" | "birds" | "automata", near: boolean): GlbModels | undefined {
  return (near && bodyModels(name)) || bodyModels(name + "-far");
}

export function creatureLook(name: "birds" | "automata", key: string, fallback: (sink: MeshSink, close: boolean) => void, scale = 1) {
  const far = creatureFile(name, false), near = loadedBodyModels(name);
  return {
    tag: (far ? "/far" : "") + (near ? "/near" : ""),
    draw(sink: MeshSink, close: boolean): void {
      if (close && !near) bodyModels(name);
      const file = close && near || far;
      if (file) drawCreaturePart(sink, file, key, 0, 0, scale);
      else fallback(sink, close);
    },
  };
}

export function drawCreaturePart(sink: MeshSink, file: GlbModels, key: string, dx = 0, dy = 0, scale = 1): void {
  const part = file.meshes.get(key);
  if (!part) throw new Error("Missing creature part " + key);
  const { positions, indices, parts, partOf } = part;
  const paints = parts.map((name) => name === "enamel" ? instanceEnamel : name.startsWith("!") ? illuminated("#" + name.slice(1)) : name);
  const points: Point[] = [];
  for (let offset = 0; offset < positions.length; offset += 3) {
    points.push([dx + positions[offset]! * scale, dy + positions[offset + 1]! * scale, positions[offset + 2]! * scale]);
  }
  for (let index = 0; index < indices.length; index += 3) {
    const first = indices[index]!, start = points[first]!, next = points[indices[index + 1]!]!, end = points[indices[index + 2]!]!;
    sink.face([start, next, end], paints[partOf[first]!]!, Math.round(surfaceLight(start, next, end) * 40) / 40);
  }
}
