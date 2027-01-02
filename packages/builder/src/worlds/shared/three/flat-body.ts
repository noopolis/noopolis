// The body of a resident as one sees it from arm's length: the clothes and hands of a library body with rounder shapes and
// pictures of their own, without a head. It wears a real head (heads/); without one the whole body of the library stands in.
import { BufferAttribute, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace, Texture } from "three";
import type { IUniform, RawShaderMaterial } from "three";
import { openPack, unzip } from "./library/pack.ts";
import { bodyContact } from "./flat-contact.ts";
import { handShapes } from "./flat-hand-shapes.ts";
import { armShader, seatStep } from "./flat-twist.ts";
import { loadHeadFile } from "#real-heads";
import type { NearResident } from "./library/index.ts";

/** Swaps one part of a shader and complains when it is not there: a silent miss would draw the wrong clothes. */
export function swapped(shader: string, part: string, by: string): string {
  if (!shader.includes(part)) throw new Error("resident shader: no " + part.slice(0, 40));
  return shader.replace(part, () => by);
}

/** The picture is already linear, the three zones (skin, upper, lower) are one map, and folds lie on a square. `cavity`: how open a place is. */
export function tailored(material: Pick<RawShaderMaterial, "vertexShader" | "fragmentShader">): void {
  material.vertexShader = swapped(swapped(material.vertexShader, "void main(){", bodyContact + "uniform sampler2D picture; out float cavity; in vec3 seatOffset; uniform float seated;\nvoid main(){"), "nearBody(p,j,P,N);", "nearBody(p,j,P,N); cavity=normal.w; if(normal.z<-.9) vPaint=vec4(textureLod(picture,uv,0.).rgb,1.);");
  // A signed 0.85 mm offset at each corner runs before skinning. The arms and hands have zero offset.
  material.vertexShader = swapped(material.vertexShader, "atRest(p,n);", `atRest(p,n); hem.x=p.y; p+=seatOffset*(seated*${seatStep});`);
  const posed = "void posed(int j,vec3 p,vec3 n,out vec3 P,out vec3 N){";
  material.vertexShader = swapped(material.vertexShader, posed, `${armShader}\n${posed} unwind(j,p,n);`);
  material.vertexShader = swapped(material.vertexShader, "vNormal=N;", "vNormal=N; visibility=contactAt(P,N,j.x); hem.y=waist(P);");
  let own = swapped(material.fragmentShader, "void main(){", "in vec2 hem; in float visibility; in float cavity;\nvoid main(){");
  own = swapped(own, "c=toLinear(clothColour(s.rgb,max(w.y,w.z)*(1.-skin)));", "c=s.rgb*mix(vec3(.26,.22,.2),vec3(1.),cavity*cavity);");
  own = swapped(own, "skin=clamp(s.a*2.-1.,0.,1.); w=texture(zones,vUv).rgb;", "vec3 z=texture(zones,vUv).rgb; skin=z.r; w=vec3(0.,z.gb);");
  own = swapped(own, "if(vKind==0){", "if(vPaint.a>.5){skin=1.; w=vec3(1.,0.,0.);c=vPaint.rgb*mix(vec3(.26,.22,.2),vec3(1.),cavity*cavity);}else if(vKind==0){");
  own = swapped(own, "  fragColor=vec4(cityLight", `  float seamShade=.23*w.z*hem.y*(1.-smoothstep(.004,.023,abs(hem.x-.91)));
  float lightAtCloth=min(visibility,1.-seamShade);
  c*=lightAtCloth*lightAtCloth;
  fragColor=vec4(cityLight`);
  material.fragmentShader = own.replaceAll("vec2(1856.,1024.)", "vec2(1.)");
}

async function open(bytes: Uint8Array, colour: boolean): Promise<Texture> {
  const bitmap = await createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "image/webp" }), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  const texture = new Texture(bitmap);
  texture.flipY = false; texture.generateMipmaps = true; texture.minFilter = LinearMipmapLinearFilter; texture.magFilter = LinearFilter;
  if (colour) texture.colorSpace = SRGBColorSpace;
  texture.onUpdate = () => { bitmap.close(); texture.onUpdate = null; };
  texture.needsUpdate = true;
  return texture;
}

/** The own body of a resident, or undefined where the page has none. */
export async function residentClothes(file: string, uniforms: Record<string, IUniform>, phone: boolean, read = loadHeadFile): Promise<NearResident | undefined> {
  const [bytes, { nearResident, readNear }] = await Promise.all([read(file + (phone ? "-home-small" : "-home")), import("./library/near.ts")]);
  if (!bytes) return;
  const data = await readNear(bytes), body = nearResident(data, uniforms, { open: (part) => open(part, part === data.picture), dispose() {} });
  const { part } = openPack(bytes);
  const seat = new Int8Array(await unzip(part("seated")));
  const geometry = body.rows.mesh.geometry;
  if (seat.length !== geometry.getAttribute("position").count * 3) throw new Error("Invalid seated garment shape");
  geometry.setAttribute("seatOffset", new BufferAttribute(seat, 3));
  for (const material of body.rows.mesh.material as RawShaderMaterial[]) tailored(material);
  await handShapes(body, bytes, file === "jumper-beige", uniforms.viewEye);
  return body;
}

export { armTwist } from "./flat-twist.ts";
export { updateHands } from "./flat-hand-shapes.ts";
