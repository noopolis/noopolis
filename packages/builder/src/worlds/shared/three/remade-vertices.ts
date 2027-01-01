// Vertices that the page holds only until the graphics card has them: whoever made them can make the same again, which
// is needed after a graphics reset. The same object means the same model on the card, as it does for a plain array.

/** What a model is made from; a city mesh fits. */
interface Faces { readonly vertices: ArrayLike<number>; takeVertices?(): Float32Array }

export class RemadeVertices {
  readonly length: number;
  private held: Float32Array | undefined;
  private readonly make: () => Float32Array;

  constructor(first: Float32Array, make: () => Float32Array) {
    this.length = first.length;
    this.held = first;
    this.make = make;
  }

  read(): Float32Array { return this.held ?? this.make(); }
  drop(): void { this.held = undefined; }
}

const models = new WeakMap<Faces, RemadeVertices>();

/** The vertices of a scene's own model, millions of numbers in a city. The page keeps its faces, which make them again. */
export function meshVertices(mesh: Faces): RemadeVertices {
  let model = models.get(mesh);
  if (!model) {
    const make = (): Float32Array => mesh.takeVertices?.() ?? new Float32Array(mesh.vertices), first = make(), { length } = first;
    // Faces are only ever appended: what was drawn stays the front part of a mesh that has grown since.
    models.set(mesh, model = new RemadeVertices(first, () => make().subarray(0, length)));
  }
  return model;
}
