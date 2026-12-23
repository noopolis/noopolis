// The plates of a road sign as the survey lists them, top to bottom: shape and colours by the traffic code's number
// (city-map-bake-survey-objects.ts packs each as one hexadecimal digit), with no lettering but the bars a shape needs.
import { rgb, type BackdropSink, type Rgb } from "./city-backdrop-sink.ts";

const RED = rgb("#b3262a"), BLUE = rgb("#1f5597"), WHITE = rgb("#e4e4de"), YELLOW = rgb("#e6b422"), BACK = rgb("#8d9294"), BLACK = rgb("#2a2b2c");
type Corner = readonly [y: number, z: number];

const regular = (sides: number, r: number, turn = 0): Corner[] =>
  Array.from({ length: sides }, (_, k): Corner => [r * Math.sin(turn + k * 2 * Math.PI / sides), r * Math.cos(turn + k * 2 * Math.PI / sides)]);
const box = (h: number, w: number): Corner[] => [[-h / 2, -w / 2], [-h / 2, w / 2], [h / 2, w / 2], [h / 2, -w / 2]];
const shrink = (corners: readonly Corner[], by: number): Corner[] => corners.map(([y, z]) => [y * by, z * by]);

// Each shape's height and its painted layers, the outermost first.
function plate(shape: number, round: number): { height: number; paint: [Corner[], Rgb][] } {
  const circle = regular(round, .3), up = regular(3, .44, Math.PI / 2), down = regular(3, .44, -Math.PI / 2), diamond = regular(4, .38);
  switch (shape) {
    case 1: return { height: .62, paint: [[circle, RED], [shrink(circle, .8), BLUE], [slash(1), RED]] };
    case 2: return { height: .6, paint: [[box(.56, .5), WHITE], [box(.52, .46), BLUE], [box(.3, .07).map(([y, z]) => [y, z + .05]), WHITE]] };
    case 3: return { height: .7, paint: [[up, RED], [shrink(up, .68), WHITE], [box(.18, .04).map(([y, z]) => [y - .02, z]), BLACK]] };
    case 4: return { height: .7, paint: [[down, RED], [shrink(down, .62), WHITE]] };
    case 5: return { height: .7, paint: [[regular(8, .34, Math.PI / 8), RED], [box(.1, .42), WHITE]] };
    case 6: return { height: .76, paint: [[diamond, WHITE], [shrink(diamond, .74), YELLOW]] };
    case 7: return { height: .62, paint: [[circle, RED], [shrink(circle, .76), WHITE], [box(.18, .05).map(([y, z]) => [y, z - .06]), BLACK], [box(.18, .05).map(([y, z]) => [y, z + .06]), BLACK]] };
    case 8: return { height: .62, paint: [[circle, RED], [box(.1, .42), WHITE]] };
    case 9: return { height: .62, paint: [[circle, BLUE], [box(.26, .05), WHITE]] };
    case 10: return { height: 1, paint: [[box(1, .25), WHITE], [box(.18, .25), RED], [box(.18, .25).map(([y, z]) => [y + .36, z]), RED], [box(.18, .25).map(([y, z]) => [y - .36, z]), RED]] };
    default: return { height: .24, paint: [[box(.21, .42), WHITE], [box(.03, .28), BLACK]] };
  }
}
const slash = (side: number): Corner[] => {
  const c = Math.SQRT1_2, w = .028, l = .25;
  return ([[-l, -w], [l, -w], [l, w], [-l, w]] as const).map(([a, b]): Corner => [c * (a - b) * side, c * (a + b)]);
};

/** Draws the plates facing against the traffic (-x), `x` along it, and returns the height of their top edge, in metres. */
export function signPlates(sink: BackdropSink, packed: number, sides: number, x = 0): number {
  const shapes: number[] = [];
  for (let rest = packed; rest; rest = Math.floor(rest / 16)) shapes.push(rest % 16);
  const plates = shapes.map((shape) => plate(shape, sides > 4 ? 16 : 8));
  const top = Math.max(2.65, 2.05 + plates.reduce((sum, { height }) => sum + height, 0));
  let y = top;
  for (const { height, paint } of plates) {
    const middle = y - height / 2;
    paint.forEach(([corners, color], k) => fan(sink, corners, x - .012 - k * .004, middle, color));
    fan(sink, paint[0]![0], x - .004, middle, BACK);
    y -= height;
  }
  return top;
}

function fan(sink: BackdropSink, corners: readonly Corner[], x: number, y: number, color: Rgb): void {
  for (let k = 1; k + 1 < corners.length; k++) {
    const [a, b, c] = [corners[0]!, corners[k]!, corners[k + 1]!];
    sink.triangle([x, y + a[0], a[1]], [x, y + b[0], b[1]], [x, y + c[0], c[1]], color, .92);
  }
}
