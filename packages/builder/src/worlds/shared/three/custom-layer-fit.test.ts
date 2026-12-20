// The custom man's shirt stays under his jacket on the posed rig, and neither garment kinks. Shots: three looks
// (neutral and both body extremes), two residents' standing skins (their own arm spreads), standing and the walk's
// two swings, seven cameras round the shoulders (custom-layer-fit-test-support.ts draws the posed base into a depth
// buffer). Figures of the shipped base (shirt and jacket as packed on 19 December):
// - shirt arm faces the jacket covers at rest, seen with it on: 1,144 to 1,622 pixels standing, 3,281 to 7,013 swinging;
// - open edges at the jacket's armholes: 72 (the sleeves are not sewn to the body along the back and front notches);
// - shirt arm edges folding 45 degrees further posed than at rest, jacket off: 818;
// - jacket arm pixels seen from their inner side (a panel turned over), jacket on: 4,345;
// - body skin seen through the shirt, jacket off: 11,117.
import { describe, expect, it } from "vitest";
import { customLook, type Person } from "@noopolis/model";
import { armFaces, armholeOpenEdges, coveredArmFaces, fitCameras, foldedArmEdges, posedWearer, seenFaces, standingSkin,
  untexturedBase } from "./custom-layer-fit-test-support.ts";

const yaws = [0, Math.PI / 4, Math.PI / 2, Math.PI, -Math.PI / 2, -Math.PI / 4, 3 * Math.PI / 4];
const body = (v: number) => ({ height: v, shoulders: v, chest: v, waist: v, hips: v, legs: v, arms: v, build: v });
const face = (v: number) => ({ width: v, length: v, jaw: v, chin: v, cheeks: v, nose: v, noseWidth: v, eyes: v, brows: v, lips: v });
const looks = { neutral: { body: body(0) }, high: { face: face(1), body: body(1) }, low: { face: face(-1), body: body(-1) } };
const residents = ["stage-man", "nico"];
const poses = { standing: { step: 0, passing: 1 }, swingForward: { step: 1, passing: 0 }, swingBack: { step: -1, passing: 0 } };
const man = (appearance: Person["appearance"]): Person => ({ id: "stage-man", name: "Stage man", age: 36, character: "custom/man", role: "", story: "",
  goal: "", instructions: "", teamIds: [], tools: [], appearance });

interface Shot { name: string; standing: boolean; fleck: number; turned: number; skin: number; shirtFolds: number }

async function shots(): Promise<Shot[]> {
  const base = await untexturedBase("custom/man"), out: Shot[] = [];
  const covered = coveredArmFaces(base.scene, "top", "jacket"), jacketArm = armFaces(base.scene, "jacket");
  const underShirt = coveredArmFaces(base.scene, "Exposed", "top", 0, .05);
  const count = (seen: Map<number, number>, faces: Set<number>) => [...seen].reduce((s, [f, n]) => s + (faces.has(f) ? n : 0), 0);
  for (const [lookName, appearance] of Object.entries(looks)) for (const id of residents) for (const [poseName, pose] of Object.entries(poses)) {
    const dressed = (jacket: boolean) => {
      const look = customLook(man({ ...appearance, wear: { layers: jacket ? ["jacket"] : [] } }));
      if (!look) throw new Error("no custom look");
      return look;
    };
    const skin = await standingSkin(id), on = posedWearer(base, dressed(true), { skin, ...pose }), off = posedWearer(base, dressed(false), { skin, ...pose });
    const shot: Shot = { name: `${lookName} ${id} ${poseName}`, standing: poseName === "standing", fleck: 0, turned: 0, skin: 0,
      shirtFolds: foldedArmEdges(posedWearer(base, dressed(false)), off, "top") };
    for (const camera of fitCameras(on, yaws)) {
      shot.fleck += count(seenFaces(on, ["Exposed", "top", "jacket"], "top", camera), covered);
      shot.turned += count(seenFaces(on, ["Exposed", "top", "jacket"], "jacket", camera, 600, "back"), jacketArm);
    }
    for (const camera of fitCameras(off, yaws)) shot.skin += count(seenFaces(off, ["Exposed", "top"], "Exposed", camera), underShirt);
    out.push(shot);
  }
  return out;
}

const sum = (all: Shot[], key: "turned" | "skin" | "shirtFolds") => all.reduce((s, shot) => s + shot[key], 0);

describe("custom man layer fit", async () => {
  const all = await shots();
  it("sews the jacket's sleeves to its body along the armholes", async () => {
    expect(armholeOpenEdges((await untexturedBase("custom/man")).scene, "jacket")).toBe(0);
  });
  it("keeps the shirt's arm under the jacket standing, swinging and at the body extremes", () => {
    for (const shot of all) expect(shot.fleck, shot.name).toBeLessThanOrEqual(shot.standing ? 250 : 1300);
  });
  it("turns no more of the jacket's arm over than the shipped base", () => {
    expect(sum(all, "turned")).toBeLessThanOrEqual(4345);
  });
  it("folds the shirt's arm no more than the shipped base with the jacket off", () => {
    expect(sum(all, "shirtFolds")).toBeLessThanOrEqual(818);
  });
  it("shows no more body skin through the shirt with the jacket off", () => {
    expect(sum(all, "skin")).toBeLessThanOrEqual(11117);
  });
});
