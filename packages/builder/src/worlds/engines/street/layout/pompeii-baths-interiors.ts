// AD 79 P-LOD open-floor interior for the Palaestra Baths / Balneae et palaestra (VIII.2.23, urn:p-lod:id:r8-i2-p23).
// The Stabian, Forum and Central Baths have their own files built from the excavated room outlines
// (pompeii-stabian-baths.ts, pompeii-forum-baths.ts, pompeii-central-baths.ts).
// Sources: P-LOD space.ttl (CC BY 4.0); Mau 1899 ch. XXVII (the private baths at VIII.2.17 and 23, p. 186).
import {
  toPlan, type FloorFixtures, type PlaceFrame, type Point2,
} from "../../../shared/layout/index.ts";
import { bathRoom, type BathRoom } from "./ancient-baths.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import {
  createWorkBridge, drawApodyteriumNiches, drawPraefurniumCore, localAt, newSolids, type WorkBridge,
} from "./pompeii-work-leisure-kit.ts";
import { POMPEII_LM as C, POMPEII_LOOK as LOOK } from "./skin-pompeii-landmarks.ts";

const PAL_BATH_YAW = -21.6 * Math.PI / 180;

function drawSuiteRoom(
  br: WorkBridge, m: ReturnType<typeof newSolids>, room: BathRoom, labels: FloorFixtures["labels"], label: string,
): void {
  const [px, , pz] = toPlan(br.frame, [room.centre[0], 0, room.centre[1]]);
  const centre: Point2 = [px - br.frame.x, pz - br.frame.z];
  bathRoom(m, { ...room, centre, yaw: room.yaw - br.frame.yaw }, br.yGround + 0.005, LOOK);
  if (room.kind === "apodyterium") {
    drawApodyteriumNiches(br, m, room.centre[0], room.centre[1], room.yaw, room.width, room.length);
  }
  labels.push({ name: label, at: [centre[0], br.yGround + 1.15, centre[1]] });
}

/** Palaestra Baths / Balneae et palaestra (VIII.2.23, r8-i2-p23): P-LOD palaestra, bath suite & praefurnium. */
export function palaestraBathsCutaway(map: CityMap, b: MapBuilding): (frame: PlaceFrame) => FloorFixtures[] {
  const outer = b.rings[0] ?? [];
  return (frame) => {
    const m = newSolids(), labels: FloorFixtures["labels"] = [];
    const br = createWorkBridge(frame, map, b);
    br.pave(m, outer, C.travertine, 0);

    // [excavated] North colonnaded Palaestra court (spaces f, fprime).
    br.box(m, -90.6, 129.1, 10.6, 0.05, 8.2, PAL_BATH_YAW, C.arenaSand, 0.03);
    for (const side of [-1, 1] as const) {
      const a = localAt(-90.6, 129.1, PAL_BATH_YAW, -4.6, side * 4.4);
      const c = localAt(-90.6, 129.1, PAL_BATH_YAW, 4.6, side * 4.4);
      br.colRow(m, a, c, 5, 3.0, 0.26, "doric", C.limestone, C.marbleShade, 0.02);
    }
    labels.push({ name: "Palaestra", at: br.pt([-90.6, 129.1], 1.2) });

    // [excavated] Terraced southern bath suite (spaces c/b apodyterium, o frigidarium, n tepidarium, m caldarium).
    const rooms: readonly (BathRoom & { label: string })[] = [
      { kind: "apodyterium", centre: [-90.9, 125.1], width: 4.0, length: 6.4, yaw: PAL_BATH_YAW + Math.PI / 2, label: "Apodyterium" },
      { kind: "frigidarium", centre: [-91.37, 133.15], width: 5.2, length: 5.2, yaw: PAL_BATH_YAW, label: "Frigidarium" },
      { kind: "tepidarium", centre: [-88.15, 131.65], width: 4.4, length: 5.6, yaw: PAL_BATH_YAW + Math.PI / 2, label: "Tepidarium" },
      { kind: "caldarium", centre: [-85.55, 131.25], width: 4.4, length: 6.4, yaw: PAL_BATH_YAW + Math.PI / 2, label: "Caldarium" },
    ];
    for (const rm of rooms) drawSuiteRoom(br, m, rm, labels, rm.label);

    // [excavated] Praefurnium & hypocaust service core (spaces l, 5-8).
    drawPraefurniumCore(br, m, -86.54, 128.73, PAL_BATH_YAW, 4.2, 3.0, false);
    labels.push({ name: "Praefurnium & Hypocaust", at: br.pt([-86.54, 128.73], 1.3) });

    return [{ faces: m.faces, labels }];
  };
}
