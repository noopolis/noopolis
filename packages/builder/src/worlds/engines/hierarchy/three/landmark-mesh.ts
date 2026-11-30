// Landmark models as three.js meshes: flat-coloured faces, windows drawn over their wall, and the
// thin dark outline every face had on the 2D canvas. One geometry per kind and colour, shared by
// every group that looks the same.
import { BufferAttribute, BufferGeometry, DoubleSide, Group, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial } from "three";
import { rgba } from "../../../shared/three/surface.ts";
import { landmarkFaces, surfaceColors, type Polygon } from "./landmark-model.ts";

// The model's faces have no consistent winding, so both sides draw and the depth buffer decides.
// Faces sit a little behind their windows and outlines, so coplanar marks never flicker.
const faceMaterial = (): MeshBasicMaterial =>
  new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });

export class LandmarkMeshes {
  private readonly geometries = new Map<string, { faces: BufferGeometry; edges: BufferGeometry }>();
  private readonly materials = {
    face: faceMaterial(),
    mark: new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }),
    edge: new LineBasicMaterial({ color: 0x182328, transparent: true, opacity: 0x96 / 255 }),
  };

  // A new object for one group: position it at the group's floor point and scale it by its size.
  create(kind: string, color: unknown): Group {
    const key = kind + "/" + String(color);
    let shared = this.geometries.get(key);
    if (!shared) this.geometries.set(key, (shared = build(kind, color)));
    const group = new Group();
    group.add(new Mesh(shared.faces, [this.materials.face, this.materials.mark]), new LineSegments(shared.edges, this.materials.edge));
    return group;
  }

  dispose(): void {
    for (const { faces, edges } of this.geometries.values()) {
      faces.dispose();
      edges.dispose();
    }
    this.geometries.clear();
    for (const material of Object.values(this.materials)) material.dispose();
  }
}

function build(kind: string, color: unknown): { faces: BufferGeometry; edges: BufferGeometry } {
  const colors = surfaceColors(color), faces = landmarkFaces(kind);
  const position: number[] = [], tint: number[] = [], edges: number[] = [];
  const fill = ({ vertices, material }: Polygon): void => {
    const [r, g, b] = rgba(colors[material]);
    // Every model face is convex, so a fan from its first corner covers it.
    for (let i = 1; i + 1 < vertices.length; i++)
      for (const v of [vertices[0]!, vertices[i]!, vertices[i + 1]!]) {
        position.push(...v);
        tint.push(r, g, b);
      }
  };
  for (const face of faces) {
    fill(face);
    face.vertices.forEach((v, i) => edges.push(...v, ...face.vertices[(i + 1) % face.vertices.length]!));
  }
  const solid = position.length / 3;
  for (const face of faces) face.marks.forEach(fill);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute("color", new BufferAttribute(new Float32Array(tint), 3));
  geometry.addGroup(0, solid, 0);
  geometry.addGroup(solid, position.length / 3 - solid, 1);
  const lines = new BufferGeometry();
  lines.setAttribute("position", new BufferAttribute(new Float32Array(edges), 3));
  return { faces: geometry, edges: lines };
}
