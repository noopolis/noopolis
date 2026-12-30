// Adapt the existing compact SUV in its final road coordinates. The patrol
// keeps its installed cabin, glass and lights. Wheels use the fleet rig.
import { writeFileSync } from "node:fs";
import { MeshoptSimplifier } from "meshoptimizer";
import { loadCarModel, type CarLod } from "../src/worlds/shared/three/street-car-models.ts";
import { streetCarPart } from "../src/worlds/shared/three/street-car-paint.ts";
import * as close from "../src/worlds/shared/three/street-car-close.ts";

const level = process.argv[2] as CarLod;
const { body, glass } = await loadCarModel("suv-compact-b", level === "near" ? "close" : level, true);
const pigments = ["paint", "plate_yellow", "chrome", "headlight", "taillight", "glass", "interior", "trim",
  ...Object.keys(close.CLOSE_PARTS).map(name => name.slice(4))];
const ids = new Map(pigments.map(name => [streetCarPart("car_" + name, close), name]));
interface Part { p: number[]; i: number[] }
const result: Record<string, Part> = {};
await MeshoptSimplifier.ready;
for (const mesh of [body, glass]) {
  if (!mesh) continue;
  const points = mesh.getAttribute("position"), rows = mesh.getAttribute("carPart"), tri = mesh.getIndex()!;
  const lookup = new Map<number, number>();
  for (let k = 0; k < tri.count; k++) {
    const index = tri.getX(k), key = ids.get(rows.getX(index));
    if (!key || key === "disc") continue;
    if (level === "near" && ["piping", "dial", "print", "needle", "webbing", "bulb", "welt"].includes(key)) continue;
    const part = result[key] ??= { p: [], i: [] };
    if (!lookup.has(index)) {
      lookup.set(index, part.p.length / 3);
      part.p.push(points.getZ(index) * 4.65 / 4.62, points.getY(index) * 1.712 / 1.64, -points.getX(index) * 1.914 / 1.88);
    }
    part.i.push(lookup.get(index)!);
  }
  mesh.dispose();
}
for (const [name, part] of Object.entries(result)) {
  const fine = ["paint", "window", "trim", "taillight", "headlight", "lens"].includes(name);
  if (level === "close" && fine || level === "far" || level === "mid") continue;
  const threshold = level === "close" ? .002 : fine ? .003 : .012;
  const [index] = MeshoptSimplifier.simplify(Uint32Array.from(part.i), Float32Array.from(part.p), 3, 0, threshold, ["ErrorAbsolute"]);
  part.i = [...index];
}
writeFileSync(process.argv[3]!, JSON.stringify(result, (_, v: unknown) => typeof v === "number" ? Math.round(v * 1e5) / 1e5 : v));
