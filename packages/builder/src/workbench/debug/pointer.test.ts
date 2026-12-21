import assert from "node:assert/strict";
import { test } from "vitest";
import { decodePointer, designHash, encodePointer, findPointer, pointerUrl, type DebugPointer } from "./pointer.ts";
import { pointerText, type DebugReading } from "./pointer-text.ts";

const full: DebugPointer = {
  version: 1, project: "amsterdam-x1", name: "Amsterdam", template: "society-amsterdam", design: "0badc0de", city: "amsterdam", tick: 1234,
  pose: { focus: "amsterdam-x1", yaw: 0.785398, tilt: 0.61, zoom: 2.4, pan: [12.5, -3.25], anchor: [10.5, 0, -20.25], plan: false,
    cutaway: "map/812", floorPlace: "map/812", floor: 2, room: "kitchen" },
  viewport: [1440, 900], canvas: [1180, 760],
  selection: { kind: "person", id: "ag-12", point: [640.5, 380], at: [1.25, 0, 3.5] },
};

// The packed form of `full` as this version writes it. A later version must keep opening it.
const V1 = "eyJ2IjoxLCJwIjoiYW1zdGVyZGFtLXgxIiwibiI6IkFtc3RlcmRhbSIsInRwIjoic29jaWV0eS1hbXN0ZXJkYW0iLCJoIjoiMGJhZGMwZGUiLCJjIjoiYW1zdGVyZGFtIiwiayI6MTIzNCwidnAiOlsxNDQwLDkwMF0sImN2IjpbMTE4MCw3NjBdLCJmIjoiYW1zdGVyZGFtLXgxIiwiY2FtIjpbMC43ODUzOTgsMC42MSwyLjQsMTIuNSwtMy4yNV0sImEiOlsxMC41LDAsLTIwLjI1XSwiY3V0IjoibWFwLzgxMiIsImZwIjoibWFwLzgxMiIsImZsIjoyLCJybSI6ImtpdGNoZW4iLCJzIjp7ImsiOiJwZXJzb24iLCJpIjoiYWctMTIiLCJ4IjpbNjQwLjUsMzgwXSwiYSI6WzEuMjUsMCwzLjVdfX0";

test("a pointer round-trips through its packed form", () => {
  assert.deepEqual(decodePointer(encodePointer(full)), full);
  const hit: DebugPointer = { ...full, selection: { ...full.selection!, surface: true, at: [147.281377, 8.341855, 34.185014] } };
  assert.deepEqual(decodePointer(encodePointer(hit)), hit);
  const paused: DebugPointer = { ...full, blend: 0.6234 };
  assert.deepEqual(decodePointer(encodePointer(paused)), paused);
  const bare: DebugPointer = { version: 1, project: "p" };
  assert.deepEqual(decodePointer(encodePointer(bare)), bare);
});

test("a pointer packed by version 1 still opens", () => {
  assert.equal(encodePointer(full), V1, "the packed form changed: keep decoding V1 and add a new golden for the new form");
  assert.deepEqual(decodePointer(V1), full);
});

test("unknown fields are ignored and broken ones left out", () => {
  const packed = (value: object): string => Buffer.from(JSON.stringify(value)).toString("base64url");
  const later = decodePointer(packed({ v: 7, p: "p", k: 40, zz: { new: true }, cam: [1, 2], s: { k: "tree" }, vp: [1, "x"] }));
  assert.deepEqual(later, { version: 7, project: "p", tick: 40 });
  assert.equal(decodePointer(packed({ k: 40 })), undefined, "a pointer names its project");
  assert.equal(decodePointer("not a pointer"), undefined);
  assert.equal(decodePointer(""), undefined);
});

test("a pointer is found in a pasted block, its link or its bare value", () => {
  const url = pointerUrl("http://localhost:5199/canvas?project=old&place=x#world", full);
  const link = new URL(url);
  assert.equal(link.searchParams.get("project"), "amsterdam-x1");
  assert.equal(link.searchParams.get("place"), null);
  assert.equal(link.searchParams.get("debug"), "1");
  assert.equal(link.hash, "#world");
  assert.deepEqual(findPointer("Noopolis debug pointer\nTick: 3\nOpen:     " + url + "\n")?.pointer, full);
  assert.equal(findPointer(url)?.url, url);
  assert.deepEqual(findPointer("dbg=" + V1)?.pointer, full);
  assert.equal(findPointer("nothing here"), undefined);
});

test("the design hash ignores the project's id and name and nothing else", () => {
  const a = { id: "a", name: "A", people: [{ id: "p1" }] };
  assert.equal(designHash(a), designHash({ ...a, id: "b", name: "B" }));
  assert.notEqual(designHash(a), designHash({ ...a, people: [{ id: "p2" }] }));
  assert.match(designHash(a), /^[0-9a-f]{8}$/);
});

test("the copied text lists the reading and ends with the link", () => {
  const reading: DebugReading = {
    pointer: full, projectName: "Amsterdam", dock: { tick: 1234, clock: "07:42", running: false, busy: false },
    camera: { ...full.pose!, width: 1180, height: 760, scale: 4, heading: 45, pitch: 35, target: [1, 0, 2], open: "map/812", openFloor: 2 },
    cursor: { at: [1, 0, 2], geo: [52.37, 4.89] },
    selection: { kind: "person", id: "ag-12", name: "Anna", at: [1.25, 0, 3.5], layer: "scene", look: { look: "person" }, pose: { posture: "stand" } },
    url: "http://localhost:5199/canvas?dbg=x",
  };
  const text = pointerText(reading);
  for (const part of ["Tick:     1234 at 07:42, paused", "Cutaway:  map/812 floor 2, room kitchen", "52.370000 N, 4.890000 E",
    'person ag-12 "Anna"', "Look:     look=person", "Pose:     posture=stand"]) assert.ok(text.includes(part), part + " in\n" + text);
  assert.ok(text.endsWith("Open:     http://localhost:5199/canvas?dbg=x"));
});
