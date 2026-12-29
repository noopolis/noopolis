import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { pointInRing } from "../layout/city-map-plane.ts";
import { decodeSurveyIndex, decodeSurveyTile, type CitySurveyIndexFile, type CitySurveyTileFile, type SurveyArea } from "../layout/city-map-survey.ts";
import { groundDetailedFragmentShader } from "../../../shared/three/index.ts";
import { roadBond, SettRoad } from "./berlin-setts.ts";
import { drawSurveyFar } from "./city-survey-draw.ts";
import { GroundSink } from "./city-backdrop-sink.ts";
import { surveyGround } from "./city-survey-paving.ts";

test("the actual survey draws diagonal cubes at the two passages and across Seydlitzstraße, rectangular courses on Metzer Straße", async () => {
  const root = new URL("../../../../../../registry/cities/berlin/", import.meta.url);
  const read = async (file: string): Promise<unknown> => JSON.parse(await readFile(new URL(file + ".json", root), "utf8"));
  const index = decodeSurveyIndex(await read("street") as CitySurveyIndexFile);
  const drawn = new Set<number>(), halves = new Set<number>();
  const ground = new GroundSink(1);
  ground.triangle = (_layer, _a, _b, _c, _color, surface) => { drawn.add(surface); };
  for (const [x, z, bond] of [
    [-47.43, 109.96, SettRoad.arch], [-84.70, 76.45, SettRoad.diagonal], [-83.85, 81.1, SettRoad.diagonal],
    [423.09, -502.61, SettRoad.long], [422.09, -503.27, SettRoad.long], [335.04, -524.2, SettRoad.long],
    [-318.17, -586.66, SettRoad.short], [-568.92, -466.13, SettRoad.short],
    [-981.7, -425.04, SettRoad.cube], [546.4, -582.45, SettRoad.across],
  ] as const) {
    const col = Math.floor((x - index.origin[0]) / index.tileSize), row = Math.floor((z - index.origin[1]) / index.tileSize);
    const tile = decodeSurveyTile(await read(`street/${col}_${row}`) as CitySurveyTileFile, index, col, row);
    const area = tile.areas.findLast(({ rings }) => pointInRing([x, z], rings[0]!) && !rings.slice(1).some((ring) => pointInRing([x, z], ring)));
    expect(area?.material).toMatch(/-sett$/);
    expect(roadBond(area!).bond, String([x, z])).toBe(bond);
    drawn.clear();
    drawSurveyFar(ground, { ...tile, areas: [area!], coats: [], marks: [] });
    expect([...drawn].map(Math.floor), String([x, z])).toEqual([bond]);
    if (x === 423.09 || x === 422.09) for (const code of drawn) halves.add(code);
  }
  expect(halves.size).toBe(1);
  expect([...halves][0]).toBeCloseTo(SettRoad.long + Math.atan2(78, -51) / Math.PI, 5);
});

test("roads crossing a diagonal stretch keep their own bond and small cubes elsewhere use the diagonal", () => {
  const street: Omit<SurveyArea, "material"> = { use: "road", rings: [[[-47.43, 109.96]]], angle: .01 };
  expect(roadBond({ ...street, material: "large-sett" }).bond).toBe(SettRoad.across);
  expect(roadBond({ ...street, material: "small-sett" }).bond).toBe(SettRoad.diagonal);
});

test("the Berlin pass covers mapped squares, survey stones, the opera pavement and the bands between the domes", () => {
  const source = surveyGround(groundDetailedFragmentShader);
  expect(source).toContain("code==6.){code=27.");
  expect(source).toContain("code==29.&&operaMosaic(p)");
  expect(source).toContain("code==28.||code==37.");
  expect(source).toContain("vec2(.235,.29):cube?vec2(.205,.228)");
  expect(source.match(/=settCourses\(/g)).toHaveLength(3);
  expect(groundDetailedFragmentShader).not.toContain("settCourses");
});

test("repairs follow whole setts and a grazing reflection fades at dusk without dyeing road granite", () => {
  const source = surveyGround(groundDetailedFragmentShader);
  expect(source).toContain("noise(id*size");
  expect(source).not.toContain("fract(q/4.)");
  expect(source).toContain("lit+=c*shine*glance*polish*obs*(1.-nightGlow)");
  expect(source).toContain("code==37.||code>=41.)?vec3(.075)");
  expect(source).toContain("lit=mix(lit,value*vec3(1.014,1.,.992),.94*(1.-nightGlow))");
});

test("large setts keep both measured sizes and filter their joints and faces at a distance", () => {
  const source = surveyGround(groundDetailedFragmentShader);
  expect(source).toContain("if(code==41.)size=vec2(.146,.179)");
  expect(source).toContain("if(code==42.)size=vec2(.289,.397)");
  expect(source).toContain("float near=large?1.-smoothstep(.014,.093,w)");
  expect(source).toContain("float jointFade=1.-smoothstep(.006,.068,w)");
  expect(source).toContain("tilt*=.46*jointFade");
  expect(source).toContain("return mix(distant,mix(face,sand,seam),near)");
});
