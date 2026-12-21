// A debug pointer: what the owner saw, packed into one URL parameter (`dbg`) so an engineer opens the same project,
// camera, cutaway, floor, tick and selection. The packing is versioned JSON with short keys in base64url: unknown keys
// are ignored and every field is optional, so a pointer copied today still opens after fields are added.
// Plain TypeScript with type-only imports: scripts/open-debug-pointer.ts runs it in Node.
import type { WorldPose, WorldVec } from "../../worlds/contract/index.ts";

export const POINTER_VERSION = 1;
export const POINTER_PARAM = "dbg";

export interface DebugSelection {
  kind: string;
  id: string;
  // The marker in canvas pixels and world units. Older links stored the object centre in at.
  point?: readonly [number, number] | undefined;
  at?: WorldVec | undefined;
  surface?: boolean | undefined;
}

export interface DebugPointer {
  version: number;
  project: string;
  name?: string | undefined;
  // The Library preset the project was made from, so a browser without the project makes it again.
  template?: string | undefined;
  // A short hash of the design, so a restore can tell when its copy differs.
  design?: string | undefined;
  city?: string | undefined;
  tick?: number | undefined;
  // Paused between ticks: how far the picture had blended from the tick before.
  blend?: number | undefined;
  pose?: WorldPose | undefined;
  // The window and the world canvas in CSS pixels; the canvas must match for the same framing.
  viewport?: readonly [number, number] | undefined;
  canvas?: readonly [number, number] | undefined;
  selection?: DebugSelection | undefined;
}

type Json = Record<string, unknown>;
const round = (n: number, places: number): number => Math.round(n * 10 ** places) / 10 ** places;
const num = (value: unknown): number | undefined => typeof value === "number" && Number.isFinite(value) ? value : undefined;
const str = (value: unknown): string | undefined => typeof value === "string" && value ? value : undefined;
const nums = (value: unknown, length: number): number[] | undefined =>
  Array.isArray(value) && value.length === length && value.every((n) => num(n) !== undefined) ? value.map(Number) : undefined;
const pair = (value: unknown): [number, number] | undefined => { const v = nums(value, 2); return v && [v[0] ?? 0, v[1] ?? 0]; };
const triple = (value: unknown): [number, number, number] | undefined => { const v = nums(value, 3); return v && [v[0] ?? 0, v[1] ?? 0, v[2] ?? 0]; };
const json = (value: unknown): Json | undefined => value && typeof value === "object" && !Array.isArray(value) ? value as Json : undefined;

function toBase64Url(text: string): string {
  let binary = "";
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): string | undefined {
  try {
    const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
    return new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
  } catch {
    return undefined;
  }
}

/** The pointer as the `dbg` parameter's value. */
export function encodePointer(pointer: DebugPointer): string {
  const { pose, selection: s } = pointer;
  const packed: Json = {
    v: POINTER_VERSION, p: pointer.project, n: pointer.name, tp: pointer.template, h: pointer.design, c: pointer.city, k: pointer.tick, b: pointer.blend === undefined || pointer.blend >= 1 ? undefined : round(pointer.blend, 4),
    vp: pointer.viewport, cv: pointer.canvas,
    ...(pose && {
      f: pose.focus, cam: [round(pose.yaw, 6), round(pose.tilt, 6), round(pose.zoom, 6), round(pose.pan[0], 3), round(pose.pan[1], 3)],
      a: pose.anchor?.map((n) => round(n, 4)), pl: pose.plan || undefined, cut: pose.cutaway ?? undefined,
      fp: pose.floorPlace ?? undefined, fl: pose.floor || undefined, rm: pose.room ?? undefined,
    }),
    ...(s && { s: { k: s.kind, i: s.id, x: s.point?.map((n) => round(n, 1)), a: s.at?.map((n) => round(n, s.surface ? 6 : 3)), hit: s.surface || undefined } }),
  };
  return toBase64Url(JSON.stringify(packed));
}

/** The pointer in a `dbg` value, or undefined when it is not one. Unknown keys are ignored and missing ones left out. */
export function decodePointer(value: string): DebugPointer | undefined {
  const text = fromBase64Url(value.trim());
  let raw: unknown;
  try { raw = text && JSON.parse(text); } catch { return undefined; }
  const packed = json(raw), project = str(packed?.["p"]);
  if (!packed || !project) return undefined;
  const cam = nums(packed["cam"], 5), focus = str(packed["f"]);
  const pose: WorldPose | undefined = cam && focus ? {
    focus, yaw: cam[0] ?? 0, tilt: cam[1] ?? 0, zoom: cam[2] ?? 1, pan: [cam[3] ?? 0, cam[4] ?? 0],
    anchor: triple(packed["a"]) ?? null, plan: packed["pl"] === true, cutaway: str(packed["cut"]) ?? null,
    floorPlace: str(packed["fp"]) ?? null, floor: num(packed["fl"]) ?? 0, room: str(packed["rm"]) ?? null,
  } : undefined;
  const s = json(packed["s"]), kind = str(s?.["k"]), id = str(s?.["i"]);
  const pointer: DebugPointer = { version: num(packed["v"]) ?? 1, project };
  const fields: Partial<DebugPointer> = {
    name: str(packed["n"]), template: str(packed["tp"]), design: str(packed["h"]), city: str(packed["c"]), tick: num(packed["k"]), blend: num(packed["b"]), pose,
    viewport: pair(packed["vp"]), canvas: pair(packed["cv"]),
    selection: kind && id ? { kind, id, point: pair(s?.["x"]), at: triple(s?.["a"]), ...(s?.["hit"] === true && { surface: true }) } : undefined,
  };
  for (const [key, field] of Object.entries(fields)) if (field !== undefined) Object.assign(pointer, { [key]: field });
  if (pointer.selection) for (const key of ["point", "at"] as const) if (pointer.selection[key] === undefined) delete pointer.selection[key];
  return pointer;
}

/** The link that opens a pointer: the page it was copied on, with `debug=1` and the pointer. */
export function pointerUrl(page: string, pointer: DebugPointer): string {
  const url = new URL(page);
  url.searchParams.set("project", pointer.project);
  url.searchParams.delete("place");
  url.searchParams.set("debug", "1");
  url.searchParams.set(POINTER_PARAM, encodePointer(pointer));
  return url.href;
}

/** The pointer in pasted text: a whole copied block, its link alone, or the bare `dbg` value. */
export function findPointer(text: string): { pointer: DebugPointer; url?: string } | undefined {
  for (const link of text.match(/https?:\/\/\S+|file:\/\/\S+/g) ?? []) {
    try {
      const value = new URL(link).searchParams.get(POINTER_PARAM), pointer = value ? decodePointer(value) : undefined;
      if (pointer) return { pointer, url: link };
    } catch { /* not a link after all */ }
  }
  const bare = /(?:dbg=)?([A-Za-z0-9_-]{16,})/.exec(text)?.[1], pointer = bare ? decodePointer(bare) : undefined;
  return pointer && { pointer };
}

/** A short hash of a design (FNV-1a over its JSON, without its id and name), to tell two copies apart. */
export function designHash<T extends { id: string; name: string }>(design: T): string {
  const text = JSON.stringify({ ...design, id: undefined, name: undefined });
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, "0");
}
