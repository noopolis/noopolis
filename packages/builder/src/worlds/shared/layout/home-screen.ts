// A TV on its stand beside a sofa, turned toward it, with a games console on the stand's shelf: the interior kit's
// `tv-unit` and `game-console`, boxes until the kit is in. It records itself as a screen (`watch`), so a view shows a
// game on it while someone sits before it and a dark screen otherwise (kit-use.ts). Room metres, the floor's top at FLOOR.
import { selfLit, type MeshSink } from "./city-solids.ts";
import { gamePicture } from "./home-pictures.ts";
import { fixtureContact, fixtureImage, fixtureSheet, placeFixture } from "./interior-kit.ts";

const FLOOR = .14, ID = "kit/tv";
// How far before the screen someone sits watching it.
export const SCREEN_REACH = 4.2;

/** How far from the wall the stand's middle stands when turned `turn` radians off square to the wall. */
export function screenInset(turn: number): number {
  const [w = 0, , d = 0] = fixtureSheet("tv-unit").size;
  return d / 2 * Math.abs(Math.cos(turn)) + w / 2 * Math.abs(Math.sin(turn)) + .02;
}

/** Stands the TV with its feet's middle at (x, z), facing `heading` (the way a seat faces: +z is π / 2). */
export function wallScreen(m: MeshSink, x: number, z: number, heading: number): void {
  const at: [number, number, number] = [x, FLOOR, z];
  if (placeFixture(m, "tv-unit", at, heading, { id: ID, watch: SCREEN_REACH })) {
    m.figure(`${ID}/on`);
    fixtureImage(m, "tv-unit", at, heading, gamePicture());
    m.figure(null);
    const shelf = fixtureContact("tv-unit", "shelf", at, heading);
    if (shelf) placeFixture(m, "game-console", shelf, heading);
    return;
  }
  standIn(m, x, z, heading);
}

// Boxes in the kit's measures: the stand, its shelf with the console, the screen dark or showing the game.
function standIn(m: MeshSink, x: number, z: number, heading: number): void {
  const c = Math.cos(heading), s = Math.sin(heading), yaw = heading - Math.PI / 2;
  const box = (d: number, y: number, w: number, h: number, depth: number, color: Parameters<MeshSink["box"]>[6]) =>
    m.box(x + c * d, FLOOR + y, z + s * d, w, h, depth, color, yaw);
  box(0, 0, 1.2, .5, .38, "#6b5644");
  box(.05, .5, .26, .05, .2, "#2a2d31");
  box(.16, .52, .012, .012, .004, selfLit("#7cf07c"));
  box(-.1, .6, .07, .3, .07, "#1b1e22");
  box(-.1, .62, 1.1, .64, .05, "#1b1e22");
  m.figure(`${ID}/off`);
  box(-.07, .65, 1.04, .58, .004, "#121518");
  m.figure(`${ID}/on`);
  box(-.07, .65, 1.04, .58, .004, selfLit("#5aa4e6"));
  box(-.068, .65, 1.04, .2, .004, selfLit("#4f9a4a"));
  m.figure(null);
}

/** A flush screen with the same playback figures as the freestanding set. */
export function mountedScreen(m: MeshSink, x: number, z: number, heading: number): void {
  const at: [number, number, number] = [x, FLOOR + .21, z];
  const yaw = heading - Math.PI / 2;
  m.fixture?.({ name: "tv-unit", at, heading, scale: [1, 1, .2], id: ID, watch: SCREEN_REACH });
  m.box(x - .05 * Math.cos(heading), at[1] + .56, z - .05 * Math.sin(heading), 1.16, .68, .06, "#191c20", yaw);
  m.figure(ID + "/off");
  m.box(x, at[1] + .594, z, 1.088, .612, .01, "#101419", yaw);
  m.figure(ID + "/on");
  fixtureImage(m, "tv-unit", at, heading, gamePicture());
  m.figure(null);
}
