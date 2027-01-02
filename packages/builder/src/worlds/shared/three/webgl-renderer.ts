// The one place the app makes a WebGL renderer. Shaders here pass flat values, and WebGL reads those from a triangle's
// last corner. Metal and Direct3D read the first, so the browser writes new indices for every draw of every frame to
// turn the corners round: gigabytes of graphics memory in a large city that no page can count. Each context therefore
// asks for the first corner. The three corners of a triangle carry the same flat values; the one mesh where they do not
// is turned where it is made (city-backdrop-horizon.ts). Without the extension
// only those few triangles on a far shore change: they take the surface of another of their own corners.
// Each context also sends its draws in bounded groups (draw-groups.ts).
import { WebGLRenderer, type WebGLRendererParameters } from "three";
import { boundDrawGroups, groupsBounded } from "./draw-groups.ts";

interface ProvokingVertex { readonly FIRST_VERTEX_CONVENTION_WEBGL: number; provokingVertexWEBGL(mode: number): void }

/** A three.js renderer whose flat values come from a triangle's first corner, also after a lost context is restored. */
export function webglRenderer(parameters: WebGLRendererParameters): WebGLRenderer {
  const renderer = new WebGLRenderer(parameters);
  // The driver queries used for shader diagnostics can block the public build at first use.
  if (import.meta.env?.MODE === "production") renderer.debug.checkShaderErrors = false;
  if (groupsBounded()) boundDrawGroups(renderer.getContext() as WebGL2RenderingContext);
  const firstCorner = (): void => {
    const flat = renderer.getContext().getExtension("WEBGL_provoking_vertex") as ProvokingVertex | null;
    flat?.provokingVertexWEBGL(flat.FIRST_VERTEX_CONVENTION_WEBGL);
  };
  firstCorner();
  renderer.domElement.addEventListener("webglcontextrestored", firstCorner);
  return renderer;
}
