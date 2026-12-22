// 640 px 8-direction flat-colour ID-pass test for every GLB body/outfit and procedural seated coat across
// standing, walking, sitting, and desk poses. Fails on any red skin pixel inside the garment outline, any slit
// hole inside a garment, or any inner garment poking through an outer garment.
import { Box3, Vector3 } from "three";
import { afterEach, beforeAll, expect, it } from "vitest";
import { pinQuality } from "../../core/index.ts";
import { MODEL_PER_METRE } from "../layout/index.ts";
import { lookModel } from "./body-look-models.ts";
import { preloadBodyModels } from "./body-models.ts";
import { bareFaces, beforeAndAfter, everyBody, rebuilt, wearerOf } from "./clothing-bodies-test-support.ts";
import { extractGlbIdSources, extractProceduralIdSources, orbitCameras8, renderIdPass } from "./clothing-id-pass-test-support.ts";
import { measureCollarCuffSmoothness } from "./clothing-seam-test-support.ts";

beforeAll(async () => {
  await preloadBodyModels(["far", "people-mid", "people-near"]);
});
afterEach(() => pinQuality(null));

it("renders 640 px 8-direction flat ID pass with zero skin holes, sleeve slits, or inner-through-outer pokes", async () => {
  pinQuality("high");
  const faults: string[] = [];

  for (const body of await everyBody()) {
    const { layer, pose } = await wearerOf(body), [before, after] = await beforeAndAfter(body), bare = bareFaces(after);
    for (const name of ["stand", "walk", "sofa", "desk"]) {
      const holder = pose(name);

      const sources = extractGlbIdSources(holder, bare);
      const box = new Box3();
      const tmp = new Vector3();
      for (const s of sources) for (let i = 0; i < s.positions.length; i += 3) box.expandByPoint(tmp.set(s.positions[i]!, s.positions[i + 1]!, s.positions[i + 2]!));
      const ctr = box.getCenter(new Vector3()), sz = box.getSize(new Vector3());
      const dist = Math.max(sz.y, sz.x, sz.z) * 1.95;
      const cams = orbitCameras8(ctr.x, ctr.y, ctr.z, dist, 34);
      let maxSkin = 0, maxSlit = 0, maxInner = 0, worstDir = -1;
      for (let d = 0; d < cams.length; d++) {
        const res = renderIdPass(sources, cams[d]!, 640, { checkOuter: "open", depthTol: .002 * MODEL_PER_METRE });
        if (res.skinHoles > maxSkin || res.slitHoles > maxSlit || res.innerThruOuter > maxInner) {
          maxSkin = Math.max(maxSkin, res.skinHoles);
          maxSlit = Math.max(maxSlit, res.slitHoles);
          maxInner = Math.max(maxInner, res.innerThruOuter);
          worstDir = d * 45;
        }
      }
      if (maxSkin > 0 || maxSlit > 0 || maxInner > 0) {
        faults.push(`${body.label} @ ${name} (${worstDir}deg): skin=${maxSkin}px slit=${maxSlit}px inner=${maxInner}px`);
      }
      const seam = measureCollarCuffSmoothness(holder, sources);
      // A rebuilt cuff is even to 4 mm. A whole sleeve keeps the cuff the artist cut, whose own edge wanders up to 7 mm.
      const cuff = ["top", "jacket"].some((part) => after.has(part) && rebuilt(before.get(part)!, after.get(part)!)) ? 4 : 7;
      if (seam.collarMm > 4 || seam.cuffLMm > cuff || seam.cuffRMm > cuff || seam.collarGapMm > 4 || seam.collarShirtBetweenPx > 0 || seam.collarSlitPx > 0) {
        faults.push(
          `${body.label} @ ${name} (${seam.worstDir}deg): collar=${seam.collarMm.toFixed(1)}mm cuffL=${seam.cuffLMm.toFixed(1)}mm cuffR=${seam.cuffRMm.toFixed(1)}mm gap=${seam.collarGapMm.toFixed(1)}mm innerShirt=${seam.collarShirtBetweenPx}px slitUnderBand=${seam.collarSlitPx}px`,
        );
      }
    }
    layer.dispose();
  }

  // Procedural seated coats (including Ingrid Braun on S3 train): coat must never cut through seated trousers/thigh.
  for (const [id, worn] of [["ingrid-braun", { outer: "coat", carry: "bag" }], ["hub-friedrichstrasse.commuter.22", { outer: "coat" }], ["hub-friedrichstrasse.commuter.59", { outer: "coat" }]] as const) {
    const model = lookModel("person", id, "seated", false, worn);
    if (!model) continue;
    const sources = extractProceduralIdSources(model.close);
    const cams = orbitCameras8(0, .55, 0, 1.9, 34);
    let maxInner = 0, worstDir = -1;
    for (let d = 0; d < cams.length; d++) {
      const res = renderIdPass(sources, cams[d]!, 640, { checkOuter: "seatedCoat", depthTol: .02 });
      if (res.innerThruOuter > maxInner) { maxInner = res.innerThruOuter; worstDir = d * 45; }
    }
    if (maxInner > 0) faults.push(`procedural ${id} @ seated (${worstDir}deg): coatThroughThigh=${maxInner}px`);
  }

  expect(faults).toEqual([]);
}, 180000);
