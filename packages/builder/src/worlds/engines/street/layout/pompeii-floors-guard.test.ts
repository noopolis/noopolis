// Guard (runs on the base too): each documented floor of Pompeii is drawn with the finish of the kind the record gives it,
// and shops draw beaten earth. It reads the faces the house mesh already makes (owner `<plot>/<room>/floor`), so on the
// base it fails because every room had one terracotta floor, not because a module is missing.
import assert from "node:assert/strict";
import { test } from "vitest";
import { cityMap } from "./city-map-data.ts";
import { pompeiiHouse, type PompeiiHouse } from "./pompeii-house-plan.ts";
import { pompeiiHouseMesh } from "./pompeii-house-kit.ts";

const plans = cityMap("pompeii").buildings.flatMap((b) => { const plan = pompeiiHouse(b); return plan ? [plan] : []; });
const plan = (id: string): PompeiiHouse => {
  const found = plans.find((p) => p.id === id);
  assert.ok(found, id);
  return found;
};
// Shader finish by floor kind: opus signinum is crushed brick in mortar, tessellated and mosaic are tesserae, sectile is cut stone.
const FINISH = { signinum: "cocciopesto", tessellated: "tesserae", mosaic: "tesserae", sectile: "sectile", earth: "plaster" } as const;
const meshes = new Map<string, ReturnType<typeof pompeiiHouseMesh>>();
const meshOf = (house: PompeiiHouse) => meshes.get(house.id) ?? (meshes.set(house.id, pompeiiHouseMesh(house, true)), meshes.get(house.id)!);
const floorFace = (house: PompeiiHouse, room: string) => meshOf(house).owners.get(house.id + "/" + room + "/floor")?.faces[0];
const finishOf = (house: PompeiiHouse, room: string): string | undefined => floorFace(house, room)?.paint.finish;

// Attested (Mau 1899, ch. XXXVI the Faun, ch. XL the Tragic Poet), by P-LOD room number.
const ATTESTED: readonly [plot: string, room: string, kind: keyof typeof FINISH][] = [
  ["r6-i12-p2", "26", "sectile"], ["r6-i12-p2", "27", "tessellated"], ["r6-i12-p2", "33", "tessellated"],
  ["r6-i12-p2", "29", "mosaic"], ["r6-i12-p2", "30", "mosaic"], ["r6-i12-p2", "37", "mosaic"],
  ["r6-i8-p5", "1", "tessellated"], ["r6-i8-p5", "3", "tessellated"], ["r6-i8-p5", "8", "tessellated"], ["r6-i8-p5", "15", "tessellated"],
];

test("each documented floor of the Faun and the Tragic Poet draws the finish of the kind the record gives it", () => {
  for (const [plot, room, kind] of ATTESTED) assert.equal(finishOf(plan(plot), room), FINISH[kind], plot + "/" + room);
});

test("the Faun's atrium floor is dark slate", () => {
  const face = floorFace(plan("r6-i12-p2"), "27");
  assert.ok(face && face.paint.rgb.every((c) => c < .35), "dark slate, not terracotta: " + face?.paint.css);
});

test("every shop and service room draws beaten earth, or basalt where a trade yard is paved, never a laid domestic floor", () => {
  let shops = 0;
  for (const p of plans) for (const room of p.rooms) {
    if (room.upper || (room.use !== "taberna" && room.use !== "shop")) continue;
    shops++;
    const finish = finishOf(p, room.id);
    if (finish !== undefined) assert.ok(finish === FINISH.earth || finish === "basalt", p.id + "/" + room.id + " draws " + finish);
  }
  assert.ok(shops > 20);
});
