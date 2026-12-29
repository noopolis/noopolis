// The plates of a road sign as the survey lists them, top to bottom, with the pictures of the German traffic code
// (city-map-bake-survey-objects.ts packs which), and the name plates of the streets. A plate lies in up and right as
// the driver sees it, in metres.
import { SIGN_STEP, SURVEY_SIGNS, type SurveySign } from "../layout/city-map-survey.ts";
import { cityMesh, drawSignLine, measureSign } from "../../../shared/three/index.ts";
import { rgb, type BackdropSink, type Point3, type Rgb } from "./city-backdrop-sink.ts";

const RED = rgb("#b3262a"), BLUE = rgb("#1f5597"), WHITE = rgb("#e4e4de"), YELLOW = rgb("#e6b422"), BACK = rgb("#8d9294"), BLACK = rgb("#2a2b2c"), GREY = rgb("#7e8385");
export type Corner = readonly [up: number, right: number];
export type Piece = readonly [ring: readonly Corner[], color: Rgb];

const regular = (sides: number, r: number, turn = 0, [y, z]: Corner = [0, 0]): Corner[] =>
  Array.from({ length: sides }, (_, k): Corner => [y + r * Math.sin(turn + k * 2 * Math.PI / sides), z + r * Math.cos(turn + k * 2 * Math.PI / sides)]);
const box = (h: number, w: number, [y, z]: Corner = [0, 0]): Corner[] => [[y - h / 2, z - w / 2], [y - h / 2, z + w / 2], [y + h / 2, z + w / 2], [y + h / 2, z - w / 2]];
const shrink = (corners: readonly Corner[], by: number): Corner[] => corners.map(([y, z]) => [y * by, z * by]);
const flip = (pieces: readonly Piece[]): Piece[] => pieces.map(([ring, color]) => [ring.map(([y, z]): Corner => [y, -z]).reverse(), color]);
const at = (pieces: readonly Piece[], up: number, right: number, by = 1): Piece[] => pieces.map(([ring, color]) => [ring.map(([y, z]): Corner => [up + y * by, right + z * by]), color]);

/** A stroke through some points, this wide. */
function stroke(points: readonly Corner[], wide: number, color: Rgb): Piece[] {
  return points.slice(1).map((b, i): Piece => {
    const a = points[i]!, dy = b[0] - a[0], dz = b[1] - a[1], half = wide / 2 / (Math.hypot(dy, dz) || 1);
    return [[[a[0] - dz * half, a[1] + dy * half], [b[0] - dz * half, b[1] + dy * half], [b[0] + dz * half, b[1] - dy * half], [a[0] + dz * half, a[1] - dy * half]], color];
  });
}
/** A stroke that ends in an arrow's head. */
function arrow(points: readonly Corner[], wide: number, color: Rgb): Piece[] {
  const tip = points.at(-1)!, before = points.at(-2)!, length = Math.hypot(tip[0] - before[0], tip[1] - before[1]), y = (tip[0] - before[0]) / length, z = (tip[1] - before[1]) / length;
  const neck: Corner = [tip[0] - y * wide * 1.7, tip[1] - z * wide * 1.7], side = wide * 1.5;
  return [...stroke([...points.slice(0, -1), neck], wide, color), [[tip, [neck[0] - z * side, neck[1] + y * side], [neck[0] + z * side, neck[1] - y * side]], color]];
}
/** Letters round the middle with their foot at `up`, no wider than `room`. */
export function text(words: string, up: number, height: number, room: number, color: Rgb): Piece[] {
  const mesh = cityMesh();
  drawSignLine(mesh, words, { y: up, height, width: room, depth: 0 });
  return mesh.faces.map(({ points }): Piece => [points.map(([x = 0, y = 0]): Corner => [y, x]), color]);
}

const ring = (y: number, z: number, r: number, wide: number, color: Rgb): Piece[] =>
  stroke([...regular(10, r, 0, [y, z]), [y, z + r]], wide, color);
export function bicycle(color: Rgb): Piece[] {
  const back: Corner = [-.06, -.13], front: Corner = [-.06, .13], crank: Corner = [-.06, -.02], saddle: Corner = [.08, -.06], head: Corner = [.08, .08];
  return [...ring(...back, .075, .018, color), ...ring(...front, .075, .018, color), ...stroke([back, crank, saddle, back], .018, color),
    ...stroke([crank, head, saddle], .018, color), ...stroke([front, [.12, .07], [.12, .11]], .018, color), ...stroke([[.1, -.09], [.1, -.03]], .022, color)];
}
function person(color: Rgb): Piece[] {
  return [[regular(8, .034, 0, [.16, 0]), color], [box(.13, .07, [.06, 0]), color], ...stroke([[0, 0], [-.09, .04], [-.18, .05]], .03, color),
    ...stroke([[0, 0], [-.09, -.03], [-.18, -.07]], .03, color), ...stroke([[.11, 0], [.02, .07]], .022, color), ...stroke([[.11, 0], [.02, -.06]], .022, color)];
}
function car(color: Rgb): Piece[] {
  return [[box(.07, .3), color], [[[.03, -.1], [.03, .1], [.1, .06], [.1, -.06]], color], [regular(8, .034, 0, [-.04, -.09]), color], [regular(8, .034, 0, [-.04, .09]), color]];
}
function truck(color: Rgb): Piece[] {
  return [[box(.13, .2, [.03, -.05]), color], [box(.09, .08, [.01, .11]), color], [regular(8, .03, 0, [-.05, -.09]), color], [regular(8, .03, 0, [-.05, .09]), color]];
}
function bus(color: Rgb, window: Rgb): Piece[] {
  return [[box(.18, .34, [.02, 0]), color], [box(.06, .28, [.05, 0]), window], [regular(8, .034, 0, [-.08, -.1]), color], [regular(8, .034, 0, [-.08, .1]), color]];
}

const SIDES = 16, circle = regular(SIDES, .3), up = regular(3, .44, Math.PI / 2), down = regular(3, .44, -Math.PI / 2), diamond = regular(4, .38);
const blue: Piece[] = [[circle, WHITE], [shrink(circle, .95), BLUE]], ringed: Piece[] = [[circle, RED], [shrink(circle, .78), WHITE]];
const warning: Piece[] = [[up, RED], [shrink(up, .7), WHITE]];
const field = (h: number, w: number, color: Rgb, edge = WHITE): Piece[] => [[box(h, w), edge], [box(h - .03, w - .03), color]];
const halt: Piece[] = [[circle, RED], [shrink(circle, .8), BLUE]], c = Math.SQRT1_2;
const slash = (side: number): Piece[] => stroke([[-.25 * c * side, -.25 * c], [.25 * c * side, .25 * c]], .05, RED);
const note = (pieces: readonly Piece[] = [], h = .24): Plate => ({ height: h + .03, paint: [...field(h, .42, WHITE, BLACK), ...pieces] });
const plain = (height: number, paint: readonly Piece[]): Plate => ({ height, paint });
const crossed = (h: number, w: number): Piece[] => stroke([[-h, -w], [h, w]], .05, GREY);

interface Plate { height: number; paint: readonly Piece[] }
const PLATES: Record<SurveySign, () => Plate> = {
  "no-stopping": () => plain(.62, [...halt, ...slash(1), ...slash(-1)]),
  "no-parking": () => plain(.62, [...halt, ...slash(-1)]),
  parking: () => plain(.62, [...field(.6, .6, BLUE), ...text("P", -.16, .36, .4, WHITE)]),
  yield: () => plain(.7, [[down, RED], [shrink(down, .62), WHITE]]),
  stop: () => plain(.7, [[regular(8, .34, Math.PI / 8), WHITE], [regular(8, .32, Math.PI / 8), RED], ...text("STOP", -.09, .19, .54, WHITE)]),
  priority: () => plain(.76, [[diamond, WHITE], [shrink(diamond, .74), YELLOW]]),
  "priority-end": () => plain(.76, [[diamond, WHITE], [shrink(diamond, .74), YELLOW], ...stroke([[-.2, -.2], [.2, .2]], .07, GREY)]),
  "priority-next": () => plain(.82, [...warning, ...arrow([[-.16, 0], [.16, 0]], .05, BLACK), ...stroke([[-.04, -.12], [-.04, .12]], .03, BLACK)]),
  "no-entry": () => plain(.62, [[circle, RED], [box(.1, .42), WHITE]]),
  closed: () => plain(.62, ringed),
  "no-motors": () => plain(.62, [...ringed, ...at(car(BLACK), -.05, 0)]),
  "no-trucks": () => plain(.62, [...ringed, ...at(truck(BLACK), 0, 0)]),
  "no-bicycles": () => plain(.62, [...ringed, ...at(bicycle(BLACK), 0, 0, .85)]),
  "no-foot": () => plain(.62, [...ringed, ...at(person(BLACK), 0, 0, .9)]),
  "speed-10": () => plain(.62, [...ringed, ...text("10", -.12, .24, .36, BLACK)]),
  "speed-20": () => plain(.62, [...ringed, ...text("20", -.12, .24, .36, BLACK)]),
  "speed-30": () => plain(.62, [...ringed, ...text("30", -.12, .24, .36, BLACK)]),
  "speed-50": () => plain(.62, [...ringed, ...text("50", -.12, .24, .36, BLACK)]),
  "zone-30": () => plain(.64, [...field(.62, .62, WHITE, BLACK), ...at([...ringed, ...text("30", -.12, .24, .36, BLACK)], .08, 0, .66), ...text("ZONE", -.27, .1, .5, BLACK)]),
  "zone-30-end": () => plain(.64, [...field(.62, .62, WHITE, BLACK), ...at([[circle, GREY], [shrink(circle, .78), WHITE], ...text("30", -.12, .24, .36, GREY)], .08, 0, .66), ...text("ZONE", -.27, .1, .5, GREY), ...crossed(.27, .27)]),
  "zone-no-stopping": () => plain(.64, [...field(.62, .62, WHITE, BLACK), ...at([...halt, ...slash(-1)], .08, 0, .66), ...text("ZONE", -.27, .1, .5, BLACK)]),
  bicycle: () => plain(.62, [...blue, ...at(bicycle(WHITE), 0, 0)]),
  "foot-and-bicycle": () => plain(.62, [...blue, ...at(person(WHITE), .13, 0, .6), ...stroke([[0, -.27], [0, .27]], .02, WHITE), ...at(bicycle(WHITE), -.12, 0, .8)]),
  "foot-or-bicycle": () => plain(.62, [...blue, ...at(bicycle(WHITE), 0, -.135, .62), ...stroke([[-.27, 0], [.27, 0]], .02, WHITE), ...at(person(WHITE), 0, .13, .7)]),
  foot: () => plain(.62, [...blue, ...person(WHITE)]),
  bus: () => plain(.62, [...blue, ...bus(WHITE, BLUE)]),
  right: () => plain(.62, [...blue, ...arrow([[0, -.2], [0, .22]], .07, WHITE)]),
  left: () => plain(.62, [...blue, ...arrow([[0, .2], [0, -.22]], .07, WHITE)]),
  "turn-right": () => plain(.62, [...blue, ...arrow([[-.2, -.08], [.05, -.08], [.05, .2]], .07, WHITE)]),
  "turn-left": () => plain(.62, [...blue, ...flip(arrow([[-.2, -.08], [.05, -.08], [.05, .2]], .07, WHITE))]),
  straight: () => plain(.62, [...blue, ...arrow([[-.2, 0], [.22, 0]], .07, WHITE)]),
  "straight-right": () => plain(.62, [...blue, ...arrow([[-.2, -.05], [.22, -.05]], .06, WHITE), ...arrow([[-.06, -.05], [-.06, .2]], .06, WHITE)]),
  "straight-left": () => plain(.62, [...blue, ...flip([...arrow([[-.2, -.05], [.22, -.05]], .06, WHITE), ...arrow([[-.06, -.05], [-.06, .2]], .06, WHITE)])]),
  "pass-right": () => plain(.62, [...blue, ...arrow([[.16, -.16], [-.17, .17]], .07, WHITE)]),
  "pass-left": () => plain(.62, [...blue, ...arrow([[.16, .16], [-.17, -.17]], .07, WHITE)]),
  roundabout: () => plain(.62, [...blue, ...[0, 1, 2].flatMap((k) => arrow([0, 1, 2, 3].map((n): Corner => [.15 * Math.sin((k * 4 - n) * Math.PI / 6), .15 * Math.cos((k * 4 - n) * Math.PI / 6)]), .045, WHITE))]),
  "one-way-right": () => plain(.32, [...field(.3, .8, BLUE), ...arrow([[0, -.36], [0, .37]], .09, WHITE), ...text("Einbahnstraße", -.024, .05, .56, BLUE)]),
  "one-way-left": () => plain(.32, [...field(.3, .8, BLUE), ...arrow([[0, .36], [0, -.37]], .09, WHITE), ...text("Einbahnstraße", -.024, .05, .56, BLUE)]),
  "cycle-street": () => plain(.64, [...field(.62, .62, WHITE, BLACK), ...at([...blue, ...bicycle(WHITE)], .07, 0, .68), ...text("Fahrradstraße", -.25, .08, .52, BLACK)]),
  "cycle-street-end": () => plain(.64, [...field(.62, .62, WHITE, BLACK), ...at([[circle, GREY], ...bicycle(WHITE)], .07, 0, .68), ...text("Fahrradstraße", -.25, .08, .52, GREY), ...crossed(.27, .27)]),
  "foot-zone": () => plain(.64, [...field(.62, .62, WHITE, BLACK), ...at([...blue, ...person(WHITE)], .08, 0, .66), ...text("ZONE", -.27, .1, .5, BLACK)]),
  "living-street": () => plain(.52, [...field(.5, .76, BLUE), ...at(person(WHITE), 0, -.2, 1), ...at(person(WHITE), -.05, -.04, .65), [box(.3, .16, [.02, .24]), WHITE], [[[.17, .14], [.17, .34], [.23, .24]], WHITE], ...at(car(WHITE), -.18, .12, .6)]),
  crossing: () => plain(.62, [...field(.6, .6, BLUE), [[[-.22, -.25], [-.22, .25], [.22, 0]], WHITE], ...at(person(BLACK), -.05, 0, .7), ...[-.12, -.04, .04, .12].map((z): Piece => [box(.03, .05, [-.2, z]), BLACK])]),
  "dead-end": () => plain(.62, [...field(.6, .6, BLUE), [box(.36, .1, [-.08, 0]), WHITE], [box(.1, .34, [.14, 0]), RED]]),
  tram: () => plain(.62, [[regular(SIDES, .3), GREY], [regular(SIDES, .29), YELLOW], [regular(SIDES, .25), rgb("#2c6b4a")], [regular(SIDES, .22), YELLOW], ...text("H", -.12, .24, .3, rgb("#2c6b4a"))]),
  taxi: () => plain(.62, [...halt, ...slash(1), ...slash(-1), ...at([[box(.14, .42), WHITE], ...text("TAXI", -.05, .1, .36, BLACK)], 0, 0)]),
  danger: () => plain(.7, [...warning, [box(.17, .045, [.04, 0]), BLACK], [box(.045, .045, [-.1, 0]), BLACK]]),
  children: () => plain(.7, [...warning, ...at(person(BLACK), -.03, -.06, .75), ...at(person(BLACK), -.06, .09, .55)]),
  walkers: () => plain(.7, [...warning, ...at(person(BLACK), -.03, 0, .85)]),
  roadworks: () => plain(.7, [...warning, ...at(person(BLACK), -.03, -.03, .75), ...stroke([[.05, 0], [-.12, .1]], .025, BLACK), [[[-.15, .04], [-.15, .2], [-.08, .12]], BLACK]]),
  "two-way": () => plain(.7, [...warning, ...arrow([[-.13, .06], [.11, .06]], .035, BLACK), ...arrow([[.11, -.06], [-.13, -.06]], .035, BLACK)]),
  "bicycles-cross": () => plain(.7, [...warning, ...at(bicycle(BLACK), -.05, 0, .85)]),
  signals: () => plain(.7, [...warning, [box(.27, .1), BLACK], [regular(8, .032, 0, [.08, 0]), RED], [regular(8, .032), YELLOW], [regular(8, .032, 0, [-.08, 0]), rgb("#2c8a55")]]),
  beacon: () => plain(1.02, [[box(1, .25), WHITE], ...[-.36, 0, .36].map((y): Piece => [[[y - .15, -.125], [y + .1, .125], [y + .25 - .1, .125], [y + .02, -.125]], RED])]),
  barrier: () => plain(.27, [[box(.25, 1), WHITE], ...[-.4, 0, .4].map((z): Piece => [box(.25, .2, [0, z]), RED])]),
  direction: () => plain(.32, [[[[-.15, -.42], [-.15, .34], [0, .44], [.15, .34], [.15, -.42]], BLACK], [[[-.135, -.405], [-.135, .332], [0, .42], [.135, .332], [.135, -.405]], YELLOW]]),
  "note-left": () => note(arrow([[0, .15], [0, -.15]], .04, BLACK)),
  "note-right": () => note(arrow([[0, -.15], [0, .15]], .04, BLACK)),
  "note-both": () => note([...arrow([[0, 0], [0, .17]], .04, BLACK), ...arrow([[0, 0], [0, -.17]], .04, BLACK)]),
  "note-bicycle": () => note([...at(bicycle(BLACK), .045, 0, .5), ...text("frei", -.09, .055, .3, BLACK)]),
  "note-bicycle-both": () => note([...at(bicycle(BLACK), -.03, 0, .5), ...arrow([[.075, 0], [.075, .14]], .02, BLACK), ...arrow([[.075, 0], [.075, -.14]], .02, BLACK)]),
  "note-bus": () => note([...at(bus(BLACK, WHITE), .045, 0, .5), ...text("frei", -.09, .055, .3, BLACK)]),
  "note-car": () => note(at(car(BLACK), -.02, 0)),
  "note-wheelchair": () => note([[regular(8, .02, 0, [.085, -.02]), BLACK], ...stroke([[.06, -.02], [-.01, -.015], [-.01, .04], [-.07, .06]], .022, BLACK), ...ring(-.035, -.015, .05, .014, BLACK)]),
  "note-hours": () => note(text("16-18 h", -.045, .09, .36, BLACK)),
  "note-weekdays": () => note([...text("Mo-Fr", .02, .07, .36, BLACK), ...text("16-18 h", -.09, .07, .36, BLACK)]),
  "note-residents": () => note([...text("Anlieger", .02, .07, .36, BLACK), ...text("frei", -.09, .07, .36, BLACK)]),
  "note-delivery": () => note([...text("Lieferverkehr", .02, .07, .36, BLACK), ...text("frei", -.09, .07, .36, BLACK)]),
  "note-verge": () => note([...text("auf dem", .02, .06, .36, BLACK), ...text("Seitenstreifen", -.08, .06, .36, BLACK)]),
  "note-end": () => note(text("Ende", -.045, .09, .36, BLACK)),
  "note-taxi": () => note(text("TAXI", -.045, .09, .36, BLACK)),
  note: () => note([[box(.025, .28, [.045, 0]), BLACK], [box(.025, .2, [-.045, 0]), BLACK]]),
};
// A stopping or parking sign's own small arrow: where the stretch it rules begins, ends or goes on.
const ARROWS: readonly (readonly Piece[])[] = [[], ...[[-.12], [.12], [-.12, .12]].map((ends) => ends.flatMap((z) => arrow([[0, 0], [0, z]], .03, WHITE)))];

const plates = new Map<number, Plate>();
function plateOf(code: number): Plate {
  let made = plates.get(code);
  if (!made) {
    const kind = SURVEY_SIGNS[(code >> 2) - 1] ?? "note", { height, paint } = PLATES[kind](), turn = code & 3;
    plates.set(code, (made = { height, paint: [...paint, ...at(ARROWS[turn]!, kind === "parking" ? -.22 : 0, 0)] }));
  }
  return made;
}

// Hands over a picture's triangles; every new colour lies a little farther out than the last.
function draw(sink: BackdropSink, pieces: readonly Piece[], place: (corner: Corner, out: number) => Point3): void {
  let out = 0, last: Rgb | undefined;
  for (const [corners, color] of pieces) {
    if (last && color !== last) out += .003;
    last = color;
    for (let i = 1; i + 1 < corners.length; i++) sink.triangle(place(corners[0]!, out), place(corners[i]!, out), place(corners[i + 1]!, out), color, .92);
  }
}

/** Draws the plates facing against the traffic (-x), `x` along it, and returns the height of their top edge, in metres. */
export function signPlates(sink: BackdropSink, packed: number, x = 0): number {
  const all: Plate[] = [];
  for (let rest = packed; rest; rest = Math.floor(rest / SIGN_STEP)) all.push(plateOf(rest % SIGN_STEP));
  const top = Math.max(2.65, 2.05 + all.reduce((sum, { height }) => sum + height, 0));
  let y = top;
  for (const { height, paint } of all) {
    const middle = y - height / 2;
    draw(sink, paint, ([v, u], out) => [x - .012 - out, middle + v, u]);
    draw(sink, [[paint[0]![0], BACK]], ([v, u]) => [x - .004, middle + v, u]);
    y -= height;
  }
  return top;
}

const NAME_HEIGHT = .26, LETTERS = .125;
/** Draws a street's name plate along x with its foot at `y`, read from both sides, beginning `from` metres off its post. */
export function namePlate(sink: BackdropSink, name: string, y: number, from: number): void {
  const long = Math.min(1.7, Math.max(.7, measureSign(name) * LETTERS + .16)), middle = from + long / 2, up = y + NAME_HEIGHT / 2;
  const pieces = [...field(NAME_HEIGHT, long, WHITE, BLACK), ...text(name, -LETTERS * .5, LETTERS, long - .12, BLACK)];
  for (const side of [1, -1]) draw(sink, pieces, ([v, u], out) => [middle + side * u, up + v, side * (.012 + out)]);
}
