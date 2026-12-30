// The measured palms of Doral around the eye as finished library palms: every palm of one kind in one instanced draw a
// material. From further off the light copies of the air layer (doral-aerial-layer.ts) stand in the same places.
import { Frustum, Group, InstancedMesh, Matrix4, Quaternion, Sphere, Vector3, type Camera } from "three";
import type { DoralPiece } from "./doral-part-pieces.ts";

/** A measured palm: place, height and crown width in metres of the entrance scene, its kind and its own turn. */
export interface SitePalm {
  readonly x: number; readonly y: number; readonly z: number;
  readonly high: number; readonly crown: number; readonly kind: number; readonly yaw: number;
}

/** The library palm of each kind, how tall it is and how wide its crown. */
const LIBRARY: readonly (readonly [part: string, high: number, crown: number])[] = [
  ["royal-palm-a", 16.2, 9.0], ["royal-palm-b", 15.4, 9.4], ["date-palm", 9.3, 10.6], ["royal-palm-e", 15.8, 9.0],
];
export const SITE_PALMS_M = 62;
const MOST = 56, UP = new Vector3(0, 1, 0);

export class DoralSitePalms {
  readonly group = new Group();
  /** The palms that stand here now, for the layer that keeps the light copies. */
  standing: ReadonlySet<SitePalm> = new Set();
  private wanted: readonly SitePalm[] = [];
  private readonly batches = new Map<string, readonly InstancedMesh[]>();
  private readonly stands = new Map<string, readonly Matrix4[]>();
  private readonly frustum = new Frustum();
  private changed = false;

  /** palms: nearest first. */
  set(palms: readonly SitePalm[]): void {
    if (palms === this.wanted) return;
    this.wanted = palms; this.changed = true;
  }

  /** Stands the wanted palms whose library palm is in. `library` gives its pieces, or starts loading them. */
  sync(library: (part: string) => readonly DoralPiece[] | undefined): void {
    if (!this.changed) return;
    const standing = new Set<SitePalm>(), turn = new Quaternion(), seen = this.wanted.slice(0, MOST);
    let missing = false;
    LIBRARY.forEach(([part, high, crown], kind) => {
      const palms = seen.filter((palm) => palm.kind === kind);
      if (!this.batches.has(part) && palms.length) {
        const pieces = library(part);
        if (!pieces) { missing = true; return; }
        this.batches.set(part, this.batch(pieces));
      }
      this.stands.set(part, palms.map((palm) => {
        standing.add(palm);
        const tall = palm.high / high, wide = Math.min(tall * 1.3, Math.max(tall * 0.78, palm.crown / crown));
        return new Matrix4().compose(new Vector3(palm.x, palm.y, palm.z), turn.setFromAxisAngle(UP, palm.yaw), new Vector3(wide, tall, wide));
      }));
    });
    this.standing = standing;
    this.changed = missing;
  }

  /** Puts the palms the camera sees into the draws. */
  look(camera: Camera): void {
    const place = new Matrix4(), sphere = new Sphere();
    this.group.updateWorldMatrix(true, false);
    this.frustum.setFromProjectionMatrix(place.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(this.group.matrixWorld));
    for (const [part, batch] of this.batches) {
      const [, high, crown] = LIBRARY.find(([name]) => name === part)!, round = Math.hypot(high, crown) / 2;
      const seen = (this.stands.get(part) ?? []).filter((at) => this.frustum.intersectsSphere(sphere.set(new Vector3(0, high / 2, 0), round * 1.1).applyMatrix4(at)));
      for (const mesh of batch) {
        seen.forEach((at, i) => mesh.setMatrixAt(i, place.multiplyMatrices(at, mesh.userData["own"] as Matrix4)));
        mesh.count = seen.length; mesh.visible = seen.length > 0;
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
  }

  private batch(pieces: readonly DoralPiece[]): InstancedMesh[] {
    // The blended rims of softenLeafEdges are for palms at arm's length only.
    return pieces.filter(({ order }) => order !== 2).map(({ geometry, material, own }) => {
      const mesh = new InstancedMesh(geometry, material, MOST);
      mesh.userData["own"] = own;
      mesh.count = 0; mesh.receiveShadow = false; mesh.frustumCulled = false;
      this.group.add(mesh);
      return mesh;
    });
  }

  /** Geometry and materials belong to the library. */
  dispose(): void {
    for (const mesh of [...this.batches.values()].flat()) mesh.dispose();
    this.batches.clear(); this.group.clear();
  }
}
