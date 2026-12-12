// The lit room behind a window someone opens to lean out of (the street engine's applause): back and side walls, floor
// and ceiling, lit by the warm indoor light its pose asks for (windowLit), open toward +x, the wall it stands behind at x = 0 and its floor at y = 0. Drawn as a parked
// traffic body in map units, so the facade around the opened pane hides all but what the window shows.
import type { MeshSink } from "./city-mesh.ts";

// Its height and its panels' thickness. A narrow room (for a window near a corner) keeps inside the walls there.
const HIGH = 1.26, T = .03;

export function windowRoom(m: MeshSink, narrow = false): void {
  const WIDE = narrow ? .26 : .38, DEEP = narrow ? .3 : .44;
  const back = "#e9cfa8", side = "#d7b48a", floor = "#8c6240", ceiling = "#f1e2c8";
  m.box(-DEEP, 0, 0, T, HIGH, 2 * WIDE, back);
  for (const z of [-WIDE, WIDE]) m.box(-DEEP / 2 - .01, 0, z, DEEP, HIGH, T, side);
  m.box(-DEEP / 2 - .01, -T, 0, DEEP, T, 2 * WIDE, floor);
  m.box(-DEEP / 2 - .01, HIGH, 0, DEEP, T, 2 * WIDE, ceiling);
}
