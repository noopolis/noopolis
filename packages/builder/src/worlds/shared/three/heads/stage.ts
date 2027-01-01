// Draws a head into a picture of its own with four samples a dot, so that single hairs stay soft, and lays that picture
// into the room at its real depth: a hand, a cup or a door in front of it stays in front.
import {
  BufferAttribute, BufferGeometry, Color, CustomBlending, DepthTexture, GLSL3, LessEqualDepth, Matrix4, Mesh, NearestFilter, OneFactor, OneMinusSrcAlphaFactor,
  RawShaderMaterial, RGBAFormat, UnsignedByteType, UnsignedShortType, Vector2, Vector3, Vector4, WebGLRenderTarget, ZeroFactor, type Camera, type WebGLRenderer,
} from "three";
import type { Head } from "./head.ts";

const vertex = `in vec3 position; uniform vec4 box;
void main(){ gl_Position=vec4(mix(box.xy,box.zw,position.xy),0.,1.); }`;
// The same order of dots as the dissolve of the room (flat-fade.ts). Library people write 2 for the last pass (library/shader.ts).
const fragment = `precision highp float;
uniform sampler2D picture; uniform highp sampler2D depths; uniform vec4 frame; uniform vec2 shown; uniform vec2 span; uniform float middle; out vec4 fragColor;
void main(){
  float rank=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  if(rank<shown.x || rank>=shown.y) discard;
  ivec2 at=ivec2((gl_FragCoord.xy-frame.xy)*frame.zw);
  vec4 c=texelFetch(picture,at,0); float cover=1.-c.a;
#ifdef EDGE
  if(cover<.004 || cover>=.985) discard;
#else
  if(cover<.985) discard;
#endif
  float z=texelFetch(depths,at,0).x;
  if(z>=1.) for(int i=0;i<4;i++) z=min(z,texelFetch(depths,max(at+ivec2[4](ivec2(1,0),ivec2(-1,0),ivec2(0,1),ivec2(0,-1))[i],ivec2(0)),0).x);
  gl_FragDepth=z>=1. ? middle : mix(span.x,span.y,z);
#ifdef EDGE
  fragColor=vec4(c.rgb,cover);
#else
  fragColor=vec4(c.rgb/cover,2.);
#endif
}`;
/** The largest side of a head's picture in dots, the steps it grows in, and how long it stays while the head is out of view, ms. */
const MOST = 1024, STEP = 128, UNSEEN = 2000;
const nothing = new Color(0, 0, 0);

export class Stage {
  readonly meshes: readonly [Mesh, Mesh];
  /** Which share of the dots is drawn: from, to. */
  readonly shown = new Vector2(0, 1);
  private target?: WebGLRenderTarget; private seen = 0;
  private readonly uniforms = { picture: { value: null as unknown }, depths: { value: null as unknown }, box: { value: new Vector4() }, frame: { value: new Vector4() }, shown: { value: this.shown }, span: { value: new Vector2(0, 1) }, middle: { value: 1 } };

  constructor() {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 1, 0]), 3));
    const mesh = (edge: boolean): Mesh => {
      const m = new Mesh(g, new RawShaderMaterial({ glslVersion: GLSL3, vertexShader: vertex, fragmentShader: fragment, uniforms: this.uniforms, defines: edge ? { EDGE: "" } : {}, depthFunc: LessEqualDepth,
        transparent: true, depthWrite: !edge, blending: CustomBlending, blendSrc: OneFactor, blendDst: edge ? OneMinusSrcAlphaFactor : ZeroFactor, blendSrcAlpha: OneFactor, blendDstAlpha: edge ? OneMinusSrcAlphaFactor : ZeroFactor }));
      m.frustumCulled = false; m.matrixAutoUpdate = false;
      return m;
    };
    this.meshes = [mesh(false), mesh(true)];
  }

  /** `place`: from the head's frame to the world. Draws the picture for this camera, or nothing when the head is out of view. */
  paint(renderer: WebGLRenderer, camera: Camera, head: Head, place: Matrix4, eye: Vector3, width: number, height: number): void {
    const all = new Matrix4().multiplyMatrices(camera.projectionMatrix, place), [lo, hi] = head.model.list.box, p = new Vector4();
    let x0 = 1, y0 = 1, x1 = -1, y1 = -1, z0 = 1, z1 = -1, open = false;
    for (const turned of [new Matrix4(), head.rigid]) for (let i = 0; i < 8; i++) {
      p.set(i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2], 1).applyMatrix4(turned).applyMatrix4(all);
      if (p.w <= .01) { x0 = y0 = -1; x1 = y1 = 1; open = true; continue; }
      x0 = Math.min(x0, p.x / p.w); x1 = Math.max(x1, p.x / p.w); y0 = Math.min(y0, p.y / p.w); y1 = Math.max(y1, p.y / p.w);
      z0 = Math.min(z0, p.z / p.w); z1 = Math.max(z1, p.z / p.w);
    }
    // The depth of the picture holds only the room the head takes: sixteen bits are finer there than the whole room's depth.
    const spare = (z1 - z0) * .1;
    [z0, z1] = open ? [-1, 1] : [Math.max(-1, z0 - spare), Math.min(1, z1 + spare)];
    // Whole dots of the room's picture, so nothing is drawn soft that was sharp.
    const left = Math.max(0, Math.floor((x0 * .5 + .5) * width)), right = Math.min(width, Math.ceil((x1 * .5 + .5) * width));
    const low = Math.max(0, Math.floor((y0 * .5 + .5) * height)), top = Math.min(height, Math.ceil((y1 * .5 + .5) * height)), w = right - left, h = top - low;
    const now = performance.now();
    if (w < 2 || h < 2) { this.uniforms.box.value.set(2, 2, 2, 2); if (now - this.seen > UNSEEN) this.release(); return; }
    this.seen = now;
    const less = Math.min(1, MOST / Math.max(w, h)), tw = Math.ceil(w * less), th = Math.ceil(h * less), { target, clip } = { target: this.sized(tw, th), clip: new Matrix4() };
    x0 = left / width * 2 - 1; x1 = right / width * 2 - 1; y0 = low / height * 2 - 1; y1 = top / height * 2 - 1;
    clip.set(2 / (x1 - x0), 0, 0, -(x0 + x1) / (x1 - x0), 0, 2 / (y1 - y0), 0, -(y0 + y1) / (y1 - y0), 0, 0, 2 / (z1 - z0), -(z0 + z1) / (z1 - z0), 0, 0, 0, 1).multiply(all);
    const near = eye.clone().applyMatrix4(new Matrix4().copy(place).invert()), projection = camera.projectionMatrix.elements;
    // In a parallel projection the height of a pixel is independent of the distance to the eye.
    const scale = projection[15] === 1 ? Math.hypot(all.elements[1], all.elements[5], all.elements[9]) * near.length() : Math.abs(projection[5]);
    const dot = 2 / (scale * height * less);
    head.view(clip, near, dot);
    const U = this.uniforms, mid = p.set(0, 0, 0, 1).applyMatrix4(all);
    U.box.value.set(x0, y0, x1, y1); U.frame.value.set(left, low, tw / w, th / h); U.span.value.set(z0 * .5 + .5, z1 * .5 + .5); U.middle.value = mid.z / mid.w * .5 + .5; U.picture.value = target.texture; U.depths.value = target.depthTexture;
    const was = renderer.getClearColor(new Color()), alpha = renderer.getClearAlpha();
    target.viewport.set(0, 0, tw, th);
    renderer.setClearColor(nothing, 1); renderer.setRenderTarget(target); renderer.clear(true, true, false); renderer.setClearColor(was, alpha);
    renderer.render(head.scene, camera);
  }

  /** The colours are those of the screen already, so eight bits hold them. */
  private sized(w: number, h: number): WebGLRenderTarget {
    const up = (n: number): number => Math.ceil(n / STEP) * STEP, W = up(w), H = up(h), t = this.target;
    if (t && t.width >= w && t.height >= h && t.width <= W + STEP && t.height <= H + STEP) return t;
    t?.dispose(); t?.depthTexture?.dispose();
    const made = this.target = new WebGLRenderTarget(W, H, { samples: 4, type: UnsignedByteType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter, generateMipmaps: false });
    made.depthTexture = new DepthTexture(W, H, UnsignedShortType);
    made.depthTexture.minFilter = made.depthTexture.magFilter = NearestFilter;
    return made;
  }

  /** Gives the picture back; the next `paint` makes a new one. */
  release(): void { this.target?.dispose(); this.target?.depthTexture?.dispose(); delete this.target; this.uniforms.picture.value = this.uniforms.depths.value = null; }
  dispose(): void { this.release(); this.meshes[0].geometry.dispose(); for (const m of this.meshes) (m.material as RawShaderMaterial).dispose(); }
}
