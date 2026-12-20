// The custom man's shirt stays under his jacket on the posed rig. At the upper arm the shirt showed through the jacket
// in the standing pose and more as the arm swung (custom-layer-fit-test-support.ts draws the posed base into a depth
// buffer and counts the pixels of the shirt's arm faces that the jacket covers at rest). The bases before the layer
// weight fit showed 1,144 to 1,622 such pixels standing and 3,281 to 7,013 swinging, per look and resident; with it,
// at most 807 and 1,200. A trace remains standing (the jacket's own fold at the back of the shoulder). With the jacket
// off, no more body skin shows through the shirt than before (11,117 pixels in all).
import { describe, expect, it } from "vitest";
import { customLook, type Person } from "@noopolis/model";
import { coveredArmFaces, fitCameras, posedWearer, seenFaces, standingSkin, untexturedBase } from "./custom-layer-fit-test-support.ts";

const yaws = [0, Math.PI / 4, Math.PI / 2, Math.PI, -Math.PI / 2, -Math.PI / 4, 3 * Math.PI / 4];
const body = (v: number) => ({ height: v, shoulders: v, chest: v, waist: v, hips: v, legs: v, arms: v, build: v });
const face = (v: number) => ({ width: v, length: v, jaw: v, chin: v, cheeks: v, nose: v, noseWidth: v, eyes: v, brows: v, lips: v });
const looks = { neutral: { body: body(0) }, high: { face: face(1), body: body(1) }, low: { face: face(-1), body: body(-1) } };
// Two residents' standing looks from the live rig (their own arm spreads); the standing rest, then the walk's swing.
const residents = ["stage-man", "nico"];
const poses = { standing: { step: 0, passing: 1 }, swingForward: { step: 1, passing: 0 }, swingBack: { step: -1, passing: 0 } };
const man = (appearance: Person["appearance"]): Person => ({ id: "stage-man", name: "Stage man", age: 36, character: "custom/man", role: "", story: "",
  goal: "", instructions: "", teamIds: [], tools: [], appearance });

async function shown(jacket: boolean, part: "top" | "Exposed", covered: (base: Awaited<ReturnType<typeof untexturedBase>>) => Set<number>) {
  const base = await untexturedBase("custom/man"), faces = covered(base), out: Record<string, number> = {};
  for (const [lookName, appearance] of Object.entries(looks)) for (const id of residents) for (const [poseName, pose] of Object.entries(poses)) {
    const look = customLook(man({ ...appearance, wear: { layers: jacket ? ["jacket"] : [] } }));
    if (!look) throw new Error("no custom look");
    const wearer = posedWearer(base, look, { skin: await standingSkin(id), ...pose });
    const meshes = jacket ? ["Exposed", "top", "jacket"] : ["Exposed", "top"];
    let pixels = 0;
    for (const camera of fitCameras(wearer, yaws)) for (const [f, n] of seenFaces(wearer, meshes, part, camera)) if (faces.has(f)) pixels += n;
    out[`${lookName} ${id} ${poseName}`] = pixels;
  }
  return out;
}

describe("custom man layer fit", () => {
  it("keeps the shirt's arm under the jacket standing, swinging and at the body extremes", async () => {
    const pixels = await shown(true, "top", (base) => coveredArmFaces(base.scene, "top", "jacket"));
    for (const [shot, n] of Object.entries(pixels)) expect(n, shot).toBeLessThanOrEqual(shot.endsWith("standing") ? 900 : 1300);
  });
  it("shows no more body skin through the shirt with the jacket off", async () => {
    const pixels = await shown(false, "Exposed", (base) => coveredArmFaces(base.scene, "Exposed", "top", 0, .05));
    expect(Object.values(pixels).reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(11117);
  });
});
