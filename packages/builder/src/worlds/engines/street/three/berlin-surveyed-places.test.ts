import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { berlinSociety } from "../../../../simulation/cities/index.ts";
import { finishSteps, pinLook } from "../../../core/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { drawnStreetModel, type DrawnStreetScene } from "./street-drawing.ts";
import { realRoofs, type RealRoofs } from "./street-real-roofs.ts";

// The church of St. Nicholas is a place of the Berlin society: the scene draws it, not the map around it.
const church = cityMap("berlin").buildings.find((b) => b.name === "Nikolaikirche")!;
let scene: DrawnStreetScene, id: string, roofs: RealRoofs;
beforeAll(() => {
  scene = drawnStreetModel("berlin")!(berlinSociety());
  id = [...scene.mapMonuments!].find(([, { index }]) => index === church.index)![0];
  roofs = realRoofs("berlin");
}, 120_000);
afterAll(() => { pinLook(null); });
const span = () => scene.mesh.culledSpans!.find(({ first }) => first === scene.buildings.get(id)!.shell.first)!;
/** The vertices the map around the scene draws for the church. */
const drawn = (): number => {
  const { tiles } = scene.mesh.backdrop!, level = tiles.levels[2]!;
  const [column, row] = [Math.floor((church.centre[0] - tiles.left) / level.size), Math.floor((church.centre[1] - tiles.near) / level.size)];
  while (tiles.prepare && !tiles.prepare()) { /* the index in steps */ }
  let count = 0;
  for (let c = column - 1; c <= column + 1; c++) for (let r = row - 1; r <= row + 1; r++) {
    const at = level.box(c, r) && finishSteps(level.buildInSteps!(c, r)).spans?.get(church.index);
    if (at) count += at[1] - at[0] + at[3] - at[2];
  }
  return count;
};

describe("the places of Berlin that have a surveyed roof", () => {
  it("draws the Nikolaikirche once, in its surveyed form in the Detailed look only", async () => {
    pinLook("current");
    expect(await roofs.dress(scene)).toBe(false);
    expect([drawn(), !!span().hidden]).toEqual([0, false]);
    expect(scene.mesh.backdrop!.buildingsOf(id)).toEqual([]);
    pinLook("detailed");
    expect(await roofs.dress(scene)).toBe(true);
    expect(drawn()).toBeGreaterThan(300);
    expect(span().hidden).toBe(true);
    // It goes away with the map's drawing of it when somebody looks inside.
    expect(scene.mesh.backdrop!.buildingsOf(id)).toContain(church.index);
    pinLook("current");
    expect(await roofs.dress(scene)).toBe(true);
    expect([drawn(), !!span().hidden]).toEqual([0, false]);
  }, 120_000);

  it("leaves the homes to the scene", () => {
    for (const place of scene.mapMonuments!.keys()) expect(scene.buildings.get(place)!.kind).not.toBe("house");
  });
});
