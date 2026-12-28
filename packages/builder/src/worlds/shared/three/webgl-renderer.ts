// The one place the app makes a WebGL renderer. Shaders here pass flat values, and WebGL reads those from a triangle's
// last corner. Metal and Direct3D read the first, so the browser writes new indices for every draw of every frame to
// turn the corners round: gigabytes of graphics memory in a large city that no page can count. All corners of our
// triangles carry the same flat values, so each context asks for the first corner. Without the extension nothing changes.
import { WebGLRenderer, type WebGLRendererParameters } from "three";

interface ProvokingVertex { readonly FIRST_VERTEX_CONVENTION_WEBGL: number; provokingVertexWEBGL(mode: number): void }

/** A three.js renderer whose flat values come from a triangle's first corner, also after a lost context is restored. */
export function webglRenderer(parameters: WebGLRendererParameters): WebGLRenderer {
  const renderer = new WebGLRenderer(parameters);
  const firstCorner = (): void => {
    const flat = renderer.getContext().getExtension("WEBGL_provoking_vertex") as ProvokingVertex | null;
    flat?.provokingVertexWEBGL(flat.FIRST_VERTEX_CONVENTION_WEBGL);
  };
  firstCorner();
  renderer.domElement.addEventListener("webglcontextrestored", firstCorner);
  return renderer;
}
