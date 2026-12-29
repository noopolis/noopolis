import { Camera, FramebufferTexture, GLSL3, Mesh, PlaneGeometry, RawShaderMaterial, Vector2, type WebGLRenderer } from "three";

// Save only the last frame of the outgoing room. Reveal the new image in a
// stable order, limiting each step even when the next frame arrives late.
export class RoomFade {
  private shown: boolean;
  private wanted: boolean;
  private painted = false;
  private overlay?: Mesh<PlaneGeometry, RawShaderMaterial>;
  private image?: FramebufferTexture;
  private readonly camera = new Camera();
  private previous = 0;
  private amount = 0;
  constructor(near: boolean) { this.shown = this.wanted = near; }

  get active(): boolean { return this.shown !== this.wanted || !!this.image; }

  request(near: boolean): boolean {
    this.wanted = near;
    if (!this.painted && this.shown && !near) this.shown = false;
    return this.shown;
  }

  paint(renderer: WebGLRenderer): void {
    this.painted = true;
    if (!this.active) return;
    const size = renderer.getDrawingBufferSize(new Vector2());
    const now = performance.now();
    if (this.wanted !== this.shown) {
      this.dispose();
      this.image = new FramebufferTexture(size.x, size.y);
      renderer.copyFramebufferToTexture(this.image);
      this.shown = this.wanted;
      this.previous = now;
      this.amount = 0;
      return;
    }
    const image = this.image!;
    this.amount += Math.min(.067, (now - this.previous) / 500);
    this.previous = now;
    if (this.amount >= 1 || image.image.width !== size.x || image.image.height !== size.y) {
      this.dispose();
      return;
    }
    const mesh = this.overlay ??= new Mesh(new PlaneGeometry(2, 2), new RawShaderMaterial({
      glslVersion: GLSL3, depthTest: false, depthWrite: false,
      uniforms: { oldFrame: { value: image }, reveal: { value: 0 } },
      vertexShader: `in vec3 position;
        void main(){ gl_Position=vec4(position.xy,0.,1.); }`,
      fragmentShader: `precision highp float;
        uniform sampler2D oldFrame;
        uniform float reveal;
        out vec4 fragColor;
        void main(){
          float rank=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
          if(rank<reveal) discard;
          fragColor=texelFetch(oldFrame,ivec2(gl_FragCoord.xy),0);
        }`,
    }));
    mesh.frustumCulled = false;
    mesh.material.uniforms["reveal"]!.value = this.amount;
    const clear = renderer.autoClear;
    renderer.autoClear = false;
    try { renderer.render(mesh, this.camera); }
    finally { renderer.autoClear = clear; }
  }

  dispose(): void {
    this.image?.dispose(); delete this.image;
    this.overlay?.geometry.dispose(); this.overlay?.material.dispose(); delete this.overlay;
  }
}
