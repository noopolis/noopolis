// A repeat of the wrought iron, four inscriptions or reliefs and the face of a fountain spout.
// Each grey level is a height. The stone shader lights the cuts and the rolled edges in the street.
import { CanvasTexture, type RawShaderMaterial, type Texture } from "three";
import { porticoAtlas } from "./landmark-portico.ts";
import { phoneTier } from "./quality.ts";

type Pen = CanvasRenderingContext2D;

function stroke(p: Pen, d: string, w: number, colour: string, inside?: string) {
  const shape = new Path2D(d);
  p.strokeStyle = colour;
  p.lineWidth = w;
  if (inside) { p.fillStyle = inside; p.fill(shape); }
  p.stroke(shape);
}

function oval(p: Pen, x: number, y: number, a: number, b: number, shade: string, turn = 0) {
  p.beginPath();
  p.ellipse(x, y, a, b, turn, 0, Math.PI * 2);
  p.fillStyle = shade;
  p.fill();
}

function repeat(p: Pen, n: number, draw: () => void) {
  p.save();
  for (let i = 0; i < n; i++) {
    draw();
    p.rotate(Math.PI * 2 / n);
  }
  p.restore();
}

function flower(p: Pen, x: number, y: number, r: number) {
  p.save();
  p.translate(x, y);
  p.scale(r, r);
  repeat(p, 7, () => {
    stroke(p, "M0 0 Q-6 -4 -3 -9 Q0 -13 3 -9 Q6 -4 0 0", 1.5, "#555", "#aaa");
    oval(p, 0, -6, .9, 3.5, "#eee");
  });
  oval(p, 0, 0, 4, 4, "#555");
  oval(p, 0, 0, 3, 3, "#eee");
  p.restore();
}

function iron(p: Pen) {
  p.save();
  p.translate(384, 326);
  const bar = (path: string, w = 12) => {
    stroke(p, path, w, "#777");
    stroke(p, path, w * .46, "#ddd");
  };
  p.beginPath();
  p.arc(0, 0, 203, 0, 2 * Math.PI);
  p.lineWidth = 12;
  p.strokeStyle = "#aaa";
  p.stroke();
  repeat(p, 4, () => {
    bar("M-128 -128 Q0 -59 128 -128");
    bar("M0 0 C23 -116 93 -112 96 -63 C98 -26 45 -33 57 -62 Q66 -75 75 -61", 9);
    bar("M0 0 C-23 -116 -93 -112 -96 -63 C-98 -26 -45 -33 -57 -62 Q-66 -75 -75 -61", 9);
    bar("M0 0 Q-19 -95 0 -178 Q19 -95 0 0");
    flower(p, 0, -175, 2.45);
    flower(p, -124, -124, 2.15);
  });
  flower(p, 0, 0, 3.75);
  for (const sign of [-1, 1]) {
    p.save();
    p.scale(sign, 1);
    bar("M375 207 C335 95 433 -23 289 -89 C198 -130 189 -26 239 -23 C276 -19 273 -64 247 -51", 17);
    bar("M381 -322 C259 -298 255 -196 333 -180 C368 -171 378 -232 343 -224 Q322 -216 338 -203", 10);
    bar("M384 -315 C321 -317 396 -120 158 -132 C104 -134 108 -210 154 -190 Q180 -171 149 -166", 11);
    bar("M380 178 C339 210 267 198 263 134 C258 74 316 64 329 101 C340 136 291 140 300 113", 15);
    bar("M16 238 C110 158 171 266 245 163 C303 80 192 113 214 162 Q231 184 238 153", 10);
    bar("M2 -270 C25 -184 108 -182 102 -258 Q93 -298 62 -286 Q47 -270 71 -262", 9);
    bar("M2 -238 C104 -331 230 -225 255 -276 Q276 -314 227 -311", 8);
    for (let i = 0; i < 13; i++) {
      p.save();
      p.translate(20 + i * 27, -202);
      stroke(p, "M-3 -18 Q9 0 -6 15", 6, "#bbb");
      p.restore();
    }
    for (const [x, y, angle] of [[325, 182, -1.05], [375, -9, .52], [303, -92, -.85],
      [172, -127, 1], [116, 218, 1.25], [250, 150, -1.5], [202, -261, .38]] as const) {
      p.save();
      p.translate(x, y);
      p.rotate(angle);
      bar("M0 4 Q10 -33 0 -75", 6);
      for (let i = 0; i < 4; i++) {
        const d = i % 2 ? -1 : 1;
        oval(p, d * 14 + 4, -11 - i * 15, 11, 26, "#999", d * .75);
        oval(p, d * 12 + 4, -10 - i * 15, 3, 21, "#ddd", d * .75);
      }
      p.restore();
    }
    for (const [x, y, r] of [[347, 176, 2.7], [380, -43, 3.8], [357, -242, 2.4],
      [176, -125, 1.8], [41, 207, 2.5], [186, 128, 2.2]] as const) flower(p, x, y, r);
    p.restore();
  }
  p.restore();
}

function lion(p: Pen) {
  p.save();
  p.translate(896, 128);
  oval(p, 0, 0, 125, 125, "#888");
  oval(p, 0, 0, 116, 116, "#555");
  repeat(p, 24, () => {
    stroke(p, "M-9 -44 Q-25 -78 4 -105 Q-3 -80 14 -68 L9 -44Z", 3, "#555", "#aaa");
    stroke(p, "M-6 -49 Q-14 -73 1 -92", 4, "#eee");
  });
  oval(p, 0, -4, 67, 83, "#bcbcbc");
  for (const sign of [-1, 1]) {
    p.save();
    p.scale(sign, 1);
    oval(p, 57, -52, 18, 27, "#777", .6);
    oval(p, 56, -51, 15, 18, "#444", .6);
    stroke(p, "M16 -10 Q29 -31 50 -29 Q33 -6 20 -5 Z", 4, "#444", "#555");
    oval(p, 29, -17, 7, 6, "#ddd");
    stroke(p, "M4 -18 Q24 -48 49 -36 M49 -7 Q55 14 29 38", 10, "#eee");
    stroke(p, "M12 -15 Q19 2 19 13", 6, "#777");
    oval(p, 20, 32, 24, 21, "#eee");
    oval(p, 29, 34, 3, 3, "#888");
    oval(p, 20, 40, 3, 3, "#888");
    p.restore();
  }
  stroke(p, "M-21 12 Q0 5 21 12 L7 25 H-7 Z", 3, "#444", "#777");
  stroke(p, "M-30 52 Q0 41 30 52 Q0 72 -30 52", 4, "#666", "#333");
  p.restore();
}

// The lateral scenes show the dedication and the ascent. Each figure is cut at a different depth.
function scene(p: Pen, ascent: boolean) {
  const cut = (d: string) => stroke(p, d, 4, "#777", "#aaa");
  for (const [x, y, s, tilt] of (ascent
    ? [[79, 51, .84, .26], [167, 73, .67, .1], [263, 35, 1, -.34], [344, 36, .86, -.24], [430, 35, .9, .03]]
    : [[67, 28, 1, -.12], [143, 59, .87, .1], [259, 73, .79, .29], [351, 28, 1, .24], [433, 62, .83, -.1]]) as [number, number, number, number][]) {
    p.save();
    p.translate(x, y);
    p.rotate(tilt);
    p.scale(x < 256 ? s : -s, s);
    cut("M-12 23 C-30 52 -26 81 -18 88 L-38 159 H29 L11 96 L18 45 L11 22Z");
    stroke(p, "M-16 30 L11 61 L-8 84 L-24 151 M9 77 L-3 100 L11 153 M-9 96 L-12 150", 5, "#ddd");
    stroke(p, "M9 35 L34 45 L65 13 M-18 33 L-31 70 L-20 82", 12, "#ccc");
    oval(p, 2, 12, 14, 17, "#ddd");
    oval(p, 13, 14, 5, 6, "#bbb");
    oval(p, -4, 5, 15, 11, "#999");
    p.restore();
  }
  if (!ascent) stroke(p, "M227 60 Q250 32 273 60 Q251 43 227 60", 5, "#ddd");
  else for (let k = 1; k < 10; k++) oval(p, k * 50, 187 - k % 3 * 7, 36, 14, "#aaa");
  stroke(p, "M28 199 Q96 187 244 197 T484 197", 5, "#ccc");
}

export function monumentOrnament(): CanvasTexture {
  const canvas = document.createElement("canvas");
  const scale = phoneTier() ? .5 : 1;
  canvas.width = canvas.height = 1024 * scale;
  const p = canvas.getContext("2d")!;
  p.scale(scale, scale);
  p.fillStyle = "black";
  p.fillRect(0, 0, 1024, 1024);
  p.lineJoin = p.lineCap = "round";
  p.save();
  p.beginPath(); p.rect(0, 0, 768, 576); p.clip();
  iron(p);
  p.restore();
  lion(p);
  porticoAtlas(p);
  p.fillStyle = "#888";
  p.fillRect(0, 576, 1024, 448);
  p.textAlign = "center";
  p.fillStyle = "#353535";
  p.font = "68px Times New Roman, serif";
  p.fillText("SCHILLER.", 256, 713, 436);
  p.font = "34px Times New Roman, serif";
  ["DEM", "DICHTERFUERSTEN", "DIE", "STADT BERLIN", "MDCCCLXIX."].forEach((line, i) => {
    p.fillText(line, 768, 629 + 35 * i, 440);
  });
  for (const ascent of [false, true]) {
    p.save();
    p.translate(ascent ? 512 : 0, 800);
    scene(p, ascent);
    p.restore();
  }
  const texture = new CanvasTexture(canvas);
  texture.flipY = false;
  return texture;
}

export function ornamentSlot(textures: Texture[]) {
  let texture: CanvasTexture | null = monumentOrnament();
  textures.push(texture);
  const set = (mats: RawShaderMaterial[], value: CanvasTexture | null) => {
    for (const mat of mats) if (mat.uniforms["ornament"]) mat.uniforms["ornament"].value = value;
  };
  return {
    get texture() { return texture; },
    ensure(...mats: RawShaderMaterial[]) {
      if (texture) return;
      texture = monumentOrnament();
      textures.push(texture);
      set(mats, texture);
    },
    release(...mats: RawShaderMaterial[]) {
      if (!texture) return;
      const at = textures.indexOf(texture);
      if (at >= 0) textures.splice(at, 1);
      texture.dispose();
      texture = null;
      set(mats, null);
    },
  };
}

export const ornamentChunk = `
uniform sampler2D ornament;
float cutStone(inout vec3 n,int kind){
  vec3 p=vec3(vOwn.x-54.5,.6-vOwn.z,vOwn.y);
  vec2 face=abs(p.x)>abs(p.y)?vec2(sign(p.x),0.):vec2(0.,sign(p.y));
  bool iron=kind==GRILLE;
  if(iron){
    face=normalize(vec2(n.x,-n.z));
    face*=sign(dot(face,p.xy));
  }
  vec2 right=vec2(-face.y,face.x);
  float x=dot(p.xy,right);
  vec2 at;
  if(iron){
    at=vec2(.5+x/1.22172,(1.104-p.z)/.791)*vec2(766.,574.)+1.;
  }else if(kind==MASK){
    at=vec2(896.,128.)+vec2(x,1.824-p.z)*708.;
  }else{
    vec2 start=vec2(face.x+face.y<0.?512.:0.,face.x==0.?800.:576.);
    at=start+vec2(.5+x/.63,(2.53-p.z)/.35)*vec2(510.,222.)+1.;
  }
  vec2 uv=at/1024.;
  float centre=texture(ornament,uv).r;
  float du=textureOffset(ornament,uv,ivec2(1,0)).r-textureOffset(ornament,uv,ivec2(-1,0)).r;
  float dv=textureOffset(ornament,uv,ivec2(0,1)).r-textureOffset(ornament,uv,ivec2(0,-1)).r;
  if(iron&&centre<.25)discard;
  vec3 across=vec3(right.x,0.,-right.y);
  n=normalize(n+(vec3(0.,dv,0.)-across*du)*(iron?.72:1.55));
  return iron?.65+.65*centre:.58+.77*centre;
}`;
