import type { MeshSink } from "./city-solids.ts";

// Cross sections along a crescent. Alternate toasted bands with the lighter
// folds of dough. Tray and display share the same pastry at different scales.
export function croissant(m: MeshSink, x: number, y: number, z: number, size = 1): void {
  let prev: [number, number, number][] = [];
  for (let i = 0; i <= 16; i++) {
    const u = i / 8 - 1, r = (.005 + .029 * (1 - u * u)) * (i % 2 ? .82 : 1);
    const ring = Array.from({ length: 8 }, (_, j): [number, number, number] => {
      const a = j * Math.PI / 4;
      return [x + size * (.079 * u + .009 * Math.sin(a) * u), y + size * r * (1 + Math.cos(a)),
      z + size * (.055 * u * u - .022 + r * Math.sin(a))];
    });
    if (i) for (let j = 0; j < 8; j++) {
      const n = (j + 1) % 8;
      m.face([prev[j]!, ring[j]!, ring[n]!, prev[n]!], i % 2 ? "#cf7227" : "#f4b756", .83 + .15 * Math.cos(j * Math.PI / 4));
    }
    prev = ring;
  }
}

export function pastryShelf(m: MeshSink, x: number, y: number, z: number, kit: boolean, staffed: boolean): void {
  if (!kit) {
    m.box(x, y, z, .95, .06, .52, "#5e3827");
    for (const level of [.067, .2]) m.box(x, y + level, z, .9, .01, .46, "#dce3db");
    for (const side of [-.46, .46]) for (const end of [-.24, .24]) m.box(x + side, y, z + end, .016, .35, .016, "#bc8641");
    m.box(x, y + .35, z, .94, .012, .48, "#c8e0de");
  }
  for (const dx of [-.33, -.11, .11, .33]) {
    if (!staffed || dx !== -.33) croissant(m, x + dx, y + .21, z - .148);
    m.oval(x + dx, y + .078, z - .15, .068, .059, "#a9532e", 10);
    m.box(x + dx, y + .079, z - .15, .098, .041, .087, "#d08b48");
    m.oval(x + dx, y + .121, z - .15, .038, .034, "#902c32", 10);
  }
  // The solids pass is opaque. Draw the edges and reflections of the clear
  // pane, keeping the view of the pastries through its centre.
  for (const dx of [-.37, -.33, .24]) {
    const w = dx === -.37 ? .017 : .006;
    m.face([[x + dx, y + .087, z + .244], [x + dx + w, y + .087, z + .244],
    [x + dx + w + .095, y + .28, z + .244], [x + dx + .095, y + .28, z + .244]], "#ddf2ef");
  }
  m.box(x, y + .29, z + .244, .92, .005, .006, "#edf8fa");
  for (const dx of [-.45, .45]) m.box(x + dx, y + .06, z + .244, .005, .238, .006, "#edf8fa");
}
