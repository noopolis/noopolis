// 640 px 8-direction flat-colour ID-pass test for every GLB body/outfit and procedural seated coat across
// standing, walking, sitting, and desk poses. Fails on any red skin pixel inside the garment outline, any slit
// hole inside a garment, or any inner garment poking through an outer garment.
import { CITY_UNIT, customLook } from "@noopolis/model";
import { Box3, Vector3, type Object3D } from "three";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { pinQuality } from "../../core/index.ts";
import { FLOOR, MODEL_PER_METRE, robotSeatHeight, sofaMeasures, type RestTag } from "../layout/index.ts";
import { lookModel } from "./body-look-models.ts";
import { preloadBodyModels } from "./body-models.ts";
import type { BodyPart } from "./body-parts.ts";
import { cityMesh } from "./city-mesh.ts";
import { extractGlbIdSources, extractProceduralIdSources, orbitCameras8, renderIdPass } from "./clothing-id-pass-test-support.ts";
import { measureCollarCuffSmoothness } from "./clothing-seam-test-support.ts";
import { untexturedBytes } from "./custom-layer-fit-test-support.ts";
import { PersonLayer } from "./person-glb-layer.ts";
import { robotBodyFrame } from "./robot-body-render.ts";
import { trafficInstances } from "./traffic-models.ts";

beforeAll(async () => {
  await preloadBodyModels(["far", "people-mid", "people-near"]);
});
afterEach(() => pinQuality(null));

const unit = 1 / CITY_UNIT;
const scale = unit / MODEL_PER_METRE;
const lighting = { gain: [1, 1, 1] as const, glow: 0 };
const simpleCam = { w: 800, h: 800, scale: 540, down: [0, -1, 0] as const, project: () => ({ x: 400, y: 400, depth: 0 }) };

interface GlbCase { ch: string; label: string; body?: "man" | "woman"; layers?: readonly ("jacket" | "hat")[]; build?: number }

const GLB_CASES: readonly GlbCase[] = [
  { ch: "almagro/julian", label: "julian" },
  { ch: "almagro/mara", label: "mara" },
  { ch: "almagro/diego", label: "diego" },
  { ch: "almagro/lucia", label: "lucia" },
  { ch: "almagro/tomas", label: "tomas" },
  { ch: "almagro/ines", label: "ines" },
  { ch: "almagro/martin", label: "martin" },
  { ch: "almagro/nico", label: "nico" },
  { ch: "almagro/rosa", label: "rosa" },
  { ch: "almagro/vale", label: "vale" },
  { ch: "almagro/child", label: "child" },
  { ch: "custom/man", label: "custom-man-jacket", body: "man", layers: ["jacket"], build: 0 },
  { ch: "custom/man", label: "custom-man-shirt", body: "man", layers: [], build: 0 },
  { ch: "custom/woman", label: "custom-woman", body: "woman", layers: [], build: 0 },
];

it("renders 640 px 8-direction flat ID pass with zero skin holes, sleeve slits, or inner-through-outer pokes", async () => {
  pinQuality("high");
  const bytesCache = new Map<string, Uint8Array>();
  for (const ch of new Set(GLB_CASES.map((c) => c.ch))) {
    bytesCache.set(ch, await untexturedBytes(`${ch.replace("/", "-")}.glb`));
  }
  const faults: string[] = [];

  for (const spec of GLB_CASES) {
    const custom = spec.body
      ? customLook({ id: "id-check", age: 36, character: spec.ch, appearance: {
        body: { legs: spec.build ?? 0, hips: spec.build ?? 0, build: spec.build ?? 0, waist: spec.build ?? 0, chest: spec.build ?? 0, shoulders: spec.build ?? 0 },
        wear: { layers: [...(spec.layers ?? [])] },
      } }) : undefined;
    const looks = Object.assign(() => "person" as const, { character: () => spec.ch, custom: () => custom });
    const mesh = cityMesh(); mesh.looks = looks;
    const layer = new PersonLayer({ load: () => Promise.resolve(bytesCache.get(spec.ch)!), prepare: () => Promise.resolve() });
    await vi.waitFor(() => { expect(layer.ready(spec.ch)).toBe(true); });

    const poses = [
      { name: "stand", traffic: trafficInstances([{ id: "p", mode: "walk", at: [0, FLOOR, 0], heading: 0, scale, posture: "standing", moving: false }], "modern", {}, undefined, looks) },
      { name: "walk", traffic: trafficInstances([{ id: "p", mode: "walk", at: [0, FLOOR, 0], heading: 0, scale, posture: "standing", moving: true, step: .35 }], "modern", {}, undefined, looks) },
      { name: "sit", traffic: trafficInstances([{ id: "p", mode: "walk", at: [0, FLOOR + .42 * MODEL_PER_METRE - robotSeatHeight * scale, 0], heading: 0, scale, posture: "seated", moving: false,
        rest: { kind: "sofa", armrest: 1, ...sofaMeasures, floor: .42 * MODEL_PER_METRE, act: "game" } as RestTag }], "modern", {}, undefined, looks) },
      { name: "desk", traffic: trafficInstances([{ id: "p", mode: "walk", at: [0, FLOOR + .45 * MODEL_PER_METRE - robotSeatHeight * scale, 0], heading: 0, scale, posture: "seated", moving: false,
        rest: { kind: "desk", top: .26, floor: .45 * MODEL_PER_METRE } as RestTag }], "modern", {}, undefined, looks) },
    ];

    for (const p of poses) {
      const frame = robotBodyFrame(simpleCam, mesh, null, p.traffic, 64, "p", { tick: 2, idle: 50 });
      const part = frame.traffic?.find((q): q is BodyPart => "character" in q && !!q.character);
      if (!part) throw Error(`missing part for ${spec.label} ${p.name}`);
      layer.begin();
      expect(layer.take({ ...part, shape: new Float32Array(0), deformation: null })).toBe(true);
      const drawn: Object3D[] = [];
      layer.emit(drawn, lighting);
      const holder = drawn.find((o) => o.type === "Group")!;
      holder.updateMatrixWorld(true);

      const sources = extractGlbIdSources(holder);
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
        faults.push(`${spec.label} @ ${p.name} (${worstDir}deg): skin=${maxSkin}px slit=${maxSlit}px inner=${maxInner}px`);
      }
      const seam = measureCollarCuffSmoothness(holder, sources);
      if (seam.collarMm > 4 || seam.cuffLMm > 4 || seam.cuffRMm > 4 || seam.collarGapMm > 4 || seam.collarShirtBetweenPx > 0 || seam.collarSlitPx > 0) {
        faults.push(
          `${spec.label} @ ${p.name} (${seam.worstDir}deg): collar=${seam.collarMm.toFixed(1)}mm cuffL=${seam.cuffLMm.toFixed(1)}mm cuffR=${seam.cuffRMm.toFixed(1)}mm gap=${seam.collarGapMm.toFixed(1)}mm innerShirt=${seam.collarShirtBetweenPx}px slitUnderBand=${seam.collarSlitPx}px`,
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
