// A local reflection probe in world space. Keep the nearest facade segments already captured for visibility.
// A ray from the actual paint or pane then sees the right house, even as the car moves along the kerb.
import { Vector3, Vector4 } from "three";
import type { MapTile } from "./map-tile.ts";
import type { CarHolder, SceneLighting } from "./scene-frame.ts";
import type { TileOcclusion } from "./tile-occlusion.ts";
import { sunFragmentChunk, sunVertexChunk } from "./sun-chunks.ts";
import type { TreeFrame } from "./tree-field.ts";

const WALLS = 12, TREES = 6;
const isMapTile = (tile: CarHolder["tile"]): tile is MapTile => "flats" in tile;

export class CarStreet {
  readonly uniforms = {
    carTrees: { value: new Float32Array(TREES * 4) },
    carTreeCount: { value: 0 },
    carWalls: { value: new Float32Array(WALLS * 4) },
    carEaves: { value: new Float32Array(WALLS) },
    carCount: { value: 0 },
    carSky: { value: new Vector4() },
    carHorizon: { value: new Vector3() },
  };
  private readonly distances = new Float32Array(WALLS);
  private readonly last = new Vector3(Infinity, Infinity, Infinity);
  private readonly sources = new Set<Float32Array>();

  private instances: Float32Array | undefined;
  private readonly radii = new Float32Array(TREES);

  // The opposite pavement is usually behind the eye. Use the same positions and
  // heights as the tree cards, including the ones outside the camera frustum.
  private canopies(eye: Vector3, trees?: TreeFrame | null): void {
    const { carTrees: { value: crowns }, carTreeCount: count } = this.uniforms;
    count.value = 0;
    this.instances = trees?.instances;
    if (!trees) return;
    const { instances: data, source } = trees;
    for (const { box, trees: ids } of source.cells) {
      if (eye.x < box[0] - 16 || eye.x > box[1] + 16 || eye.z < box[2] - 16 || eye.z > box[3] + 16) continue;
      for (const id of ids) {
        const i = id * source.stride, x = data[i]!, z = data[i + 2]!, height = data[i + 3]!;
        const r = (x - eye.x) ** 2 + (z - eye.z) ** 2;
        if (height < .8 || r > 256 || count.value === TREES && r >= this.radii[TREES - 1]!) continue;
        let j = Math.min(count.value, TREES - 1);
        while (j > 0 && this.radii[j - 1]! > r) {
          this.radii[j] = this.radii[j - 1]!;
          crowns.copyWithin(j * 4, j * 4 - 4, j * 4);
          j--;
        }
        this.radii[j] = r;
        crowns.set([x, data[i + 1]! + height * .71, z, height * .29], j * 4);
        count.value = Math.min(TREES, count.value + 1);
      }
    }
  }

  update(eye: Vector3, light: SceneLighting, tiles: readonly CarHolder[], visibility?: TileOcclusion, trees?: TreeFrame | null): void {
    const { carSky, carHorizon, carWalls, carEaves, carCount } = this.uniforms;
    const sky = light.sky;
    if (sky) {
      carSky.value.set(...sky.tones.zenith, Math.min(1, sky.setup.air.water * 1100));
      carHorizon.value.fromArray(sky.tones.mirror);
    } else {
      carSky.value.set(.31, .49, .78, 0).multiplyScalar(1 - light.glow * .96);
      carHorizon.value.set(.66, .72, .79).multiplyScalar(1 - light.glow * .94);
    }
    if (this.instances !== trees?.instances || this.last.distanceToSquared(eye) >= .16) this.canopies(eye, trees);
    if (!visibility) return;
    let count = 0, changed = false;
    for (const { tile } of tiles) {
      const wall = isMapTile(tile) ? visibility.walls(tile) : undefined;
      if (wall?.length) { count++; if (!this.sources.has(wall)) changed = true; }
    }
    if (!changed && count === this.sources.size && this.last.distanceToSquared(eye) < .16) return;
    this.last.copy(eye);
    this.sources.clear();
    carCount.value = 0;
    const edges = carWalls.value, roofs = carEaves.value;
    for (const { tile } of tiles) {
      const walls = isMapTile(tile) ? visibility.walls(tile) : undefined;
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
uniform highp vec4 carTrees[${TREES}];
uniform int carTreeCount;
uniform highp vec4 carWalls[${WALLS}];
uniform highp float carEaves[${WALLS}];
uniform int carCount;
uniform vec4 carSky;
uniform vec3 carHorizon;
float crossRoad(vec2 a,vec2 b){return a.x*b.y-a.y*b.x;}
vec3 carMirror(vec3 p, vec3 ray, float day, float blur){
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
    // Spread a lacquer reflection over an angular cone. A facade farther
    // from the car covers a smaller part of the cone at its roof and corners.
    float spread=blur*t;
    edge=smoothstep(0.,.04+spread/length(wall.zw),min(u,1.-u))*smoothstep(0., .08 + blur * t, level);
    edge*=smoothstep(-.001,.001+spread,y-lightFloor);
  }
  vec3 sky=mix(carHorizon,carSky.rgb,smoothstep(.03,.85,ray.y));
  vec3 road=mix(vec3(.008,.008,.01),vec3(.16,.15,.145),day);
  float dark=1.-day;
  if(dark>0. && ray.y<-.02){
    // After dusk the paving shows its pools of lamplight in the doors and sills.
    vec2 foot=p.xz+ray.xz*min((p.y-lightFloor)/-ray.y,12.);
    road+=nightLamp*(.12+.5*groundLamp(foot))*dark;
  }
  // The sky shows through between the eaves. Its low, broad transition loses
  // definition near the sill, where dirt scatters the reflected light.
  vec3 horizon=mix(vec3(.004,.006,.009),vec3(.028,.033,.036),day);
  vec3 result=mix(road,horizon,smoothstep(-.28,-.055,ray.y));
  vec3 openSky=mix(vec3(dot(sky,vec3(.2126,.7152,.0722))),sky,.26);
  result=mix(result,openSky,smoothstep(-.045,.34,ray.y));
  if(range<22.){
    vec2 gap=abs(fract(vec2(bay,level))-.5);
    float pane=(1.-smoothstep(.15,.26,gap.x))*(1.-smoothstep(.21,.32,gap.y));
    float cornice=1.-smoothstep(.0,.09,abs(fract(level)-.1));
    vec3 house=mix(vec3(.13,.12,.11),vec3(.24,.21,.19)+.13*cornice,day);
    float lit=step(.73,fract(sin(dot(floor(vec2(bay,level)),vec2(23.12,3.54)))*897.2));
    vec3 window=mix(vec3(.019,.024,.038)+lit*vec3(1.05,.61,.25),openSky*.08,day);
    result=mix(result,mix(house,window,pane),edge*(1.-smoothstep(16.,22.,range)));
  }
  for(int i=0;i<${TREES};++i){
    if(i>=carTreeCount) break;
    vec4 tree=carTrees[i];
    vec3 centre=tree.xyz-p;
    float t=dot(centre,ray);
    if(t<=0. || t>range) continue;
    vec3 q=(centre-ray*t)/tree.w;
    // A broad lacquer lobe sees part of the crown, not a row of individual
    // leaves. Integrate its silhouette over the cone at the tree, as at a wall.
    float spread=min(1.,blur*t/tree.w);
    float detail=1.-smoothstep(.015,.13,spread);
    float leaves=sin(21.*q.x+12.*q.z)*sin(19.*q.y+4.*q.z)*detail;
    float crown=1.-smoothstep(.64-.60*spread,1.08+1.6*spread,dot(q,q)+.23*leaves);
    float cover=1.-smoothstep(range-.01-spread*tree.w,range,t);
    result=mix(result,vec3(.045,.065,.044)*(.18+.82*day),cover*crown*(.89+.10*leaves)/(1.+spread));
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
      vec3 v=normalize(vViewPosition), ray=reflect(-v,normal);
      float blur=carTint.a*mix(.17,.032,uCarLight.w);
      vec3 reflected=carMirror(uCarEye-vViewPosition,ray,1.-uCarLight.w,blur);
      carReflection=mix(carReflection,reflected,local);
      float rim=pow(1.-saturate(dot(normal,v)),4.);
      // Lacquer gives back a 25th of the light. Among the dark tones of the night the eye sees that as a fifth.
      float coat=mix(mix(.095,.135,carSky.w)+.36*rim,.22+.6*rim,uCarLight.w);
      // This is the single probe shared by every car on the street. Sky and paving reflect
      // at the top surface of clear lacquer, independently of the pigment underneath.
      if(carTint.a>.5){
        float base=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
        float clean=smoothstep(.16,.67,vCarPoint.y);
        float grey=dot(reflected,vec3(.2126,.7152,.0722));
        // The clear coat reflects light before the pigment colours the diffuse layer.
        reflected=mix(reflected,vec3(grey),.82*(1.-uCarLight.w));
        reflected=mix(vec3(.10-.09*uCarLight.w),reflected,.33+.67*clean)/max(carHue,vec3(.22));
        coat*=(1.03+.48*smoothstep(.03,.45,base))*(.6+.4*clean);
        reflectedLight.indirectDiffuse*=mix(1.,.98,local);
        float skySide=smoothstep(-.18,.54,ray.y);
        coat*=mix(.48,1.30,skySide)*(1.-uCarLight.w)+uCarLight.w;
        float roadBounce=(1.-uCarLight.w)*(1.-smoothstep(.10,.52,base));
        reflectedLight.indirectDiffuse+=sqrt(diffuseColor.rgb)*(.13*roadBounce*local);
      }
      reflectedLight.indirectSpecular*=1.-.59*local;
      clearcoatSpecularIndirect=mix(clearcoatSpecularIndirect,reflected*coat,local);
    }
  }`);
}
