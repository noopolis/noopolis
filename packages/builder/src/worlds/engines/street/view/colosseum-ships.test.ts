import { describe, expect, it } from "vitest";
import type { SceneCamera } from "../../../shared/layout/index.ts";
import { cityMapFor } from "../layout/city-map-crop.ts";
import { colosseumSite } from "../layout/colosseum-plan.ts";
import { SHOW } from "../layout/colosseum-ships-plan.ts";
import { SHOW_LONG, shipsShow } from "./colosseum-ships.ts";

const map = cityMapFor("rome")!, site = colosseumSite(map, map.buildings.find(({ name }) => name === "Amphitheatrum Flavium")!), show = shipsShow(site);
// A camera so near to everybody that each man may have limbs: the dearest picture there is.
const near = { scale: 60, w: 1, h: 1 } as SceneCamera;

describe("the show with ships", () => {
  it("leaves the arena as it is before the floor goes and once it is back", () => {
    for (const t of [0, SHOW.open, SHOW_LONG - 1]) expect(show.at(t), `at ${t}`).toEqual({ meshes: [], groundCut: undefined });
  });
  it("opens the floor, fills the basin and empties it again", () => {
    expect(show.at(SHOW.fill - 1).groundCut?.pool).toBeUndefined();
    expect(show.at(SHOW.fill - 1).meshes).toHaveLength(1);
    const half = show.at(SHOW.fill + 12).groundCut!.pool!, full = show.at(SHOW.fight).groundCut!.pool!;
    expect(full.lift).toBeGreaterThan(half.lift);
    expect(full.clear, "the bed shows less through deeper water").toBeLessThan(half.clear);
    expect(full.vertices).toBe(half.vertices);
    expect(show.at(SHOW.close).groundCut?.pool).toBeUndefined();
  });
  it("stays within 15 percent of the triangles of the full arena, however near the eye is", () => {
    for (let t = SHOW.enter; t < SHOW.drain; t += 13) {
      const triangles = show.people(near, t, false, false).items.reduce((sum, { mesh }) => sum + mesh.vertexCount / 3, 0);
      expect(triangles, `at ${t}`).toBeLessThan(200_000);
    }
  });
});
