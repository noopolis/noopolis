import { Camera, FramebufferTexture, GLSL3, Mesh, PlaneGeometry, RawShaderMaterial, Vector2, type WebGLRenderer } from "three";

// The simulation may be paused at the crossing. Keep the two room images
// just for the dissolve and advance it without stepping the household clock.
export class RoomFade {
  private shown: boolean;
  private wanted: boolean;
  private painted = false;
  private overlay?: Mesh<PlaneGeometry, RawShaderMaterial>;
  private outgoing?: FramebufferTexture;
  private incoming?: FramebufferTexture;
  private readonly camera = new Camera();
  private previous = 0;
  private amount = 0;
  private animation?: number;
  constructor(near: boolean) { this.shown = this.wanted = near; }

  get active(): boolean { return this.shown !== this.wanted || !!this.outgoing; }
  get needsFrame(): boolean { return this.active && !this.incoming; }

  request(near: boolean): boolean {
    this.wanted = near;
    if (!this.painted && this.shown && !near) this.shown = false;
    return this.shown;
  }

  paint(renderer: WebGLRenderer): void {
    this.painted = true;
    if (!this.active) return;
    const size = renderer.getDrawingBufferSize(new Vector2());
    if (this.wanted !== this.shown) {
      this.dispose();
      this.outgoing = new FramebufferTexture(size.x, size.y);
      renderer.copyFramebufferToTexture(this.outgoing);
      this.shown = this.wanted;
      this.amount = 0;
      return;
    }
    const image = this.outgoing!;
    if (image.image.width !== size.x || image.image.height !== size.y) {
      this.dispose();
      return;
    }
    if (!this.incoming) {
      this.previous = performance.now();
      // Each pixel must change only once. A repaint during the dissolve
      // would otherwise replace every pixel that has already appeared.
      this.incoming = new FramebufferTexture(size.x, size.y);
      renderer.copyFramebufferToTexture(this.incoming);
    }
    this.draw(renderer);
  }

  private draw(renderer: WebGLRenderer): void {
    const now = performance.now();
    this.amount = Math.min(1, this.amount + Math.min(.067, (now - this.previous) / 500));
    this.previous = now;
    const mesh = this.overlay ??= new Mesh(new PlaneGeometry(2, 2), new RawShaderMaterial({
      glslVersion: GLSL3, depthTest: false, depthWrite: false,
      uniforms: { oldFrame: { value: this.outgoing }, newFrame: { value: this.incoming }, reveal: { value: 0 } },
      vertexShader: `in vec3 position;
        void main(){ gl_Position=vec4(position.xy,0.,1.); }`,
      fragmentShader: `precision highp float;
        uniform sampler2D oldFrame, newFrame;
        uniform float reveal;
        out vec4 fragColor;
        void main(){
          float rank=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
          ivec2 pixel=ivec2(gl_FragCoord.xy);
          fragColor=rank<reveal ? texelFetch(newFrame,pixel,0) : texelFetch(oldFrame,pixel,0);
        }`,
    }));
    mesh.frustumCulled = false;
    mesh.material.uniforms["reveal"]!.value = this.amount;
    const clear = renderer.autoClear;
    renderer.autoClear = false;
    try { renderer.render(mesh, this.camera); }
    finally { renderer.autoClear = clear; }
    if (this.amount === 1) this.dispose();
    else if (this.animation === undefined) this.animation = requestAnimationFrame(() => {
      delete this.animation;
      this.draw(renderer);
    });
  }

  dispose(): void {
    if (this.animation !== undefined) cancelAnimationFrame(this.animation);
    delete this.animation;
    this.outgoing?.dispose(); delete this.outgoing;
    this.incoming?.dispose(); delete this.incoming;
    this.overlay?.geometry.dispose(); this.overlay?.material.dispose(); delete this.overlay;
  }
}
