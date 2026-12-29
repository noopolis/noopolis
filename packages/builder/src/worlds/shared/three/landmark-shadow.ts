// One shadow shape for each group of a landmark: a building casts the same shadow whatever its parts are made of, so the
// shadow map draws all of them at once.
import { BufferAttribute, BufferGeometry, Matrix4, Mesh, Vector3, type Object3D } from "three";

export interface LandmarkShadow {
  readonly source: Object3D;
  readonly proxy: Mesh;
}

/** Joins the outlines of `casters`, which lie somewhere below `group`, in the group's own frame. */
export function landmarkShadow(group: Object3D, casters: readonly Mesh[]): LandmarkShadow | null {
  let vertices = 0, corners = 0;
  for (const { geometry } of casters) {
    const count = geometry.getAttribute("position").count;
    vertices += count;
    corners += geometry.index?.count ?? count;
  }
  if (!corners) return null;
  const positions = new Float32Array(vertices * 3), index = new Uint32Array(corners);
  group.updateWorldMatrix(true, true);
  const toGroup = new Matrix4().copy(group.matrixWorld).invert(), place = new Matrix4(), point = new Vector3();
  let first = 0, at = 0;
  for (const mesh of casters) {
    const position = mesh.geometry.getAttribute("position"), own = mesh.geometry.index;
    place.multiplyMatrices(toGroup, mesh.matrixWorld);
    for (let i = 0; i < position.count; i++) point.fromBufferAttribute(position, i).applyMatrix4(place).toArray(positions, (first + i) * 3);
    const count = own?.count ?? position.count;
    for (let i = 0; i < count; i++) index[at++] = first + (own ? own.getX(i) : i);
    first += position.count;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setIndex(new BufferAttribute(index, 1));
  const proxy = new Mesh(geometry);
  proxy.frustumCulled = false;
  proxy.matrixAutoUpdate = false;
  return { source: group, proxy };
}
