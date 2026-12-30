// Evening light of Doral from the air: a lit glass on every mapped road lamp and on the lamps of the lagoon bridge, and its warm pool on the ground.
import {
  AddEquation, CanvasTexture, Color, CustomBlending, Group, InstancedMesh, Matrix4, MeshBasicMaterial, OneFactor, PlaneGeometry, ZeroFactor,
} from "three";
import { gem } from "./doral-shapes.ts";
import { CITY_UNIT } from "@noopolis/model";
import { GROUND_Y } from "./doral-aerial-geo.ts";

const GLASS_M = 3.7, BRIDGE_GLASS_M = 5.0, POOL_M = 9;
// The four end lamps of the bridge as city-doral-detail.ts places it: middle, heading, half length and half width in metres.
const BRIDGE = { x: -113.2, z: 33.5, turn: -1.38, along: 12, across: 5.2 };

/** Light on the ground falls off from the foot of the lamp without an edge. */
function poolPicture(): CanvasTexture {
  const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d")!;
  canvas.width = canvas.height = 64;
  const fall = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (let k = 0; k <= 8; k++) { const v = Math.round(255 * (1 - k / 8) ** 2 * (3 - 2 * (1 - k / 8))); fall.addColorStop(k / 8, `rgb(${v},${v},${v})`); }
  ctx.fillStyle = fall; ctx.fillRect(0, 0, 64, 64);
  return new CanvasTexture(canvas);
}

export class DoralAirLamps {
  readonly group = new Group();
  private readonly glassMat = new MeshBasicMaterial({ toneMapped: false });
  // Light adds to the colours only: the alpha of the picture tells the later passes what they may change.
  private readonly poolMat = new MeshBasicMaterial({ map: poolPicture(), blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, toneMapped: false });
  private readonly meshes: readonly InstancedMesh[];

  /** lamps: x and z in tenths of a unit. */
  constructor(lamps: readonly number[]) {
    const spots: [x: number, z: number, high: number][] = [];
    for (let i = 0; i + 1 < lamps.length; i += 2) spots.push([lamps[i]! / 10, lamps[i + 1]! / 10, GLASS_M]);
    const c = Math.cos(BRIDGE.turn) / CITY_UNIT, s = Math.sin(BRIDGE.turn) / CITY_UNIT;
    for (const a of [-BRIDGE.along, BRIDGE.along]) for (const b of [-BRIDGE.across, BRIDGE.across]) spots.push([BRIDGE.x + c * a - s * b, BRIDGE.z + s * a + c * b, BRIDGE_GLASS_M]);
    const glass = new InstancedMesh(gem(0.30 / CITY_UNIT, true), this.glassMat, spots.length);
    const pool = new InstancedMesh(new PlaneGeometry(2 * POOL_M / CITY_UNIT, 2 * POOL_M / CITY_UNIT).rotateX(-Math.PI / 2), this.poolMat, spots.length), at = new Matrix4();
    spots.forEach(([x, z, high], i) => {
      glass.setMatrixAt(i, at.makeTranslation(x, GROUND_Y + high / CITY_UNIT, z));
      pool.setMatrixAt(i, at.makeTranslation(x, GROUND_Y + 0.05, z));
    });
    // On the bridge the pools of several lamps lie on each other.
    spots.forEach((spot, i) => pool.setColorAt(i, new Color(0xffffff).multiplyScalar(spot[2] === BRIDGE_GLASS_M ? 0.35 : Math.hypot(spot[0] - BRIDGE.x, spot[1] - BRIDGE.z) * CITY_UNIT < 20 ? 0.6 : 1)));
    pool.renderOrder = -0.3;
    this.meshes = [pool, glass];
    for (const mesh of this.meshes) { mesh.frustumCulled = false; this.group.add(mesh); }
  }

  /** night: 0 by day, 1 at night. above: 0 on the street, where the city lights its own lamps, 1 in the air. */
  sync(night: number, above: number): void {
    const lit = Math.max(0, Math.min(1, (night - 0.15) / 0.5)) * above;
    this.group.visible = lit > 0;
    this.glassMat.color.copy(new Color(1.0, 0.80, 0.50)).multiplyScalar(0.4 + 0.6 * lit);
    this.poolMat.color.copy(new Color(0.19, 0.112, 0.042)).multiplyScalar(lit);
  }

  dispose(): void {
    for (const mesh of this.meshes) { mesh.geometry.dispose(); mesh.dispose(); }
    this.poolMat.map?.dispose(); this.poolMat.dispose(); this.glassMat.dispose();
  }
}
