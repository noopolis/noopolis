import { CITY_UNIT } from "@noopolis/model";
import { hasStreetKit, placeFixture, type KitDetail, type Point2, type StreetFixture } from "../../../shared/layout/index.ts";
import { cityMesh } from "../../../shared/three/index.ts";
import type { BackdropSink } from "./city-backdrop-sink.ts";
import { streetFamily as family } from "../layout/street-dressing.ts";

type ObjectKind = "lamp" | "bench" | "bollard" | "bin";
const models = new Map<string, Float32Array>();

function model(name: StreetFixture, detail: KitDetail): Float32Array {
  const key = name + "/" + detail;
  let found = models.get(key);
  if (!found) {
    const mesh = cityMesh();
    placeFixture(mesh, name, [0, 0, 0], Math.PI / 2, { detail });
    found = Float32Array.from(mesh.vertices);
    models.set(key, found);
  }
  return found;
}

export function streetProp(sink: BackdropSink, kind: ObjectKind | "bike-rack" | "red-signal" | "green-signal",
  x: number, y: number, z: number, yaw = 0, scale = 1 / CITY_UNIT): boolean {
  const city = family(sink.city);
  if (!city || !hasStreetKit("near") || !hasStreetKit("far")) return false;
  const name: StreetFixture = kind === "bike-rack" || kind === "red-signal" || kind === "green-signal" ? kind : `${city}-${kind}`;
  sink.props.push({ near: model(name, "near"), far: model(name, "far"), at: [x, y, z], scale, yaw });
  return true;
}

export function railSpan(sink: BackdropSink, name: "railing" | "fence", start: Point2, end: Point2, bottom: number, finish: number,
  height: number): boolean {
  if (!family(sink.city) || !hasStreetKit("far")) return false;
  const dx = end[0] - start[0], dz = end[1] - start[1], length = Math.hypot(dx, dz);
  if (length < .001) return true;
  const count = Math.max(1, Math.round(length / (name === "railing" ? .6 : 1)));
  const vertices = model(name, "far"), scale = height / (name === "railing" ? .96 : 1.2);
  if (bottom === finish && hasStreetKit("near")) {
    const yaw = Math.atan2(dz, dx), near = model(name, "near"), widthScale = length / (count * scale);
    for (let span = 0; span < count; span++) {
      const t = (span + .5) / count;
      sink.props.push({ near, far: vertices, at: [start[0] + dx * t, bottom, start[1] + dz * t], scale, yaw, widthScale });
    }
    return true;
  }
  const [data, offset] = sink.room(count * vertices.length);
  let cursor = offset;
  for (let span = 0; span < count; span++) for (let index = 0; index < vertices.length; index += 6) {
    const along = (span + .5 + vertices[index]!) / count, across = vertices[index + 2]! * scale / length;
    data[cursor++] = start[0] + dx * along - dz * across;
    data[cursor++] = bottom + (finish - bottom) * along + vertices[index + 1]! * scale;
    data[cursor++] = start[1] + dz * along + dx * across;
    data[cursor++] = vertices[index + 3]!;
    data[cursor++] = vertices[index + 4]!;
    data[cursor++] = vertices[index + 5]!;
  }
  return true;
}
