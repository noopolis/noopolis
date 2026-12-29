import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { loadCityRoofFaces } from "#city-maps";
import { berlinSociety } from "../../../../simulation/cities/index.ts";
import { finishSteps, pinLook } from "../../../core/index.ts";
import { eyeCamera, inFootprint } from "../../../shared/layout/index.ts";
import { AxisCamera } from "../../../shared/three/index.ts";
import { cullBaseSpans, skylineReach } from "../../../shared/view/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { withRealRoofs } from "../layout/city-map-real-roofs.ts";
import { roofHeight } from "../layout/city-map-roof-model.ts";
import { shellOf } from "./city-backdrop-buildings.ts";
import { drawDome } from "./city-backdrop-domes.ts";
import { stoneReplacedKeys, stoneReplacedSpans, underStone } from "./berlin-stone-models.ts";
import { heightAt } from "./city-backdrop-roof-line.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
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

  it("clears the ground of the stone landmarks: the houses, what the roofs added to them and the society's own concert hall", async () => {
    pinLook("detailed");
    expect(await roofs.dress(scene)).toBe(true);
    const map = cityMap("berlin"), roofed = withRealRoofs(map, await loadCityRoofFaces("berlin"));
    const keys = new Set(stoneReplacedKeys(map, () => true, scene.mesh.backdrop!.partsOf));
    const left = roofed.buildings.filter(({ index, hidden, outline, rings }) => !hidden && !outline && !keys.has(index) &&
      rings.flat().filter((p) => underStone("berlin", p, -.3)).length > 1);
    expect(left.map(({ index }) => index)).toEqual([]);
    const { shell } = scene.buildings.get("konzerthaus")!;
    expect(stoneReplacedSpans("berlin", scene.buildings, () => true)).toEqual([[shell.first, shell.end]]);
    expect(stoneReplacedSpans("berlin", scene.buildings, () => false)).toEqual([]);
    pinLook("current");
    expect(stoneReplacedSpans("berlin", scene.buildings, () => true)).toEqual([]);
    await roofs.dress(scene);
  }, 120_000);

  it("gives the Nikolaikirche a level ridge, one eave all round and a half round of tiles over the choir", async () => {
    const roof = withRealRoofs(cityMap("berlin"), await loadCityRoofFaces("berlin")).buildings[church.index]!.roofModel!;
    // Metres east and south of the church's centre: the ridge runs from the tower to the middle of the choir, 47.6 m on.
    const at = (east: number, south: number): number => roofHeight(roof, church.centre[0] + east / CITY_UNIT, church.centre[1] + south / CITY_UNIT) * CITY_UNIT;
    const ridge = (t: number): [number, number] => [-32.5 + 47.6 * t, -4.4 - 2.1 * t], [x, z] = ridge(1);
    for (const t of [0.1, 0.4, 0.7, 1]) expect(at(...ridge(t)), `ridge at ${t}`).toBeCloseTo(33, -0.5);
    // Just inside the eave, along both long sides and round the choir.
    const eaves = [0.35, 0.6].flatMap((t) => [-1, 1].map((side) => at(ridge(t)[0], ridge(t)[1] + side * 12)));
    for (let turn = -80; turn <= 80; turn += 20) eaves.push(at(x + 12 * Math.cos(turn * Math.PI / 180), z + 12 * Math.sin(turn * Math.PI / 180)));
    expect(Math.min(...eaves)).toBeGreaterThan(18);
    expect(Math.max(...eaves)).toBeLessThan(20.5);
  });

  it("gives the Parochialkirche two crossed ridges over its four round ends, a flat front building and a tower", async () => {
    const roofed = withRealRoofs(cityMap("berlin"), await loadCityRoofFaces("berlin")), whole = roofed.buildings.find((b) => b.name === "Parochialkirche")!;
    const at = (east: number, south: number): number => roofHeight(whole.roofModel!, whole.centre[0] + east / CITY_UNIT, whole.centre[1] + south / CITY_UNIT) * CITY_UNIT;
    // The measured surface of the city, metres east and south of the centre: crossing, four round ends, front building, tower.
    for (const [east, south, height] of [[9, -1, 31], [9, -10, 31], [9, 8, 30], [9, -20, 19], [9, 18, 19], [27, 0, 24], [-6, 0, 24], [-9, -4, 19], [-18, 9, 17.5]] as const)
      expect(Math.abs(at(east, south) - height), `${east},${south}`).toBeLessThan(3);
    expect(at(-18, 0)).toBeGreaterThan(60);
  });

  it("stands the main house of the clinic once: the surveyed form of the place holds it, where the map has it as a house of its own", async () => {
    const map = cityMap("berlin"), roofed = withRealRoofs(map, await loadCityRoofFaces("berlin")), clinic = roofed.buildings[6243]!, main = map.buildings[9019]!;
    expect(clinic.name).toBe("Charité Campus-Klinik");
    expect([...scene.mapMonuments!.values()].map(({ index }) => index)).toContain(clinic.index);
    let inside = 0, held = 0;
    const [xs, zs] = [0, 1].map((k) => main.rings[0]!.map((at) => at[k]!)) as [number[], number[]];
    for (let x = Math.min(...xs); x < Math.max(...xs); x += 0.4) for (let z = Math.min(...zs); z < Math.max(...zs); z += 0.4) {
      if (!inFootprint([x, z], main.rings)) continue;
      inside++;
      if (inFootprint([x, z], clinic.rings) && roofHeight(clinic.roofModel!, x, z) * CITY_UNIT > 10) held++;
    }
    expect(inside).toBeGreaterThan(1000);
    expect(held / inside).toBeGreaterThan(0.95);
    expect(roofed.buildings[9019]!.hidden).toBe(true);
  });

  it("leaves the homes to the scene", () => {
    for (const place of scene.mapMonuments!.keys()) expect(scene.buildings.get(place)!.kind).not.toBe("house");
  });

  it("shows the television tower over the roofs from Oranienburger Strasse, 900 m away", () => {
    // Where the street photo was taken: the tower stands in its middle, over the round house at the end of the street.
    const view = eyeCamera([-34.1, 0.97, -244.4], -1.9724, 0.048, 50.2, 1440, 1080), eye = view.perspective!;
    const tower = scene.mesh.culledSpans!.filter(({ skyline }) => skyline), count = scene.mesh.vertices.length / 6;
    expect(tower).toHaveLength(1);
    const { box: [l, r, n, f], ceiling, first, end } = tower[0]!;
    const seen = () => cullBaseSpans(scene.mesh, view, count).visible.some(([from, to]) => from <= first && to >= end);
    expect(seen()).toBe(false);
    eye.skyline = skylineReach(scene.mesh, eye);
    expect(seen()).toBe(true);
    const lens = new AxisCamera(), at = [(l + r) / 2, ceiling * 0.55, (n + f) / 2] as const;
    lens.set(view, 1000);
    expect(Math.abs(lens.depth(...at))).toBeLessThan(1);
    expect(lens.toScreen(...at).x).toBeCloseTo(700, -1.5);
    expect(lens.toScreen(...at).y).toBeGreaterThan(0);
  });
});

describe("the tower of the Sophienkirche", () => {
  it("steps back over its gallery, under a copper hood that swells and a lantern, up to 69 m", async () => {
    const map = withRealRoofs(cityMap("berlin"), await loadCityRoofFaces("berlin"));
    const church = map.buildings.find((b) => b.name === "Sophienkirche")!, tower = map.buildings.find((b) => b.partOf === church.index && b.tower)!;
    const shell = shellOf(tower, church, "berlin"), sink = new BackdropSink();
    expect(heightAt(shell, ...tower.centre)).toBeCloseTo(shell.dome!.eave, 6);
    drawDome(sink, shell.dome!, shell.covers!.pitched);
    const v = sink.result(), wide = (low: number, high: number): number => {
      let far = 0;
      for (let i = 0; i < v.length; i += 6) if ((v[i + 1]! - GROUND_Y) * CITY_UNIT >= low && (v[i + 1]! - GROUND_Y) * CITY_UNIT <= high) {
        far = Math.max(far, Math.hypot(v[i]! - shell.dome!.x, v[i + 2]! - shell.dome!.z) * CITY_UNIT / Math.SQRT2);
      }
      return far;
    };
    // The gallery, the lower and the upper storey, the waist of the hood, the lantern's ledge, the needle.
    const steps = [wide(26, 27), wide(30, 37), wide(43, 48), wide(54.1, 54.4), wide(54.8, 55.3), wide(61.5, 63.5)];
    expect(steps.map((w) => Math.round(w * 10) / 10)).toEqual([6, 3.8, 3.1, 1.5, 2.5, 0.3]);
    expect(wide(68.9, 69.1)).toBeGreaterThan(0);
    expect(wide(69.2, 200)).toBe(0);
  });

  it("stands before a nave in the red tiles of the Nikolaikirche, as the aerial photo has both", async () => {
    const { buildings } = withRealRoofs(cityMap("berlin"), await loadCityRoofFaces("berlin"));
    const nave = buildings.find((b) => b.index === 8645)!, tiles = buildings[church.index]!.roofModel!.pieces.map((piece) => piece.paint);
    expect(buildings[nave.partOf!]!.name).toBe("Sophienkirche");
    expect(tiles).toContainEqual(nave.cover);
  });
});

describe("houses the map only has as an empty outline, or not at all", () => {
  it("stand whole at their measured height", async () => {
    const map = withRealRoofs(cityMap("berlin"), await loadCityRoofFaces("berlin"));
    const metres = (x: number, z: number): number => Math.max(0, ...map.buildingsNear(x, z)
      .filter((b) => !b.hidden && !b.outline && inFootprint([x, z], b.rings)).map((b) => (b.roofModel ? roofHeight(b.roofModel, x, z) : b.top) * CITY_UNIT));
    // The Abgeordnetenhaus: a wing and the glass roof over its hall. The office house at Alexanderplatz: its front and its set back top.
    expect(metres(-488.5, 500)).toBeCloseTo(24.8, 0);
    expect(metres(-472, 492)).toBeGreaterThan(31);
    expect(metres(297, -144)).toBeCloseTo(26, 0);
    expect(metres(305, -148)).toBeCloseTo(30, 0);
    // With the seven floors that the register gives one, and the three tall rows of windows that a photo shows on the other.
    const floors = (index: number, eave: number): number => { const { ground, storey } = map.buildings[index]!.grid!; return 1 + (eave / CITY_UNIT - ground) / storey; };
    expect([floors(458, 24.8), floors(5432, 26)].map(Math.round)).toEqual([3, 7]);
    // A school, a pavilion and the glass roof of a yard that the map lacks.
    expect(metres(224, -350)).toBeCloseTo(8.3, 0);
    expect(metres(-690, 50)).toBeCloseTo(4.5, 0);
    expect(metres(-116, -243)).toBeCloseTo(6.8, 0);
  });
});
