// What the debug panel shows and Copy puts on the clipboard: one reading of the page, as lines of text ending in the
// link that opens it again.
import type { WorldCamera, WorldFacts, WorldProbe, WorldVec } from "../../worlds/contract/index.ts";
import type { DockReading } from "./debug-host.ts";
import type { DebugPointer } from "./pointer.ts";

export interface DebugReading {
  pointer: DebugPointer;
  projectName: string;
  dock: DockReading;
  camera: WorldCamera | null;
  cursor: { at: WorldVec; geo: readonly [number, number] | null } | null;
  selection: WorldProbe | null;
  url: string;
}

const fixed = (n: number, places = 2): string => n.toFixed(places);
export const vecText = (v: WorldVec | null | undefined): string => v ? v.map((n) => fixed(n)).join(", ") : "none";
export const geoText = (geo: readonly [number, number] | null | undefined): string =>
  geo ? `${fixed(Math.abs(geo[0]), 6)} ${geo[0] < 0 ? "S" : "N"}, ${fixed(Math.abs(geo[1]), 6)} ${geo[1] < 0 ? "W" : "E"}` : "";
export const factsText = (facts: WorldFacts | undefined): string =>
  facts ? Object.entries(facts).map(([key, value]) => key + "=" + String(value)).join(" ") : "";

// The rows the panel lists, as label and value; Copy prints the same rows.
export function readingRows(r: DebugReading): [string, string][] {
  const { pointer: p, camera: c, dock, cursor, selection: s } = r;
  const rows: [string, string][] = [
    ["Project", `${r.projectName} (${p.project}${p.template ? ", preset " + p.template : ""}${p.design ? ", design " + p.design : ""})`],
    ["City", p.city ?? "not a real map"],
    ["Tick", dock.tick === undefined ? "no session" : `${dock.tick} at ${dock.clock ?? "--:--"}, ${dock.running ? "playing" : "paused"}`
      + (p.blend !== undefined ? `, ${p.blend.toFixed(2)} of the way from ${dock.tick - 1}` : "")],
  ];
  if (c) {
    const across = c.width / c.scale;
    rows.push(
      ["Camera", `heading ${fixed(c.heading)} deg, pitch ${fixed(c.pitch)} deg, zoom ${fixed(c.zoom, 3)}, ${fixed(across, 1)} units across`],
      ["Target", vecText(c.target) + (c.eye ? "; eye " + vecText(c.eye) : "")],
      ["Scope", c.focus + (c.plan ? ", plan" : "")],
      ["Cutaway", c.open ? `${c.open} floor ${c.openFloor ?? 0}${c.room ? ", room " + c.room : ""}` : "none"],
    );
  }
  if (cursor) rows.push(["Cursor", vecText(cursor.at) + (cursor.geo ? " = " + geoText(cursor.geo) : "")]);
  if (s) {
    rows.push(["Selected", `${s.kind} ${s.id}${s.name ? ' "' + s.name + '"' : ""}`], ["At", vecText(s.at) + (s.place ? " in " + s.place : "")],
      ["Layer", s.layer ?? "scene"]);
    if (s.look && Object.keys(s.look).length) rows.push(["Look", factsText(s.look)]);
    if (s.pose && Object.keys(s.pose).length) rows.push(["Pose", factsText(s.pose)]);
  }
  return rows;
}

/** The text block Copy writes: a heading, the rows and the link. */
export function pointerText(r: DebugReading): string {
  return ["Noopolis debug pointer", ...readingRows(r).map(([label, value]) => (label + ":").padEnd(10) + value), "Open:".padEnd(10) + r.url].join("\n");
}
