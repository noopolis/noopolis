// A used plate and an empty cup, the same ones that a person eats and drinks from (look-person-props.ts), where they were left.
import type { DishSpot } from "../layout/index.ts";
import type { BodyPart } from "./body-parts.ts";
import { cityMesh, type CityMesh } from "./city-mesh.ts";
import { tube } from "./look-person-props.ts";

const models = new Map<DishSpot["what"], CityMesh>();
function model(what: DishSpot["what"]): CityMesh {
  let mesh = models.get(what);
  if (!mesh) {
    models.set(what, mesh = cityMesh());
    if (what === "cup") tube(mesh, (ahead, up, across) => [ahead, up, across], [0, 0, 0], .021, .056, "#e8e1d4", "#8d7a68");
    else {
      mesh.oval(0, .004, 0, .11, .11, "#f1ede4", 14);
      mesh.oval(.012, .0055, -.014, .045, .03, "#d9b48a", 9);
      mesh.oval(-.03, .0055, .03, .018, .014, "#b9bf97", 7);
    }
    mesh.radius = .2;
  }
  return mesh;
}

export const usedDishes = (spots: readonly DishSpot[]): BodyPart[] => spots.map(({ what, at, heading, scale }, i) =>
  ({ id: "dish/" + i, mesh: model(what), at, scale, turn: [Math.cos(heading), Math.sin(heading)], step: 0, ink: [], roomLight: 4 }));
