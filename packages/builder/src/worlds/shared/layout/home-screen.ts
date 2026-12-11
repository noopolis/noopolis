// A TV on the wall beside a sofa, turned toward it, with a games console on a shelf under it: a stand-in drawn in boxes
// until the interior kit has a model of its own. It records itself as a screen (`watch`), so a view shows its picture
// while someone sits before it and a dark screen otherwise (kit-use.ts). Room metres, the floor's top at FLOOR.
import { selfLit, type MeshSink } from "./city-solids.ts";

const FLOOR = .14, WIDE = .96, TALL = .56, LOW = 1.02;
// How far before the screen someone sits watching it.
export const SCREEN_REACH = 4.2;

/** Hangs the TV with its middle at (x, z), facing `heading` (the way a seat faces: +z is π / 2). */
export function wallScreen(m: MeshSink, x: number, z: number, heading: number): void {
  const c = Math.cos(heading), s = Math.sin(heading), yaw = heading - Math.PI / 2;
  const ahead = (d: number, along = 0): [number, number] => [x + c * d + s * along, z + s * d - c * along];
  const box = (d: number, along: number, y: number, w: number, h: number, depth: number, color: Parameters<MeshSink["box"]>[6]) => {
    const [bx, bz] = ahead(d, along);
    m.box(bx, y, bz, w, h, depth, color, yaw);
  };
  box(0, 0, LOW, WIDE, TALL, .05, "#1b1e22");
  m.figure("kit/tv/off");
  box(.027, 0, LOW + .025, WIDE - .05, TALL - .05, .004, "#121518");
  m.figure("kit/tv/on");
  // A game on: sky, hills, a path and the player's little figure, lit from within.
  box(.027, 0, LOW + .025, WIDE - .05, TALL - .05, .004, selfLit("#5aa4e6"));
  box(.03, 0, LOW + .025, WIDE - .05, .2, .004, selfLit("#4f9a4a"));
  box(.032, .18, LOW + .2, .24, .1, .004, selfLit("#6fbf5f"));
  box(.032, -.1, LOW + .06, .5, .04, .004, selfLit("#c9a56a"));
  box(.034, -.05, LOW + .1, .05, .09, .004, selfLit("#d9483b"));
  box(.032, -.3, LOW + .4, .09, .09, .004, selfLit("#ffe27a"));
  m.figure(null);
  // The shelf under it and the console on the shelf, its light on.
  box(.12, 0, LOW - .34, .62, .03, .26, "#6b5644");
  box(.12, .08, LOW - .31, .3, .06, .2, "#2a2d31");
  box(.225, .2, LOW - .28, .012, .012, .004, selfLit("#7cf07c"));
  m.fixture?.({ name: "tv", at: [x, FLOOR, z], heading, scale: [1, 1, 1], id: "kit/tv", watch: SCREEN_REACH });
}
