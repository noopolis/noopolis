// The subset of the scene format used by the geometry and texture packers.
interface MeshoptExt {
  buffer: number; byteOffset?: number; byteLength: number; byteStride: number; count: number; mode: string; filter?: string;
}
interface View {
  buffer: number; byteOffset?: number; byteLength: number; byteStride?: number; target?: number;
  extensions?: { EXT_meshopt_compression?: MeshoptExt; [k: string]: unknown };
}
export interface Accessor {
  bufferView?: number; componentType: number; type: string; count: number;
  sparse?: { indices: { bufferView: number; componentType: number }; values: { bufferView: number } };
}
export interface GltfTexture { source?: number; sampler?: number; extensions?: Record<string, unknown> }
interface GltfMaterial {
  pbrMetallicRoughness?: { baseColorTexture?: { index: number }; metallicRoughnessTexture?: { index: number } };
  normalTexture?: { index: number }; occlusionTexture?: { index: number }; emissiveTexture?: { index: number };
}
export interface Doc {
  buffers: { uri?: string; byteLength: number; extensions?: Record<string, unknown> }[];
  bufferViews: View[];
  accessors: Accessor[];
  meshes?: { primitives: { attributes: Record<string, number>; indices?: number; targets?: Record<string, number>[] }[] }[];
  images?: { bufferView: number; mimeType: string; name?: string }[];
  textures?: GltfTexture[]; materials?: GltfMaterial[];
  extensionsUsed?: string[]; extensionsRequired?: string[];
}
