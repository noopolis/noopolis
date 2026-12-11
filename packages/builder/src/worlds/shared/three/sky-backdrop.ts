// The sky behind the city: one triangle over the whole canvas, drawn first, that looks every pixel's ray up in the
// sky's table (sky-radiance.ts through skyTable). A real eye's rays are its own; a parallel view's are those of an eye
// with a 50 degree field at its middle, so its top shows sky and the land past the map fades into the horizon's haze.
// Under a low deck the sky is the deck's base, over it the deck's top; inside fog it is the fog.
import { BufferAttribute, BufferGeometry, Camera, ClampToEdgeWrapping, DataTexture, GLSL3, LinearFilter, Mesh, RawShaderMaterial, RGBAFormat, Scene,
  UnsignedByteType, type IUniform, type WebGLRenderer } from "three";
import { SKY_COLS, SKY_ROWS, skyTable, type SkyLight } from "../layout/index.ts";
import type { AxisView } from "./axis-camera.ts";
import { skyDeckChunk, skyLookupChunk } from "./shader-chunks.ts";

// The focal length, in canvas heights, of the eye a parallel view borrows for its sky.
const PARALLEL_FOCAL = 1 / (2 * Math.tan(25 * Math.PI / 180));

const vertex = `precision highp float;
in vec3 position;
out vec2 screen;
void main(){
  screen=position.xy*.5+.5;
  gl_Position=vec4(position.xy,1.,1.);
}`;

const fragment = `precision highp float;
in vec2 screen;
out vec4 fragColor;
uniform vec3 skyRight;
uniform vec3 skyDown;
uniform vec3 skyFront;
uniform vec4 skyEye;
uniform vec3 skyScreen;
uniform vec4 skyAir;
${skyLookupChunk(true)}
${skyDeckChunk()}
void main(){
  vec2 px=vec2(screen.x*skyScreen.x,(1.-screen.y)*skyScreen.y);
  vec3 ray=normalize(-skyFront+(px.x-skyScreen.x*.5)/skyScreen.z*skyRight+(px.y-skyScreen.y*.5)/skyScreen.z*skyDown);
  // Under the horizon, past the map's edge: grey land seen through the haze, darker and duller the nearer it lies.
  vec3 c=skyLookup(ray);
  float land=1.-exp(min(ray.y,0.)*14.);
  c=mix(c,vec3(dot(c,vec3(.2126,.7152,.0722))),.5*land)*(1.-.3*land);
  if(skyDeck.z>0.){
    float y=skyEye.w>.5 ? skyEye.y : 1e5;
    if(y<skyDeck.x && ray.y>0.){
      // The deck's base overhead, hazed by the air under it toward the horizon.
      float run=(skyDeck.x-y)/ray.y;
      c=mix(skyDeckBelow.rgb,skyLookup(vec3(ray.x,0.,ray.z)),1.-exp(-skyAir.x*run));
    } else if(y>skyDeck.y) { if(ray.y<.02) c=skyDeckAbove.rgb; }
    else c=skyDeckBelow.rgb;
  }
  fragColor=vec4(c,1.);
}`;

export class SkyBackdrop {
  private readonly bytes = new Uint8Array(SKY_COLS * SKY_ROWS * 4);
  readonly table = new DataTexture(this.bytes, SKY_COLS, SKY_ROWS, RGBAFormat, UnsignedByteType);
  private readonly scene = new Scene();
  private readonly camera = new Camera();
  private readonly geometry = new BufferGeometry();
  private readonly material: RawShaderMaterial;
  private readonly view = { skyRight: { value: [1, 0, 0] }, skyDown: { value: [0, -1, 0] }, skyScreen: { value: [1, 1, 1] } };
  private key = "";

  constructor(shared: Record<string, IUniform>) {
    const t = this.table;
    t.magFilter = t.minFilter = LinearFilter;
    t.wrapS = t.wrapT = ClampToEdgeWrapping;
    t.generateMipmaps = false;
    this.geometry.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.material = new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader: vertex, fragmentShader: fragment, uniforms: { ...shared, ...this.view },
      depthTest: false, depthWrite: false,
    });
    const mesh = new Mesh(this.geometry, this.material);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  get materials(): RawShaderMaterial[] { return [this.material]; }

  // Writes the table again when the sky changed; true when there is a sky to draw.
  refresh(light: SkyLight | undefined): boolean {
    if (!light) return false;
    if (light.key !== this.key) {
      skyTable(light.setup, this.bytes);
      this.table.needsUpdate = true;
      this.key = light.key;
    }
    return true;
  }

  draw(renderer: WebGLRenderer, view: AxisView): void {
    const v = this.view;
    v.skyRight.value = [...view.right]; v.skyDown.value = [...view.down];
    v.skyScreen.value = [view.w, view.h, view.perspective ? view.perspective.focal : view.h * PARALLEL_FOCAL];
    renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.table.dispose();
    this.key = "";
  }
}
