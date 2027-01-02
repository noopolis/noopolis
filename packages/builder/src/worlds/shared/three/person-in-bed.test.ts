// The people with bodies of their own lie in the near bed as the library's do: the skull on the pillow
// and the sheet below the chin, so that the face is seen.
import { expect, it } from "vitest";
import { Group, Mesh, SkinnedMesh, Vector3 } from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { bedMotion, linenAt, linenFrame, noteDrawnMouth, rigTargets, type OpenFlat, type PlacedBed } from "../layout/index.ts";
import type { BodyTraffic } from "./body-parts.ts";
import { cityMesh } from "./city-mesh.ts";
import { drawnPositions, standingSkin, untexturedCharacter } from "./custom-layer-fit-test-support.ts";
import { mattressTop } from "./flat-furniture.ts";
import { FlatTasks } from "./flat-tasks.ts";
import { drape } from "./linen-cover.ts";
import { pillows, weights } from "./linen-pad.ts";
import { mouthOf, noteMouth } from "./person-glb-mouth.ts";
import { personRig, poseRig } from "./person-glb-rig.ts";
import { robotBodyFrame } from "./robot-body-render.ts";
import type { TrafficItem } from "./scene-input.ts";
import { trafficInstances } from "./traffic-models.ts";

type Vec = [number, number, number];
const METRE = .4167;
const range = (points: readonly Vec[], k: 0 | 1 | 2) => [Math.min(...points.map((p) => p[k])), Math.max(...points.map((p) => p[k]))] as const;
const middle = (points: readonly Vec[], k: 0 | 1 | 2) => { const [a, b] = range(points, k); return (a + b) / 2; };

/** Every vertex of a body as drawn in the world, under the bone that moves it most or the name of its part of the head. */
async function vertices(item: TrafficItem, file: string): Promise<Map<string, Vec[]>> {
  const draw = item.character!, body = clone((await untexturedCharacter(file)).scene), rig = personRig(body), size = draw.legs / rig.legLength;
  const holder = new Group().add(body), mouth = mouthOf(body);
  poseRig(rig, rigTargets(draw.rest, draw.pose, draw.surfaces), 1 / size);
  holder.updateMatrixWorld(true);
  noteMouth(draw.id, mouth, holder, draw.rest, draw.pose, size);
  const [c = 1, s = 0] = item.turn, parts = new Map<string, Vec[]>();
  const put = (name: string, px: number, py: number, pz: number): void => {
    const x = pz * size, z = -px * size, at: Vec = [item.at[0]! + item.scale * (c * x - s * z), item.at[1]! + item.scale * py * size, item.at[2]! + item.scale * (s * x + c * z)];
    (parts.get(name) ?? parts.set(name, []).get(name)!).push(at);
  };
  body.traverse((node) => {
    if (node instanceof SkinnedMesh) {
      const points = drawnPositions(node), joints = node.geometry.getAttribute("skinIndex"), weight = node.geometry.getAttribute("skinWeight");
      for (let i = 0; i < points.length / 3; i++) {
        const most = [0, 1, 2, 3].reduce((a, b) => weight.getComponent(i, b) > weight.getComponent(i, a) ? b : a);
        put(node.skeleton.bones[joints.getComponent(i, most)]!.name, points[i * 3]!, points[i * 3 + 1]!, points[i * 3 + 2]!);
      }
    } else if (node instanceof Mesh) {
      const points = node.geometry.getAttribute("position"), v = new Vector3();
      for (let i = 0; i < points.count; i++) { v.fromBufferAttribute(points, i).applyMatrix4(node.matrixWorld); put("head " + node.name, v.x, v.y, v.z); }
    }
  });
  return parts;
}

async function asleep(ids: readonly string[], lanes: readonly number[], unit: number, size: number, minute: number) {
  const beds = ids.map((id, i): PlacedBed => ({ id, at: [0, .31 * unit, lanes[i]! * unit], heading: 0, scale: size * unit,
    cover: { id: ids[0]!, edge: Math.sign(lanes[i]!) || 1, length: 1.81 * unit, width: 1.86 * unit, height: .31 * unit, offset: lanes[i]! * unit } }));
  const linen = linenAt({ berths: beds, keeper: beds[0]!, habit: "make", start: 452, replace: 562 }, minute), metre = METRE * unit / .5874;
  const flat = { beds: [linen], fixtures: [{ name: "cooker-60", at: [9, 0, 9], scale: [metre, metre, metre] }], near: true, lockdown: true, night: { minute, seed: "test", partners: new Map() } } as unknown as OpenFlat;
  const sleeps = new Map(beds.map((b) => [b.id, bedMotion(b.cover, b.id, minute, 0)]));
  const camera = { w: 800, h: 800, scale: 215, down: [0, -1, 0] as const, project: () => ({ x: 400, y: 400, depth: 0 }) };
  const looks = Object.assign(() => "person" as const, { character: (who: string) => "almagro/" + who });
  const traffic = trafficInstances(beds.map((b) => ({ id: b.id, mode: "walk", posture: "sleeping", at: b.at, heading: b.heading, scale: b.scale, bed: sleeps.get(b.id) })) as never, "modern", {}, undefined, () => "person");
  const lie = (): TrafficItem[] => new FlatTasks().update(flat, traffic as readonly BodyTraffic[], robotBodyFrame(camera, Object.assign(cityMesh(), { looks }), null, traffic, Infinity, null, { tick: 2 } as never).traffic as TrafficItem[], 0) as TrafficItem[];
  const frame = linenFrame(beds[0]!), loads = weights(linen, new Map([...sleeps].map(([id, bed]) => [id, bed])), metre), rise = (mattressTop * metre - beds[0]!.cover.height) / unit;
  // Into the frame of the bed: across, up, toward the foot.
  const inBed = ([x, y, z]: Vec): Vec => [(z - frame.origin[2]) / unit, (y - frame.origin[1]) / unit, (frame.origin[0] - x) / unit];
  const cases: Vec[] = [], sheet: Vec[] = [];
  pillows((x, y, z) => cases.push([x, y, z]), loads, 1.86, linen.straight);
  drape((x, y, z) => sheet.push([x, y + rise, z]), 1.86, linen, loads, 0, true);
  // The lips are known from the first time that a person is drawn.
  const draw = () => Promise.all(beds.map((b) => vertices(lie().find((t) => t.character?.id === b.id)!, `almagro-${b.id}.glb`)));
  await draw();
  return (await draw()).map((parts, i) => {
    const of = (name: string) => parts.get(name)!.map(inBed), slip = cases.slice(i * cases.length / ids.length, (i + 1) * cases.length / ids.length);
    const face = of("head Eyes"), skin = of("head Skin");
    const hem = sheet.filter((p) => Math.abs(p[0] - lanes[i]!) < .15), collar = [...parts].filter(([name]) => name.startsWith("clavicle")).flatMap(([, points]) => points.map(inBed));
    return { skull: [middle(skin, 0), middle(face, 2)], pillow: [middle(slip, 0), middle(slip, 2)], hem: Math.min(...hem.map((p) => p[2])), collar: middle(collar, 2), chin: range(skin, 2)[1] };
  });
}

it("lays every own body with the skull on a pillow, and the sheet below the chin", async () => {
  const people = [["lucia", "diego"], ["ines", "tomas"], ["rosa"]];
  await Promise.all(people.flat().map(standingSkin));
  for (const ids of people) for (const unit of [.5874, 1]) for (const size of [.9, 1]) for (const minute of [180, 300, 1415]) {
    const lying = await asleep(ids, ids.length === 1 ? [0] : [-.37, .37], unit, size, minute);
    for (const [i, s] of lying.entries()) {
      const who = `${ids[i]} at ${minute}, bed ${unit}, size ${size} ` + JSON.stringify(s, (_, v: unknown) => typeof v === "number" ? Math.round(v * 1000) / 1000 : v);
      // Turning in sleep moves the head a little way on its pillow, never off it.
      for (const k of [0, 1]) expect(Math.abs(s.skull[k]! - s.pillow[k]!), who).toBeLessThan(.07);
      expect(s.hem, who).toBeGreaterThan(s.chin);
      expect(s.hem, who).toBeLessThan(s.collar + .16);
    }
    for (const id of ids) noteDrawnMouth(id, undefined);
  }
}, 60000);
