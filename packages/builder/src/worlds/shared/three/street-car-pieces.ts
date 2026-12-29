// The splinters of glass and plastic a crash throws on the road (layout/car-crash-scene.ts), in one draw. A crumb of
// glass is a flat little stone that glints; it flies from the car to its place and stays.
import { Color, InstancedMesh, Matrix4, MeshStandardMaterial, OctahedronGeometry, Quaternion, Vector3 } from "three";
import type { CrashPiece } from "../layout/index.ts";
import { eyeDepth, eyeDepthUniform } from "./eye-depth.ts";

const TINT: Readonly<Record<CrashPiece["kind"], number>> = { glass: 0xb9cdc9, amber: 0xd06a10, red: 0x9c1414, plastic: 0x1d1f22 };
const UP = new Vector3(0, 1, 0);

export class CrashPieces {
  readonly mesh: InstancedMesh;
  private readonly place = new Matrix4();
  private readonly turn = new Quaternion();
  private readonly pieces: readonly CrashPiece[];
  private readonly unit: number;

  /** `unit` is how many metres a unit of the scene has. */
  constructor(pieces: readonly CrashPiece[], unit: number, depth: { value: number[] }) {
    this.pieces = pieces; this.unit = unit;
    const material = new MeshStandardMaterial({ roughness: .22, metalness: 0, flatShading: true });
    material.onBeforeCompile = (shader) => {
      shader.uniforms["eyeDepth"] = depth;
      shader.vertexShader = `${eyeDepthUniform}\n${shader.vertexShader.replace("#include <project_vertex>", `#include <project_vertex>\n${eyeDepth}`)}`;
    };
    this.mesh = new InstancedMesh(new OctahedronGeometry(1, 0), material, Math.max(1, pieces.length));
    this.mesh.frustumCulled = false;
    const color = new Color();
    pieces.forEach(({ kind }, i) => { this.mesh.setColorAt(i, color.setHex(TINT[kind])); });
  }

  /** Puts every piece where it is `t` seconds after the start of the crash. */
  at(t: number): void {
    const { pieces, unit, place, turn } = this, at = new Vector3(), size = new Vector3();
    pieces.forEach(({ from, to, start, flight, size: wide, turn: way, kind }, i) => {
      const f = Math.min(1, (t - start) / flight), shown = f > 0 ? wide / unit / 2 : 0;
      at.set(from[0] + (to[0] - from[0]) * f, f < 1 ? from[1] * (1 - f * f) : to[1], from[2] + (to[2] - from[2]) * f).divideScalar(unit);
      size.set(shown, shown * (f < 1 ? .8 : kind === "plastic" ? .22 : .5), shown * (kind === "plastic" ? .45 : .8));
      this.mesh.setMatrixAt(i, place.compose(at, turn.setFromAxisAngle(UP, way + (1 - Math.max(0, f)) * 9), size));
    });
    this.mesh.count = pieces.length;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void { this.mesh.geometry.dispose(); (this.mesh.material as MeshStandardMaterial).dispose(); this.mesh.dispose(); }
}
