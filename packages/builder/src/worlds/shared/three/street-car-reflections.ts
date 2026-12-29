// A local reflection probe in world space. Keep the nearest facade segments already captured for visibility.
// A ray from the actual paint or pane then sees the right house, even as the car moves along the kerb.
import { Vector3, Vector4 } from "three";
import type { SceneLighting, TileDraw } from "./scene-frame.ts";
import type { TileOcclusion } from "./tile-occlusion.ts";
import { sunFragmentChunk, sunVertexChunk } from "./sun-chunks.ts";

const WALLS = 12;

export class CarStreet {
  readonly uniforms = {
    carWalls: { value: new Float32Array(WALLS * 4) },
    carEaves: { value: new Float32Array(WALLS) },
    carCount: { value: 0 },
    carSky: { value: new Vector4() },
    carHorizon: { value: new Vector3() },
  };
  private readonly distances = new Float32Array(WALLS);
  private readonly last = new Vector3(Infinity, Infinity, Infinity);
  private readonly sources = new Set<Float32Array>();

  update(eye: Vector3, light: SceneLighting, tiles: readonly TileDraw[], visibility?: TileOcclusion): void {
    const { carSky, carHorizon, carWalls, carEaves, carCount } = this.uniforms;
    const sky = light.sky;
    if (sky) {
      carSky.value.set(...sky.tones.zenith, Math.min(1, sky.setup.air.water * 1100));
      carHorizon.value.fromArray(sky.tones.mirror);
    } else {
      carSky.value.set(.31, .49, .78, 0).multiplyScalar(1 - light.glow * .96);
      carHorizon.value.set(.66, .72, .79).multiplyScalar(1 - light.glow * .94);
    }
    if (!visibility) return;
    let count = 0, changed = false;
    for (const { tile } of tiles) {
      const wall = visibility.walls(tile);
      if (wall?.length) { count++; if (!this.sources.has(wall)) changed = true; }
    }
    if (!changed && count === this.sources.size && this.last.distanceToSquared(eye) < .16) return;
    this.last.copy(eye);
    this.sources.clear();
    carCount.value = 0;
    const edges = carWalls.value, roofs = carEaves.value;
    for (const { tile } of tiles) {
      const walls = visibility.walls(tile);
      if (!walls?.length) continue;
      this.sources.add(walls);
      for (let i = 0; i < walls.length; i += 8) {
        const x = walls[i]!, z = walls[i + 1]!, dx = walls[i + 4]! - x, dz = walls[i + 5]! - z;
        const t = Math.max(0, Math.min(1, ((eye.x - x) * dx + (eye.z - z) * dz) / (dx * dx + dz * dz)));
        const distance = (x + t * dx - eye.x) ** 2 + (z + t * dz - eye.z) ** 2;
        if (distance > 22 ** 2 || carCount.value === WALLS && distance >= this.distances[WALLS - 1]!) continue;
        let j = Math.min(carCount.value, WALLS - 1);
        while (j > 0 && distance < this.distances[j - 1]!) {
          this.distances[j] = this.distances[j - 1]!;
          edges.copyWithin(j * 4, j * 4 - 4, j * 4);
          roofs[j] = roofs[j - 1]!;
          j--;
        }
        this.distances[j] = distance;
        edges[j * 4] = x; edges[j * 4 + 1] = z; edges[j * 4 + 2] = dx; edges[j * 4 + 3] = dz;
        roofs[j] = (walls[i + 3]! + walls[i + 7]!) / 2;
        carCount.value = Math.min(WALLS, carCount.value + 1);
      }
    }
  }
}

const reflection = `
uniform highp vec4 carWalls[${WALLS}];
uniform highp float carEaves[${WALLS}];
uniform int carCount;
uniform vec4 carSky;
uniform vec3 carHorizon;
float crossRoad(vec2 a,vec2 b){return a.x*b.y-a.y*b.x;}
vec3 carMirror(vec3 p, vec3 ray, float day){
  float range=22., bay=0., level=0., edge=0.;
  for(int i=0;i<${WALLS};++i){
    if(i>=carCount) break;
    vec4 wall=carWalls[i]; vec2 q=wall.xy-p.xz;
    float den=crossRoad(ray.xz,wall.zw);
    if(abs(den)<.0001) continue;
    float t=crossRoad(q,wall.zw)/den, u=crossRoad(q,ray.xz)/den;
    if(t<.05 || t>=range || u<0. || u>1.) continue;
    float y=p.y+t*ray.y;
    if(y>carEaves[i] || y<lightFloor) continue;
    range=t; level=(carEaves[i]-y)*.78; bay=u*length(wall.zw)*.84;
    edge=smoothstep(0.,.04,min(u,1.-u))*smoothstep(0.,.08,level);
  }
  vec3 sky=mix(carHorizon,carSky.rgb,smoothstep(.03,.85,ray.y));
  vec3 road=mix(vec3(.008,.008,.01),vec3(.16,.15,.145),day);
  // A low dark skyline separates the bright sky from the road reflected below the waist.
  vec3 horizon=mix(vec3(.004,.006,.009),vec3(.028,.033,.036),day);
  vec3 result=mix(road,horizon,smoothstep(-.28,-.055,ray.y));
  result=mix(result,sky,smoothstep(.035,.11,ray.y));
  if(range<22.){
    vec2 gap=abs(fract(vec2(bay,level))-.5);
    float pane=(1.-smoothstep(.15,.26,gap.x))*(1.-smoothstep(.21,.32,gap.y));
    vec3 house=mix(vec3(.021,.022,.03),vec3(.16,.13,.115),day);
    float lit=step(.73,fract(sin(dot(floor(vec2(bay,level)),vec2(23.12,3.54)))*897.2));
    vec3 window=mix(vec3(.019,.024,.038)+lit*vec3(.68,.37,.11),sky*.08,day);
    result=mix(result,mix(house,window,pane),edge*(1.-smoothstep(16.,22.,range)));
  }
  if(lightOn>0. && day<.9 && ray.y>.04){
    float toLamp=(lightFloor+lightSources.x-p.y)/ray.y;
    if(toLamp>0. && toLamp<range) result+=LIGHT_LAMP*sourcesAt(p.xz+ray.xz*toLamp).x*(1.-day)*4.;
  }
  return result;
}`;

export function reflectStreet(shader: { vertexShader: string; fragmentShader: string }, shadow: boolean): void {
  if (shadow) shader.vertexShader = sunVertexChunk() + "\n" + shader.vertexShader.replace("vCarPaint = carPaint;", "vCarPaint = carPaint; sunVertex(mvPosition.xyz);");
  const shade = shadow ? "sunBiasScale=3.; sunShadowSoft=.22; float shade=1.-sunGrade.x*(1.-sunShadowAt(max(dot(normal,sunDir),0.)));" : "float shade=1.;";
  shader.fragmentShader = shader.fragmentShader.replace("void main() {", `${shadow ? "uniform vec3 daylightGain;\n" + sunFragmentChunk() : ""}
${reflection}
void main() {`)
    .replace("float roughnessFactor = carSurface.x;", "float roughnessFactor = carSurface.x * (1.-.32*carSky.w*carSurface.z);")
    .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
  ${shade}
  reflectedLight.directDiffuse*=shade; reflectedLight.directSpecular*=shade; clearcoatSpecularDirect*=shade;
  if(carSurface.z>.5 && gl_FrontFacing){
    float local=1.-smoothstep(16.,26.,length(vViewPosition));
    if(local>0.){
      vec3 v=normalize(vViewPosition), reflected=carMirror(uCarEye-vViewPosition,reflect(-v,normal),1.-uCarLight.w);
      carReflection=mix(carReflection,reflected,local);
      float rim=pow(1.-saturate(dot(normal,v)),4.);
      float coat=mix(.14,.20,carSky.w)+.48*rim;
      // This is the single probe shared by every car on the street. Sky and paving reflect
      // at the top surface of clear lacquer, independently of the pigment underneath.
      if(carTint.a>.5){
        float base=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
        coat*=1.15+.42*smoothstep(.03,.45,base);
        reflectedLight.indirectDiffuse*=mix(1.,.98,local);
      }
      reflectedLight.indirectSpecular*=1.-.50*local;
      clearcoatSpecularIndirect=mix(clearcoatSpecularIndirect,reflected*coat,local);
    }
  }`);
}
