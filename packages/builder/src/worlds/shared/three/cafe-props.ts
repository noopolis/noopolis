// The small things a cafe's service moves about, drawn as parked traffic bodies in the model's metres: a terrace
// table, a cup of coffee on its saucer (full or drunk), the till on the counter and the receipt a sale prints.
import { illuminated, type MeshSink } from "./city-mesh.ts";
import { croissant, fitFixture, placeFixture } from "../layout/index.ts";

const CHINA = "#f6f1e7", COFFEE = "#5a3420", CREMA = "#c58a52", DREGS = "#9c7454";

export function cafeTable(m: MeshSink): void {
  if (fitFixture(m, "cafe-table", 0, 0, 0, .7, .5, .7)) {
    for (const sign of [-1, 1]) {
      fitFixture(m, "cafe-chair", 0, 0, sign * .5, .36, .9 * .36 / .48, .36, -sign * Math.PI / 2);
      fitFixture(m, "cup", sign * .14, .5, sign * .1, .1, .07, .06);
    }
    return;
  }
  m.box(0, 0.46, 0, 0.7, 0.04, 0.7, "#d7b48a");
  for (const x of [-0.28, 0.28]) for (const z of [-0.28, 0.28]) m.box(x, 0.22, z, 0.04, 0.42, 0.04, "#a67c52");
  for (const side of [-1, 1]) {
    m.box(0, 0.32, side * 0.5, 0.36, 0.04, 0.36, "#c49a6c");
    m.box(0, 0.42, side * 0.66, 0.32, 0.14, 0.04, "#c49a6c");
  }
  m.box(0.16, 0.52, 0.12, 0.05, 0.08, 0.05, "#d7ecf5");
  m.box(-0.12, 0.51, -0.1, 0.05, 0.06, 0.05, "#e7d2a8");
}

/** A cup on its saucer, a little larger than life so it reads across the room; `full` shows the coffee and its crema. */
export function coffeeCup(m: MeshSink, full: boolean): void {
  if (full) croissant(m, .002, .003, -.165);
  if (placeFixture(m, full ? "coffee" : "saucer", [0, 0, 0], Math.PI / 2)) return;
  m.oval(0, 0.004, 0, 0.09, 0.09, CHINA, 12);
  m.box(0, 0.008, 0, 0.1, 0.1, 0.1, CHINA);
  m.box(0.07, 0.04, 0, 0.04, 0.05, 0.025, CHINA);
  m.oval(0, 0.112, 0, 0.042, 0.042, full ? COFFEE : DREGS, 10);
  if (full) m.oval(0, 0.114, 0, 0.026, 0.026, CREMA, 8);
}

/** The till: a dark register with a lit screen toward the staff and a card reader beside it. */
export function cafeTill(m: MeshSink): void {
  if (fitFixture(m, "till", 0, 0, 0, .26, .24, .3, Math.PI)) return;
  m.box(0, 0, 0, 0.3, 0.08, 0.26, "#2e3133");
  m.box(-0.06, 0.08, 0, 0.04, 0.16, 0.2, "#2e3133");
  m.box(-0.035, 0.12, 0, 0.012, 0.11, 0.17, illuminated("#9fe0c4"));
  m.box(0.1, 0.08, 0.17, 0.08, 0.04, 0.06, "#4a4f52");
  m.box(0.1, 0.12, 0.17, 0.06, 0.004, 0.04, illuminated("#7fd1ff"));
}

/** A sale as it lands: the receipt curling out of the till and a lit coin over it. */
export function cafeSale(m: MeshSink): void {
  m.box(0.02, 0.2, 0, 0.01, 0.12, 0.08, "#fbfaf5");
  m.oval(0.02, 0.38, 0, 0.06, 0.06, illuminated("#ffd45c"), 12);
  m.box(0.02, 0.34, 0, 0.12, 0.012, 0.012, illuminated("#ffd45c"));
}
