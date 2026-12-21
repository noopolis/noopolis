import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids, planFootprint } from "../../../shared/layout/index.ts";
import { berlinLandmarks } from "./berlin-landmark-builders.ts";
import { landmarkFootprint } from "./city-landmark-types.ts";
import { cityMap } from "./city-map-data.ts";
import { RESIDENT_SCALE } from "./city-map-levels.ts";
import { REICHSTAG_LOOK } from "./skin-berlin-landmarks.ts";

const map = cityMap("berlin");
const b = map.buildings.find((x) => x.name === "Reichstagsgebäude" && !x.hidden && x.partOf === undefined)!;
const own = berlinLandmarks["berlin/reichstag"]!.plan(map, b, []);
const { frame, floors } = planFootprint({ rings: b.rings, door: b.centre, base: .34, eave: own.eave, kind: "office", scale: RESIDENT_SCALE,
  rows: 2, ...landmarkFootprint(own) });
const css = (hex: string): string => "rgb(" + [0, 2, 4].map((i) => parseInt(hex.slice(1 + i, 3 + i), 16)).join(",") + ")";

test("the Reichstag keeps the Bundestag's levels, the chamber open from the Plenarebene to the roof", () => {
  assert.deepEqual(frame.levelNames, ["Erdgeschoss", "Plenarebene", "Besucherebene", "Präsidialebene", "Fraktionsebene", "Dachterrasse"]);
  assert.equal(frame.levels.length, 7, "six floors and the dome's crown");
  const [chamber, lobby] = frame.wells ?? [];
  assert.ok(chamber && chamber.from === 1 && chamber.to === 5, "the Plenarsaal rises from the Plenarebene under the dome");
  assert.ok(lobby && lobby.from === 1, "the Westeingangshalle rises behind the portico");
  const [l, r, n, f] = chamber.rect;
  assert.ok((r - l) * (f - n) * 2.4 ** 2 > 1000, "the chamber is about 1,200 square metres");
  assert.equal(floors[5]?.length, 0, "the roof terrace is open, no rooms");
});

test("the members face the Bundesadler on the east wall, and the dome stands over the roof terrace", () => {
  const plenum = frame.fixtures?.[1], roof = frame.fixtures?.[5];
  const seats = Number(/Plenarsaal \((\d+) Plätze\)/.exec(plenum?.labels.map((label) => label.name).join(" ") ?? "")?.[1] ?? 0);
  const chairs = plenum?.faces.filter((face) => face.paint.css === css(REICHSTAG_LOOK.chair)) ?? [];
  assert.ok(seats > 150 && chairs.length >= seats * 2, "rows of Reichstag blue seats fill the chamber (" + seats + ")");
  const lit = citySolids();
  lit.face([[0, 0, 0], [1, 0, 0], [0, 1, 0]], REICHSTAG_LOOK.eagle, .95);
  const eagle = plenum?.faces.filter((face) => face.paint.css === lit.faces[0]!.paint.css) ?? [];
  const eastX = Math.cos(frame.yaw) >= 0 ? Math.max(...frame.rings[0]!.map((p) => p[0])) : Math.min(...frame.rings[0]!.map((p) => p[0]));
  const eagleX = eagle.flatMap((face) => face.points.map((p) => p[0] ?? 0));
  assert.ok(eagleX.length && eagleX.every((x) => Math.abs(x - eastX) < Math.abs(x + eastX)), "the eagle hangs on the east side");
  assert.ok(plenum?.labels.some((label) => label.name === "Bundesadler"));
  const top = Math.max(...(roof?.faces ?? []).flatMap((face) => face.points.map((p) => p[1] ?? 0)));
  assert.ok(Math.abs((top + frame.levels[5]!) * 2.4 - 47) < 1.5, "the dome's crown stands 47 m over the ground");
  assert.ok(roof?.labels.some((label) => label.name === "Glaskuppel"));
});
