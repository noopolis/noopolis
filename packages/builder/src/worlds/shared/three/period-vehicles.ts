// Vehicles drawn by animals, for skins that dress modern lines in an older age: a covered carriage behind a pair of
// horses, and a heavy ox wagon. Each keeps the length of the vehicle it stands in for, so it fills the same stop.
import { illuminated, type MeshSink } from "./city-mesh.ts";
import { plank, team, timber, wheel } from "./vehicle-parts.ts";

const canvas = "#e9dcc0", canvasShade = "#dccdae", lacquer = "#8c3b2e", ochre = "#d9a441";

// A four-wheeled coach (a raeda) as long as a bus: a lacquered body under a canvas tilt, a driver's bench and a team.
export function carriage(m: MeshSink): void {
  const back = -2.05, front = .55, middle = (back + front) / 2, length = front - back;
  m.box(middle, .4, 0, length, .12, .98, timber);
  for (const x of [back + .4, front - .35]) for (const side of [-1, 1]) wheel(m, x, .4, side * .54, .4, .09, true, true);
  m.box(middle, .52, 0, length - .1, .42, .94, lacquer);
  m.box(middle, .9, 0, length - .08, .06, .96, ochre);
  for (const side of [-1, 1]) for (let x = back + .45; x < front - .3; x += .5) m.box(x, .62, side * .475, .26, .2, .01, "#5b2a22");
  // The tilt steps in towards its ridge, reading as a barrel roof from above.
  const tilt = middle - .12, tiltLength = length - .45;
  m.box(tilt, .96, 0, tiltLength, .32, .9, canvas);
  m.box(tilt, 1.28, 0, tiltLength, .1, .7, canvas);
  m.box(tilt, 1.38, 0, tiltLength, .06, .42, canvasShade);
  for (const x of [tilt - tiltLength / 2, tilt + tiltLength / 2]) m.box(x, .96, 0, .05, .42, .92, "#b49064");
  m.box(front - .15, .94, 0, .32, .07, .84, plank);
  m.box(front + .02, .5, 0, .12, .44, .8, timber);
  m.box(front + .05, 1.0, .44, .07, .12, .07, illuminated("#ffd58a"));
  team(m, 1.45, front, "horse", .3);
}

// A plank wagon (a plaustrum) on solid wheels with benches along its sides, behind a yoke of oxen. A train's wagon is
// as long as a train car, a tram's as long as a tram.
export function oxWagon(m: MeshSink, long: boolean): void {
  const total = long ? 5.86 : 4.04, back = -total / 2, front = total / 2 - 1.95, middle = (back + front) / 2, length = front - back;
  m.box(middle, .46, 0, length, .14, .86, plank);
  for (const side of [-1, 1]) {
    m.box(middle, .6, side * .4, length, .3, .06, "#bea078");
    m.box(middle, .72, side * .25, length - .3, .06, .16, timber);
    const axles = long ? [back + .55, middle, front - .55] : [back + .5, front - .5];
    for (const x of axles) wheel(m, x, .44, side * .44, .44, .1, false, true, true);
  }
  for (const end of [back, front]) m.box(end, .6, 0, .07, .3, .86, "#bea078");
  // Amphorae lashed down the middle.
  for (let x = back + .45; x < front - .3; x += .55) {
    m.box(x, .6, 0, .2, .3, .2, "#c47c50");
    m.box(x, .9, 0, .1, .1, .1, "#b06c44");
  }
  team(m, front + 1.15, front, "ox", .28);
}
