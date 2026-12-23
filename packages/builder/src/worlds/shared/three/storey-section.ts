import { DoubleSide, GLSL3, RawShaderMaterial } from "three";
import { eyeDepth, eyeDepthUniform } from "./eye-depth.ts";

// Project the original roof onto the slicing plane. Its triangles preserve roof slopes and courtyard holes.
const capVertex = `precision highp float;
in vec3 position;
uniform mat4 projectionMatrix;
${eyeDepthUniform}
uniform float cutHeight;
out vec3 source;
void main(){
  source = position;
  gl_Position = projectionMatrix * vec4(position.x, cutHeight, position.z, 1.);
  ${eyeDepth}
}`;
const capFragment = `precision highp float;
in vec3 source;
uniform float cutHeight;
uniform vec3 daylightGain;
out vec4 fragColor;
void main(){
  if (source.y <= cutHeight) discard;
  vec2 plank = source.xz * vec2(.8, 3.);
  plank.x += .5 * mod(floor(plank.y), 2.);
  vec2 edge = abs(fract(plank + .5) - .5) / max(fwidth(plank), vec2(.001));
  float joint = smoothstep(.0, 1., min(edge.x, edge.y));
  vec3 oak = mix(vec3(.48,.43,.36), vec3(.70,.64,.54), joint);
  float ambient = clamp(dot(daylightGain, vec3(.21,.72,.07)), .76, 1.);
  fragColor = vec4(oak * ambient, 1.);
}`;

// A uniform belongs to one height for the entire draw list. Reuse those slots on the next frame.
export class StoreySections {
  private pools = new Map<RawShaderMaterial, { count: number; slots: RawShaderMaterial[][] }>();
  begin(): void { for (const pool of this.pools.values()) pool.count = 0; }
  materials(source: RawShaderMaterial, height: number): RawShaderMaterial[] {
    let pool = this.pools.get(source);
    if (!pool) {
      const made: { count: number; slots: RawShaderMaterial[][] } = pool = { count: 0, slots: [] };
      this.pools.set(source, made);
      // A pooled fade clone goes when its tile stops fading; its cutaways go with it.
      const release = (): void => {
        source.removeEventListener("dispose", release);
        this.pools.delete(source);
        for (const pair of made.slots) for (const material of pair) material.dispose();
      };
      source.addEventListener("dispose", release);
    }
    const index = pool.count++;
    let pair = pool.slots[index];
    if (!pair) {
      const cutHeight = { value: height };
      const uniforms = { ...source.uniforms, cutHeight };
      const wall = new RawShaderMaterial({ vertexShader: source.vertexShader, fragmentShader: source.fragmentShader,
        ...(source.defines ? { defines: { ...source.defines } } : {}), uniforms, side: DoubleSide, glslVersion: GLSL3 });
      wall.defaultAttributeValues = source.defaultAttributeValues;
      const cap = new RawShaderMaterial({ vertexShader: capVertex, fragmentShader: capFragment,
        uniforms, side: DoubleSide, glslVersion: GLSL3 });
      pool.slots[index] = pair = [wall, cap];
    }
    pair[0]!.uniforms.cutHeight!.value = height;
    return pair;
  }
  dispose(): void { for (const pool of this.pools.values()) for (const pair of pool.slots) for (const m of pair) m.dispose(); }
}
