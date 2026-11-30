// Stop and station furniture carved in stone: a milestone with a lettered tablet for a stop, a tiled portico with a
// stone name tablet for a terminal. Same frame as the modern shelter: local +Z faces the stopped vehicle, and the
// pavement at Z=0 stays clear for the queue.
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import type { StreetDressing } from "./street-dressing.ts";

const stone = "#ddcfae", shade = "#b3a283", marble = "#efe4c9", groove = "#8d7556", tile = "#b8643f";

export function milestone(m: CitySolids, rail: boolean): void {
  if (rail) {
    // A low stone kerb to board from, and a stone bench behind it.
    m.box(0, -.16, 0, 2.36, .17, .68, shade);
    m.ground(0, .27, 2.29, .08, .014, "#cdb79a");
    for (const leg of [-.69, .69]) m.box(leg, .012, -.16, .16, .3, .2, "#c9b892");
    m.box(0, .31, -.16, 1.65, .09, .27, stone);
  }
  m.box(0, -.025, 0, .36, .08, .32, shade);
  m.box(0, .05, 0, .25, .92, .25, stone);
  m.box(0, .97, 0, .3, .07, .3, "#cdbd99");
  m.crown(0, 1.04, 0, .13, .1, "#d8c8a4");
  for (const side of [-1, 1]) {
    m.box(0, .44, side * .128, .19, .26, .012, marble);
    for (const y of [.5, .56, .62]) m.box(0, y, side * .136, .13, .016, .006, groove);
  }
}

// A row of columns at the back and one at each front corner, so riders queue and board between them.
export function portico(m: CitySolids, w: number, rail: boolean, name: string, dressing: StreetDressing | undefined): void {
  m.box(0, -.2, 0, w + .35, .19, 1.03, shade);
  m.box(0, -.012, 0, w + .39, .041, 1.07, "#ddd0b2");
  m.ground(0, .43, w + .22, .095, .034, "#cdb79a");
  const count = Math.max(3, Math.round(w / .9)), span = w + .05;
  const column = (x: number, z: number): void => {
    m.box(x, .03, z, .17, .08, .17, "#d3c4a0");
    m.box(x, .1, z, .12, 1.22, .12, marble);
    m.box(x, 1.31, z, .2, .07, .2, "#e2d3b2");
  };
  for (let i = 0; i <= count; i++) column(-span / 2 + span * i / count, -.42);
  for (const x of [-span / 2, span / 2]) column(x, .45);
  // Stone bench along the back wall of columns.
  for (const x of [-w * .22, w * .22]) m.box(x, .03, -.22, .14, .3, .22, "#c9b892");
  m.box(0, .33, -.22, w * .6, .07, .3, stone);
  m.box(0, 1.38, 0, w + .3, .14, 1.12, "#e8dbbd");
  const x = w * .5 + .14, root = 1.52, ridge = rail ? 1.86 : 1.76;
  m.face([[-x, root, -.6], [x, root, -.6], [x, ridge, 0], [-x, ridge, 0]], tile, .83);
  m.face([[-x, ridge, 0], [x, ridge, 0], [x, root, .6], [-x, root, .6]], tile);
  for (const end of [-x, x]) m.face([[end, root, -.6], [end, ridge, 0], [end, root, .6]], marble);
  // A stone name tablet standing on the ridge, lettered on both faces.
  for (const post of [-w * .3, w * .3]) m.box(post, ridge - .04, -.02, .08, .26, .08, shade);
  m.box(0, ridge + .18, -.02, w * .78, .4, .12, marble);
  if (dressing) for (const sign of [-1, 1]) dressing.boardName(m, name, { y: ridge + .26, z: -.02 + sign * .063, width: w * .7,
    height: .22, depth: 0, reverse: sign < 0, face: "#5f4630" });
}
