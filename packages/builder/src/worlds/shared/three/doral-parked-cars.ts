// The car parks of Doral from the air: painted bays, and light copies of the arrival cars in them. Cars beside the eye have
// up to 7000 triangles, the rows around about 1400, all others under 300 (scripts/build-doral-parked-cars.ts); the bays come from scripts/build-doral-parking.py.
import {
  BufferGeometry, Color, Float32BufferAttribute, Frustum, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, SRGBColorSpace, Sphere, Vector3,
  type Camera,
} from "three";
import { joined } from "./doral-shapes.ts";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { CITY_UNIT } from "@noopolis/model";
import { GROUND_Y, makeShadowDiscTexture, parkingSlotHash, shadeGeoColors } from "./doral-aerial-geo.ts";
import type { StreetCarId, StreetCarPlacement } from "./street-car-catalog.ts";

const KINDS = ["sedan", "suv", "van", "coach"] as const;
type Kind = (typeof KINDS)[number];
interface Car { kind: Kind; level: number; at: Matrix4; x: number; z: number; paint: Color; finished?: StreetCarPlacement }

// The finished street cars (street-car-layer.ts) that stand for each kind near the eye; coaches keep their light copy.
const FINISHED: Readonly<Record<Kind, readonly StreetCarId[]>> = {
  sedan: ["estate-mid", "hatch-compact-a", "estate-compact", "hatch-compact-b"], suv: ["suv-compact-a", "suv-compact-b"], van: ["van-delivery-a"], coach: [],
};
const FINISHED_M = 60, CLOSE_M = 16, NEAR_M = 75, LINES_M = 260, EMPTY = 0, OWN = 5;
const DARK = [0x16171a, 0x1e2024, 0x26292e, 0x33373d, 0x1b2230], MIXED = [0xd2d3d1, 0xc9cccd, 0x8f9498, 0x2a2d31, 0x4b5157, 0x1d1f23, 0x7c1f22, 0x28415f, 0xb9b2a4], VANS = [0x1c1e22, 0xd3d4d4, 0x2b2e33, 0xc4c6c7];

/** Baked light times the paint share of the model (1 for paint, near black for glass and tyres). */
function modelOf(gltf: GLTF, name: string, size = 1): BufferGeometry | null {
  const mesh = gltf.scene.getObjectByName(name);
  if (!(mesh instanceof Mesh)) return null;
  const packed = mesh.geometry as BufferGeometry, index = packed.getIndex(), pos = packed.getAttribute("position"), share = packed.getAttribute("color");
  if (!index) return null;
  const out = new BufferGeometry(), xyz = new Float32Array(index.count * 3), p = new Vector3();
  mesh.updateMatrixWorld(true);
  for (let i = 0; i < index.count; i++) p.fromBufferAttribute(pos, index.getX(i)).applyMatrix4(mesh.matrixWorld).multiplyScalar(size).toArray(xyz, i * 3);
  out.setAttribute("position", new Float32BufferAttribute(xyz, 3));
  shadeGeoColors(out, 0xffffff, 0.80, 0, 1.4);
  const light = out.getAttribute("color");
  for (let i = 0; i < index.count; i++) { const s = share.getX(index.getX(i)); light.setXYZ(i, light.getX(i) * s, light.getY(i) * s, light.getZ(i) * s); }
  return out;
}

/** A paved stall and its two 12 cm lines share one instance, including at the edge of a lot. */
export function bayLines(): BufferGeometry {
  const pos: number[] = [], colors: number[] = [];
  function quad(a: number, b: number, end: number, lift: number, shade: number) {
    pos.push(a, lift, -end, a, lift, end, b, lift, end, a, lift, -end, b, lift, end, b, lift, -end);
    for (let i = 0; i < 6; i++) colors.push(shade, shade, shade);
  }
  quad(-1.46, 1.46, 2.8, -.012, .21);
  for (const side of [-1.375, 1.375]) quad(side - .06, side + .06, 2.5, 0, .92);
  return new BufferGeometry().setAttribute("position", new Float32BufferAttribute(pos, 3)).setAttribute("color", new Float32BufferAttribute(colors, 3));
}

export class DoralParkedCars {
  readonly group = new Group();
  private readonly cars: Car[] = [];
  private readonly bays: { at: Matrix4; x: number; z: number }[] = [];
  private readonly models = new Map<Kind, readonly [close: InstancedMesh, near: InstancedMesh, far: InstancedMesh]>();
  private readonly lines: InstancedMesh;
  private readonly shade: InstancedMesh;
  private readonly from = new Vector3(1e9, 0, 0);
  private readonly seen = new Matrix4();
  private readonly frustum = new Frustum();
  private standing: ReadonlySet<StreetCarPlacement> = new Set();
  /** The cars around the eye as finished street cars, for the layer that draws those. */
  near: readonly StreetCarPlacement[] = [];

  /** bays: x and z in hundredths, heading, what stands there. own: the picture's own cars with their paint, ownKinds: what each one is (1 sedan, 2 SUV, 3 van). */
  constructor(gltf: GLTF, bays: readonly number[], own: readonly number[], ownKinds: readonly number[], paintMat: MeshBasicMaterial, lineMat: MeshBasicMaterial) {
    const place = (x: number, z: number, heading: number): Matrix4 => new Matrix4().compose(
      new Vector3(x, GROUND_Y + 0.045, z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), heading * Math.PI / 180), new Vector3(1, 1, 1).divideScalar(CITY_UNIT));
    for (let i = 0; i + 5 < own.length; i += 6) {
      const x = own[i]! / 100, z = own[i + 1]! / 100;
      this.cars.push({ level: 2, kind: KINDS[(ownKinds[i / 6] ?? 1) - 1]!, at: place(x, z, own[i + 2]!), x, z, paint: new Color().setRGB(own[i + 3]! / 255, own[i + 4]! / 255, own[i + 5]! / 255, SRGBColorSpace) });
    }
    for (let i = 0; i + 3 < bays.length; i += 4) {
      const x = bays[i]! / 100, z = bays[i + 1]! / 100, stands = bays[i + 3]!, pick = parkingSlotHash(i * 7 + 3, 11);
      if (stands < 4 || stands === OWN) this.bays.push({ at: place(x, z, bays[i + 2]!), x, z });
      if (stands === EMPTY || stands === OWN) continue;
      const kind = KINDS[stands - 1]!, tones = kind === "suv" ? DARK : kind === "sedan" ? MIXED : VANS;
      // Nobody parks on the line to the centimetre.
      const at = place(x + (pick - 0.5) * 0.16, z + (parkingSlotHash(i, 3) - 0.5) * 0.16, bays[i + 2]! + (parkingSlotHash(i, 17) - 0.5) * 3);
      this.cars.push({ level: 2, kind, at, x, z, paint: new Color(tones[Math.floor(pick * tones.length)]!) });
    }
    this.cars.forEach((car, i) => {
      const ids = FINISHED[car.kind], id = ids[Math.floor(parkingSlotHash(i, 23) * ids.length)], e = car.at.elements;
      if (id) car.finished = { id, at: [e[12]!, e[13]!, e[14]!], yaw: -Math.atan2(e[8]!, e[10]!), paintHex: car.paint.getHex(), scale: 1 / CITY_UNIT, plain: true };
    });
    for (const kind of KINDS) {
      const count = this.cars.filter(c => c.kind === kind).length, far = modelOf(gltf, `${kind}-far`);
      // The far model, a little smaller, fills the finer ones, so no light shows through its seams.
      const core = modelOf(gltf, `${kind}-far`, 0.96)?.translate(0, 0.03, 0);
      const filled = (level: string): BufferGeometry | null => { const body = modelOf(gltf, `${kind}-${level}`); return body && core ? joined([body, core]) : null; };
      const close = filled("close"), near = filled("near");
      if (count && close && near && far) this.models.set(kind, [new InstancedMesh(close, paintMat, count), new InstancedMesh(near, paintMat, count), new InstancedMesh(far, paintMat, count)]);
    }
    this.lines = new InstancedMesh(bayLines(), lineMat, Math.max(1, this.bays.length));
    this.lines.renderOrder = -0.6;
    this.shade = new InstancedMesh(new PlaneGeometry(3.3, 6.4).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ map: makeShadowDiscTexture(), transparent: true, opacity: 0.95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), Math.max(1, this.cars.length));
    this.shade.renderOrder = -0.5;
    const low = new Matrix4(), long = new Matrix4().makeScale(1, 1, 2);
    this.cars.forEach((car, i) => {
      low.copy(car.at); if (car.kind === "coach") low.multiply(long);
      low.elements[12]! -= 0.12; low.elements[13] = GROUND_Y + 0.043; low.elements[14]! -= 0.06; // the sun of the air picture stands in the south-east
      this.shade.setMatrixAt(i, low);
    });
    for (const mesh of [this.lines, this.shade, ...[...this.models.values()].flat()]) { mesh.frustumCulled = false; this.group.add(mesh); }
  }

  /** Sorts cars and bays by their distance to the eye, each time it has moved more than 5 m or other finished cars are drawn. */
  sync(eye: Vector3, camera: Camera, finished: ReadonlySet<StreetCarPlacement> = this.standing): void {
    if (this.from.distanceTo(eye) * CITY_UNIT >= 5 || finished !== this.standing) this.sort(eye, finished);
    this.look(camera);
  }

  private sort(eye: Vector3, finished: ReadonlySet<StreetCarPlacement>): void {
    this.from.copy(eye); this.standing = finished; this.seen.makeScale(0, 0, 0);
    const away = (x: number, z: number): number => Math.hypot(x - eye.x, eye.y, z - eye.z) * CITY_UNIT;
    this.near = this.cars.flatMap((car) => car.finished && away(car.x, car.z) < FINISHED_M ? [car.finished] : []);
    for (const car of this.cars) { const far = away(car.x, car.z); car.level = far < CLOSE_M ? 0 : far < NEAR_M ? 1 : 2; }
    this.lines.count = 0;
    for (const bay of this.bays) if (away(bay.x, bay.z) < LINES_M) this.lines.setMatrixAt(this.lines.count++, bay.at);
    this.lines.instanceMatrix.needsUpdate = true;
  }

  /** Draws the cars the camera sees. */
  private look(camera: Camera): void {
    const now = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (now.equals(this.seen)) return;
    this.seen.copy(now); this.frustum.setFromProjectionMatrix(now);
    const meshes = [...this.models.values()].flat(), round = new Sphere();
    for (const mesh of meshes) mesh.count = 0;
    for (const car of this.cars) {
      if (car.finished && this.standing.has(car.finished)) continue;
      const mesh = this.models.get(car.kind)?.[car.level];
      round.center.set(car.x, GROUND_Y + 0.4, car.z); round.radius = (car.kind === "coach" ? 7 : 3.6) / CITY_UNIT;
      if (!mesh || !this.frustum.intersectsSphere(round)) continue;
      mesh.setMatrixAt(mesh.count, car.at); mesh.setColorAt(mesh.count, car.paint); mesh.count++;
    }
    for (const mesh of meshes) { mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; }
  }

  dispose(): void {
    for (const mesh of [this.lines, this.shade, ...[...this.models.values()].flat()]) { mesh.geometry.dispose(); mesh.dispose(); }
    const mat = this.shade.material as MeshBasicMaterial;
    mat.map?.dispose(); mat.dispose();
  }
}
