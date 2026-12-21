// Typed access for the world tests: each helper fails the test instead of reading through a missing value.
import { parse } from "yaml";
import type { Person, ProjectFiles, Trip } from "@noopolis/model";
import { engineModule, type LiveSession, type SessionInput } from "../live/index.ts";

// The parts of a compiled Simfile world the tests read.
interface Gates { via: unknown[] }
export interface TestRoute {
  from: string;
  to: string;
  mode?: string;
  walk?: Gates;
  clearance?: Record<string, { body?: string; access: Gates; exit: Gates }>;
}
export interface TestWorld {
  clock: Record<string, string>;
  bodies?: Record<string, { service?: { line: string } }>;
  services?: Record<string, { mode: string }>;
  routes: Record<string, TestRoute>;
  presence: Record<string, string>;
  places: Record<string, unknown>;
  rules: Record<string, { when?: unknown }>;
  generators: Record<string, { variable: string }>;
}
export const readWorld = (source: string | undefined): TestWorld => parse(must(source, "a Simfile"));

export interface Engine {
  /** One world of the input's `ticks`, as `simfile run --local` plays it. */
  createSession(input: SessionInput): LiveSession;
  /** What the live dock plays: on and on when the design sets no length. */
  playSession(input: SessionInput): LiveSession;
}
// The bundled browser engine, loaded from its module text the way the worker runs it.
export async function loadEngine(): Promise<Engine> {
  const engine: Engine = await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"));
  return engine;
}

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

// The first item that matches.
export function find<T>(list: readonly T[], match: (item: T) => boolean, label = "a match"): T {
  const item = list.find(match);
  if (item === undefined) throw Error("Expected " + label);
  return item;
}

type Trips = [Trip, ...Trip[]];
const nonEmpty = (trips: Trip[] | undefined): trips is Trips => !!trips?.length;

// A person's own trips array, which the test expects to hold at least one trip.
export function tripsOf(person: Person | undefined): Trips {
  const trips = person?.trips;
  if (!nonEmpty(trips)) throw Error("Expected trips for " + (person?.id ?? "a missing person"));
  return trips;
}
