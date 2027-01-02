// Things that lie about in a home, drawn with the models people hold and carry (look-person-props.ts, look-person-gear.ts).
import { bone, type Prop, type ThingModel, type ThingSpot } from "../layout/index.ts";
import type { BodyPart } from "./body-parts.ts";
import { cityMesh, type CityMesh } from "./city-mesh.ts";
import { drawSeatedBag } from "./look-person-gear.ts";
import { drawProp } from "./look-person-props.ts";
import { usedDishes } from "./used-dishes.ts";

// A hand prop is drawn about the wrist: where that wrist is, for the thing to stand on its own foot at the origin.
const HELD: Readonly<Record<Exclude<ThingModel, "bag" | "cup">, readonly [Prop, [number, number, number]]>> = {
  laptop: ["laptop", [0, 0, 0]], meal: ["plate", [0, 0, 0]], book: ["book", [-.05, .03, .06]], phone: ["phone", [-.045, .024, .025]], packet: ["thing", [-.06, .026, .026]],
};
const CANVAS = "#c9b48c";

const models = new Map<ThingModel, CityMesh>();
function model(what: Exclude<ThingModel, "cup">): CityMesh {
  let mesh = models.get(what);
  if (!mesh) {
    models.set(what, mesh = cityMesh());
    if (what === "bag") {
      // The bag of somebody who sits, brought from beside their foot to the origin, in plain canvas instead of their own colour.
      const carried = cityMesh();
      drawSeatedBag(carried, { legZ: 0, legR: 0 }, "tote", true);
      for (const face of carried.faces) mesh.face(face.points.map(([x = 0, y = 0, z = 0]) => [x - .21, y, z + .046]), CANVAS);
    } else {
      const [prop, wrist] = HELD[what];
      drawProp(mesh, prop, { kind: "seated", joints: Array.from({ length: bone.prop + 1 }, () => wrist) });
    }
    mesh.radius = .3;
  }
  return mesh;
}

export const looseThings = (spots: readonly ThingSpot[]): BodyPart[] => spots.map(({ what, at, heading, scale }, i) => ({
  ...(what === "cup" ? usedDishes([{ what, at, heading, scale }])[0]! : { mesh: model(what), at, scale, turn: [Math.cos(heading), Math.sin(heading)], step: 0, ink: [], roomLight: 4 }),
  id: "thing/" + i,
}));
