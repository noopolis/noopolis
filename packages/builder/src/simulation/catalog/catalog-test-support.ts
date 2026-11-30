// Typed helpers the catalog tests share.
import { parse } from "yaml";
import type { CanvasFrame, CanvasScene, Person, ProjectFiles, Trip } from "@noopolis/model";
import { isTile } from "@noopolis/model";

// A value the test expects to be present.
export function must<T>(value: T | null | undefined, label = "a value"): T {
  if (value === undefined || value === null) throw Error("Expected " + label);
  return value;
}

// A text file of a compiled project.
export function textFile(files: ProjectFiles, name: string): string {
  const value = files[name];
  if (typeof value !== "string") throw Error("Expected the text file " + name);
  return value;
}

// The item at index (negative counts from the end).
export function at<T>(list: readonly T[] | undefined, index: number): T {
  const item = list?.at(index);
  if (item === undefined) throw Error("Expected an item at " + index);
  return item;
}

// A person's trips, which the test expects to exist.
export const tripsOf = (person: Person | undefined): Trip[] => must(person?.trips, "trips");
// One trip of a person.
export const tripOf = (person: Person | undefined, index: number): Trip => at(tripsOf(person), index);

// The parts of a compiled Spawnfile the catalog tests read.
export interface Manifest {
  kind?: string;
  name: string;
  lead?: string;
  mode?: string;
  members: { id: string; ref: string }[];
  networks?: { id: string; rooms: { id: string; members: string[]; visibility: string; write_policy: string }[]; server: { listen: { port: number }; auth: { tokens: { agents: string[] }[] } } }[];
  runtime: { name: string; options: { engine?: string } };
  surfaces: { moltnet: { network: string; rooms: Record<string, unknown> }[] };
}
export const manifest = (files: ProjectFiles, name: string): Manifest => parse(textFile(files, name));

// The frame a team occupies in a scene.
export function frameIn(scene: CanvasScene, id: string): CanvasFrame {
  const box = scene.byId.get(id);
  if (!box || isTile(box)) throw Error("Expected a frame for " + id);
  return box;
}
