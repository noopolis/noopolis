// The measured trees of Doral: one instanced draw a kind and level of detail, with the trees the camera sees alone. In the air
// every tree has the level of the view, on the ground each one the level of its size in the picture.
import {
  Color, Euler, Frustum, Group, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, Sphere,
  type Camera, type Material,
} from "three";
import { CITY_UNIT } from "@noopolis/model";
import { buildBroadleafProto, buildPalmProto, GROUND_Y, makeShadowDiscTexture, parkingSlotHash, TAU, type AerialLod } from "./doral-aerial-geo.ts";
import { DORAL_ORIGIN_BUILDER } from "./doral-entrance-placements.ts";
import type { SitePalm } from "./doral-site-palms.ts";
import type { DoralTreeSwap } from "./doral-tree-swap.ts";

const LODS = ["near", "mid", "far"] as const, KINDS = 7;
const OLIVE = new Color().setRGB(92 / 255, 104 / 255, 62 / 255, SRGBColorSpace);
/** Under these sizes in the picture, in pixels across, a tree on the ground takes the next level. */
const MID_PX = 46, FAR_PX = 16;

interface Tree { readonly kind: number; readonly at: Matrix4; readonly tint: Color; readonly round: Sphere; readonly palm: SitePalm | null; readonly finished: boolean }

const hasFinishedPalms = (x: number, z: number): boolean =>
  Math.hypot(x - DORAL_ORIGIN_BUILDER[0], z - DORAL_ORIGIN_BUILDER[2]) * CITY_UNIT < 60 || Math.hypot(x + 182, z - 16) * CITY_UNIT < 36;

/** True when a tree stands inside or touching the fenced tennis court enclosure (42.6 m x 78.2 m around [-217.1, 66.45]). */
export const inTennisCourt = (x: number, z: number): boolean =>
  Math.abs(x + 217.1) <= 21.3 / CITY_UNIT + 0.12 && Math.abs(z - 66.45) <= 39.1 / CITY_UNIT + 0.12;

export class DoralAirTrees {
  readonly group = new Group();
  private readonly trees: Tree[] = [];
  private readonly meshes: (readonly InstancedMesh[] | null)[] = [];
  private readonly shade: InstancedMesh;
  private readonly shadeOnGround: number;
  private readonly frustum = new Frustum();
  private readonly seen = new Matrix4();
  private last = "";

  /** data: `stride` numbers a tree, x, z, height and crown in tenths, its kind and the colour of the picture; `own` of them are of the resort. */
  constructor(data: readonly number[], own: number, stride: number, swap: DoralTreeSwap, palmMat: Material, leafMat: Material) {
    const kinds: { x: number; z: number; h: number; cr: number; yaw: number; tint: Color }[][] = Array.from({ length: KINDS }, () => []);
    const shadows: { x: number; z: number; h: number; cr: number }[] = [];
    for (let i = 0; i + stride - 1 < data.length; i += stride) {
      const x = data[i]! / 10, z = data[i + 1]! / 10;
      const h = Math.max(2.6, data[i + 2]! / 10) / CITY_UNIT;
      const cr = Math.max(2.0, data[i + 3]! / 10) / CITY_UNIT;
      const kind = Math.min(6, Math.max(0, data[i + 4]!));
      if (Math.hypot(x - DORAL_ORIGIN_BUILDER[0], z - DORAL_ORIGIN_BUILDER[2]) * CITY_UNIT < 8.5 || inTennisCourt(x, z)) continue;
      const r1 = parkingSlotHash(i * 13 + 7, kind * 29 + 3);
      const [tr, tg, tb] = stride >= 8 ? [data[i + 5]!, data[i + 6]!, data[i + 7]!] : [82, 104, 60];
      // One picture sample is purer than a whole crown: the leaves of the town share a dusty olive.
      const tint = new Color().setRGB(tr / 255, tg / 255, tb / 255, SRGBColorSpace).lerp(OLIVE, kind < 4 ? 0.25 : 0.16)
        .multiplyScalar(i < own ? 1 : 1.7); // far crowns show their own shade, not the picture
      kinds[kind]!.push({ x, z, h, cr, yaw: r1 * TAU, tint });
      shadows.push({ x, z, h, cr });
    }
    // The trees around the entrance and the Welcome Spot go last: on the ground the finished palms stand there instead.
    for (const list of [...kinds, shadows]) list.sort((a, b) => Number(hasFinishedPalms(a.x, a.z)) - Number(hasFinishedPalms(b.x, b.z)));

    const rotM = new Matrix4(), sclM = new Matrix4(), tilt = new Euler(), leaf = new Color(), broad = LODS.map(buildBroadleafProto);
    kinds.forEach((list, kind) => {
      if (!list.length) { this.meshes.push(null); return; }
      const protos = kind < 4 ? LODS.map((lod) => buildPalmProto(kind, lod)) : broad;
      // A leafy crown reaches past its measured middle ring, so it is set a little narrower.
      const spread = kind < 4 ? 1 : 0.9;
      protos[0]!.computeBoundingSphere();
      list.forEach((t, j) => {
        const at = new Matrix4().makeTranslation(t.x, GROUND_Y, t.z);
        // No two palms stand the same: a quarter in height, up to two degrees of lean, their own turn, crown and green.
        const own = kind < 4 ? parkingSlotHash(j * 3 + 1, kind + 41) : 0.5, bend = kind < 4 ? 0.045 : 0, tone = parkingSlotHash(j + 7, kind + 5) - 0.5;
        rotM.makeRotationFromEuler(tilt.set((parkingSlotHash(j, kind + 13) - 0.5) * bend, t.yaw, (parkingSlotHash(j, kind + 29) - 0.5) * bend, "XZY"));
        const oval = kind < 4 ? 0 : 0.36 * (parkingSlotHash(j * 7 + 1, kind) - 0.5); // no broad crown is round
        sclM.makeScale(t.cr * spread * (1 + oval) * (0.84 + 0.32 * own), t.h * (0.80 + 0.40 * own ** 0.8), t.cr * spread * (1 - oval) * (0.84 + 0.32 * own));
        at.multiply(rotM).multiply(sclM);
        const finished = hasFinishedPalms(t.x, t.z), round = protos[0]!.boundingSphere!.clone().applyMatrix4(at);
        const tint = new Color().copy(t.tint).multiply(leaf.setRGB(1 + 0.48 * tone, 1 + 0.19 * tone, 1 - 0.36 * tone)).multiplyScalar(0.82 + 0.36 * own);
        this.trees.push({ kind, at, tint, round, finished, palm: kind < 4 && !finished ? swap.add(t, kind) : null });
      });
      this.meshes.push(protos.map((proto) => {
        const mesh = new InstancedMesh(proto, kind < 4 ? palmMat : leafMat, list.length);
        mesh.setColorAt(0, leaf); mesh.count = 0; mesh.frustumCulled = false;
        this.group.add(mesh);
        return mesh;
      }));
    });

    const mat = new MeshBasicMaterial({ map: makeShadowDiscTexture(), transparent: true, opacity: 0.26, depthWrite: false }), at = new Matrix4();
    this.shade = new InstancedMesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat, Math.max(1, shadows.length));
    shadows.forEach((s, j) => {
      at.makeTranslation(s.x - s.h * 0.26, GROUND_Y + 0.042, s.z - s.h * 0.14);
      this.shade.setMatrixAt(j, at.multiply(rotM.makeRotationY(0.45)).multiply(sclM.makeScale(s.cr * 1.15, 1, s.cr * 0.80)));
    });
    this.shadeOnGround = shadows.filter((t) => !hasFinishedPalms(t.x, t.z)).length;
    this.shade.renderOrder = -1; this.shade.frustumCulled = false;
    this.group.add(this.shade);
  }

  /** high: the air picture shows the entrance too. focal: pixels a unit has one unit from the eye, 0 for a flat view. gone: these palms stand finished. */
  look(camera: Camera, lod: AerialLod, high: boolean, focal: number, shade: number, gone: ReadonlySet<SitePalm>): void {
    (this.shade.material as MeshBasicMaterial).opacity = shade;
    this.shade.count = high ? this.trees.length : this.shadeOnGround;
    this.seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const now = [...this.seen.elements, lod, high, focal, gone.size, ...gone.size ? [[...gone][0]!.x, [...gone].at(-1)!.x] : []].join();
    if (now === this.last) return;
    this.last = now;
    this.frustum.setFromProjectionMatrix(this.seen);
    for (const mesh of this.meshes.flat()) if (mesh) mesh.count = 0;
    const eye = camera.position, least = LODS.indexOf(lod);
    for (const { kind, at, tint, round, palm, finished } of this.trees) {
      if (finished && !high || palm && gone.has(palm) || !this.frustum.intersectsSphere(round)) continue;
      const px = high || !focal ? Infinity : 2 * round.radius * focal / Math.max(0.01, round.center.distanceTo(eye));
      const mesh = this.meshes[kind]![Math.max(least, px < FAR_PX ? 2 : px < MID_PX ? 1 : 0)]!;
      mesh.setMatrixAt(mesh.count, at); mesh.setColorAt(mesh.count, tint); mesh.count++;
    }
    for (const mesh of this.meshes.flat()) if (mesh?.count) for (const buffer of [mesh.instanceMatrix, mesh.instanceColor!]) {
      buffer.clearUpdateRanges(); buffer.addUpdateRange(0, mesh.count * buffer.itemSize);
      buffer.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const mesh of [this.shade, ...this.meshes.flat()]) { mesh?.geometry.dispose(); mesh?.dispose(); }
    const mat = this.shade.material as MeshBasicMaterial;
    mat.map?.dispose(); mat.dispose();
  }
}
