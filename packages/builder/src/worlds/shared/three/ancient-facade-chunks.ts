// Walls for Rome (1), Athens (2) and Pompeii (3). See docs/cities/ancient-materials.md.
// Sources:
// - Rome AD 320 masonry: opus latericium / testaceum (3.5-5 cm thick flat Roman facing bricks with 1.5-2.5 cm
//   pozzolana-lime mortar and periodic bipedales bonding courses), Constantinian opus vittatum mixtum (alternating
//   tufa block and brick bands), and tectorium lime-pozzolana plaster with earth-pigment red-ochre / opus signinum
//   ground-floor dadoes (Ostia Antica insulae; Vitruvius VII; Lancaster / DeLaine / LTUR).
// - Classical Athens c. 400 BC masonry: sun-dried mudbrick (plinthoi) over a 0.5-1.0 m Attic limestone rubble socle
//   (lithologema), coated in coarse lime plaster (koniamata) in off-white, buff or muted earth ochre; civic/temple
//   walls in Pentelic marble or stuccoed poros limestone ashlar (ASCSA Agora XIV; Olynthos & Areopagus excavations).
// Uncertainty:
// - Exact share of exposed brick vs plastered insulae in AD 320 Rome is debated; we preserve each building's
//   assigned wall palette hue (terracotta -> brick/vittatum, buff/ochre -> lime plaster, pale stone -> ashlar).
// - Exterior domestic pigment saturation in Classical Athens is poorly preserved; dado washes stay muted earth tones.

import { ancientStoneChunk } from "./ancient-ground-chunks.ts";

export const ancientFacadeChunk = `
// Offset IDs keep negative diagonal courses distinct in rand's unsigned input.
float hash(vec2 p) { return rand(17., floor(p.x) + 4096., floor(p.y) + 4096.); }
${ancientStoneChunk}

vec3 pompeianWall(vec3 paint, vec2 p, float seed, float style, float roof, float fp) {
  vec2 origin = fract(seed * vec2(.31, .53));
  vec4 t = texture(ancientTile, p * .33 + origin);
  vec4 sand = texture(ancientTile, p * 1.15 + origin);
  float tooth = (sand.r - .5) * .27 + (t.r - .5) * .23;
  float wash = (t.g - .5) * .32 + (sand.g - .5) * .20;
  float grain = 1. + wash + tooth;
  float material = rand(seed, 9., 7.);
  float up = p.y;
  // Irregular lava and tuff rubble or small diamond-set tuff blocks in pale lime mortar.
  bool exposed = style < .5 || style > 3.5 || material < .24;
  if (exposed) {
    vec2 id;
    float edge, scale;
    if (material < .13 || material > .74) {
      scale = .04;
      vec2 q = vec2(p.x + up, up - p.x) * (.707107 / scale) + (sand.rg - .5) * .11;
      id = floor(q);
      vec2 e = .5 - abs(fract(q) - .5);
      edge = min(e.x, e.y) * scale;
    } else {
      scale = .107;
      vec4 stone = ancientBasoli(p * vec2(.88, 1.20), scale);
      id = stone.xy;
      edge = stone.z;
    }
    float joint = 1. - smoothstep(.001, .005 + fp * .45, edge);
    vec3 tuff = mix(vec3(.39,.34,.30), vec3(.73,.65,.53), hash(id + seed));
    vec3 stone = mix(tuff, vec3(.80,.74,.64), joint * .88);
    vec3 mean = vec3(.59,.53,.45);
    return mix(paint, mix(mean, stone, 1. - smoothstep(.17, .7, fp / scale)) * shade, .85) * grain;
  }
  // Limewash over masonry. The narrow fillet follows the top of the earth-pigment dado.
  float top = .42 + .12 * rand(seed, 13., 7.);
  float fade = max(.004, fp * .5);
  float line = 1. - smoothstep(.005, .006 + fade, abs(up - top - .022));
  float dado = 1. - smoothstep(top - fade, top + fade, up + (sand.g - .5) * .012);
  vec3 pigment = material > .78 ? vec3(.78,.51,.21) : vec3(.66,.27,.19);
  vec3 lime = mix(paint, vec3(.86,.80,.69) * shade, .62);
  vec3 wall = mix(lime, pigment * shade, max(dado, line * .73));
  float damp = 1. - smoothstep(.02, .10 + .18 * t.g, up);
  float eaves = smoothstep(roof - .24, roof, up);
  return wall * grain * (1. - .27 * damp - .16 * eaves);
}
vec3 ancientWallSurface(vec3 paint, vec2 p, vec2 footprint, float seed, float style, float up, float roof) {
  float fp = max(footprint.x, footprint.y);
  float nearWall = 1.0 - smoothstep(0.06, 0.26, fp);
  float fineWall = 1.0 - smoothstep(0.025, 0.095, max(footprint.y, footprint.x * 0.45));
  if (nearWall <= 0.001) return paint;

  if (ancientMaterial > 2.5) return mix(paint, pompeianWall(paint, p, seed, style, roof, fp), nearWall);
  bool isRome = ancientMaterial < 1.5;
  vec2 origin = fract(seed * vec2(0.31, 0.53));
  vec4 brickTex = texture(ancientTile, p / vec2(1.10, 0.96) + vec2(origin.x, 0.0));
  vec4 plasterTex = texture(ancientTile, p * vec2(0.34, 0.28) + origin);
  float fineGrit = texture(ancientTile, p * 1.45 + origin * 0.5).r - 0.5;
  float mottle = plasterTex.g - 0.5;
  float sat = max(paint.r, max(paint.g, paint.b)) - min(paint.r, min(paint.g, paint.b));
  float luma = dot(paint, vec3(0.299, 0.587, 0.114));
  vec3 result = paint;

  if (isRome) {
    // Identify Roman brick (warm terracotta), lime-pozzolana plaster (ochre/buff), or travertine/marble ashlar.
    bool isBrick = (paint.r - paint.b) > 0.16 && (paint.r - paint.g) > 0.08 && luma < 0.72 && style < 3.5;
    bool isAshlar = style > 3.5 || (sat < 0.11 && luma > 0.58);

    if (isBrick) {
      // Constantinian opus vittatum mixtum (~26% of brick walls): alternating bands of pale tufa blocks and brick.
      bool vittatum = rand(seed, 7.0, 19.0) < 0.26;
      float bandY = mod(up, 0.42);
      bool tufaBand = vittatum && bandY > 0.24;
      vec3 clay = paint * (0.84 + 0.34 * brickTex.b + 0.10 * fineGrit);
      // Warm pale pozzolana-lime mortar bed.
      vec3 mortar = paint * 0.52 + vec3(0.34, 0.31, 0.26);
      vec3 brickFace = mix(clay, mortar, brickTex.a * 0.85);
      // Periodic horizontal bipedales bonding course every ~0.62 u (~1.5 m).
      float bondLine = 1.0 - smoothstep(0.008, 0.024, abs(fract(up / 0.62) - 0.5) * 0.62);
      brickFace = mix(brickFace, mortar * 0.96, bondLine * 0.45);
      if (tufaBand) {
        vec2 tq = vec2(p.x / 0.22 + floor(up / 0.42) * 0.5, (bandY - 0.24) / 0.18);
        vec2 tf = fract(tq);
        float te = min(min(tf.x, 1.0 - tf.x) * 0.22, min(tf.y, 1.0 - tf.y) * 0.18);
        float tJoint = 1.0 - smoothstep(0.006, 0.014, te);
        float tTone = rand(seed, floor(tq.x), floor(up / 0.42));
        vec3 tufa = vec3(0.70, 0.63, 0.52) * (0.88 + 0.20 * tTone + 0.10 * fineGrit);
        brickFace = mix(tufa, mortar, tJoint * 0.78);
      }
      result = mix(paint, brickFace, fineWall);
    } else if (isAshlar) {
      // Coursed Tiburtine travertine / marble ashlar blocks (~0.45 x 0.24 u).
      float row = floor(up / 0.24);
      vec2 aq = vec2(p.x / 0.46 + 0.5 * mod(row, 2.0), up / 0.24);
      vec2 af = fract(aq);
      float ae = min(min(af.x, 1.0 - af.x) * 0.46, min(af.y, 1.0 - af.y) * 0.24);
      float aJoint = 1.0 - smoothstep(0.005, 0.013, ae);
      float aTone = rand(seed, floor(aq.x), row);
      float vein = texture(ancientTile, vec2(p.x * 0.30 + aTone, up * 1.6)).g - 0.5;
      vec3 block = paint * (0.92 + 0.14 * aTone + 0.08 * vein + 0.09 * fineGrit);
      result = mix(paint, block * (1.0 - 0.28 * aJoint), fineWall);
    } else {
      // Roman tectorium lime-pozzolana plaster with organic mottling & optional ground-floor red-ochre dado.
      float crack = smoothstep(0.76, 0.90, brickTex.a) * smoothstep(0.55, 0.75, plasterTex.g);
      vec3 plaster = paint * (0.94 + 0.16 * mottle + 0.11 * fineGrit) * (1.0 - 0.12 * crack * fineWall);
      if (style < 3.5 && rand(seed, 5.0, 13.0) < 0.48) {
        float dadoH = 0.64 + 0.14 * rand(seed, 2.0, 9.0);
        float dado = 1.0 - smoothstep(dadoH - 0.03, dadoH + 0.03, up);
        // Muted iron-oxide sinopis / opus signinum waterproof lower band.
        vec3 dadoCol = mix(paint * vec3(0.84, 0.66, 0.56), vec3(0.62, 0.34, 0.25), 0.45) * (0.92 + 0.14 * mottle);
        plaster = mix(plaster, dadoCol, dado * 0.82);
      }
      result = plaster;
    }

    // Organic capillary damp & street grime at wall foot + subtle rainwater wash under eaves.
    float damp = 1.0 - smoothstep(0.0, 0.24 + 0.42 * plasterTex.g, up);
    float eaveWash = 1.0 - smoothstep(0.0, 0.34, max(roof - up, 0.0));
    result *= (1.0 + 0.14 * mottle - 0.22 * damp - 0.09 * eaveWash);
  } else {
    // Classical Athens (c. 400 BC): Attic limestone rubble socle + lime-plastered mudbrick or poros/marble ashlar.
    bool isAshlar = style > 3.5 || (sat < 0.10 && luma > 0.66);
    if (isAshlar) {
      float row = floor(up / 0.24);
      vec2 aq = vec2(p.x / 0.48 + 0.5 * mod(row, 2.0), up / 0.24);
      vec2 af = fract(aq);
      float ae = min(min(af.x, 1.0 - af.x) * 0.48, min(af.y, 1.0 - af.y) * 0.24);
      float aJoint = 1.0 - smoothstep(0.004, 0.011, ae);
      float aTone = rand(seed, floor(aq.x), row);
      // Warm Pentelic honey-gold patina variation on dressed marble/poros blocks.
      vec3 block = paint * mix(vec3(0.97, 0.96, 0.94), vec3(1.04, 1.01, 0.95), aTone) * (0.93 + 0.12 * mottle + 0.08 * fineGrit);
      result = mix(paint, block * (1.0 - 0.24 * aJoint), fineWall);
    } else {
      // Hand-troweled coarse lime plaster (koniamata) over mudbrick (plinthoi).
      float wash = texture(ancientTile, p * vec2(0.18, 0.22) + origin).g - 0.5;
      vec3 plaster = paint * (0.93 + 0.18 * mottle + 0.10 * wash + 0.11 * fineGrit);
      // Occasional warm Attic ochre lower dado on courtyard oikoi (~30%).
      if (style < 3.5 && rand(seed, 9.0, 23.0) < 0.30) {
        float dado = 1.0 - smoothstep(0.68, 0.74, up);
        plaster = mix(plaster, plaster * vec3(0.94, 0.82, 0.68), dado * 0.65);
      }
      // Dressed/polygonal Attic grey-buff limestone socle (lithologema, bottom ~0.36 u = ~0.86 m).
      if (style < 3.5) {
        float socleH = 0.34 + 0.08 * rand(seed, 3.0, 17.0);
        float socleMask = 1.0 - smoothstep(socleH - 0.02, socleH + 0.02, up);
        float sRow = floor(up / 0.13);
        vec2 sq = vec2(p.x / 0.26 + 0.45 * mod(sRow, 2.0), up / 0.13);
        vec2 sf = fract(sq);
        float se = min(min(sf.x, 1.0 - sf.x) * 0.26, min(sf.y, 1.0 - sf.y) * 0.13);
        float sJoint = (1.0 - smoothstep(0.005, 0.013, se)) * fineWall;
        float sTone = rand(seed, floor(sq.x), sRow + 11.0);
        vec3 stoneCol = mix(paint * 0.80, vec3(0.66, 0.62, 0.55), 0.58) * (0.86 + 0.24 * sTone + 0.12 * fineGrit);
        stoneCol *= 1.0 - 0.34 * sJoint;
        plaster = mix(plaster, stoneCol, socleMask);
      }
      result = plaster;
    }

    // Pale Attic limestone dust splashback at wall foot + subtle rain wash under eaves.
    float dustFoot = 1.0 - smoothstep(0.0, 0.18 + 0.26 * plasterTex.g, up);
    float eaveWash = 1.0 - smoothstep(0.0, 0.30, max(roof - up, 0.0));
    result = mix(result, vec3(0.76, 0.70, 0.59), dustFoot * 0.18);
    result *= 1.0 - 0.08 * eaveWash;
  }

  return mix(paint, result, nearWall);
}
`;

export const classicalOpeningsChunk = `
  bool pompeii = ancientMaterial > 2.5;
  if(classical){
    if(pompeii && style < 3.5){
      // Broad, lintelled tabernae below small high lights. Houses have mostly blind street walls.
      if(k<.5){
        taberna=style>1.5&&style<2.5;
        door=!taberna&&rand(seed,col,91.)<.30;
        lo=0.;hi=taberna?1.18:(door?1.04:0.);
        hw=taberna?min(.50,.45*bay):min(.29,.34*bay);
        shutterClosed=taberna&&rand(seed,col,31.)<.28;
      }else{
        hw=min(.15,.17*bay);lo=.50;hi=rand(seed,col,k+23.)<.54?.79:0.;
      }
    }else if(style<2.5){
      // Classical multi-storey insula: wide arched street tabernae + smaller shuttered upper windows.
      if(k<.5){
        lo=0.;hi=1.32;hw=min(.43,.39*bay);taberna=true;arch=rand(seed,col,19.)<.82;
        shutterClosed=rand(seed,col,31.)<.34;
      }else{
        hw=min(.16,.20*bay);lo=.28;hi=.86;arch=rand(seed,col,k+41.)<.18;
        float wr=rand(seed,col,k+23.);
        if(wr>.78){lo=1.;hi=0.;}
        else{shutterClosed=wr<.24;shutterOpen=!shutterClosed&&wr<.68;}
      }
    }else if(style<3.5){
      // Courtyard domus outer street wall: solid plastered/brick wall with framed timber fauces & sparse shuttered slits.
      if(k<.5){lo=0.;hi=1.24;hw=min(.26,.3*bay);door=rand(seed,col,91.)<.16;if(!door){lo=1.;hi=0.;}}
      else{
        hw=min(.13,.17*bay);lo=.50;hi=.88;
        float dr=rand(seed,col,k+11.);
        if(dr>.34){lo=1.;hi=0.;}
        else{shutterClosed=dr<.14;shutterOpen=!shutterClosed;}
      }
    }else if(style<4.5){
      hw=min(.36,.28*bay);lo=1.;hi=min(roof-1.,7.5);arch=true;
    }else if(style<6.5){
      // Warehouse: high narrow arched ventilation slits under relieving lintels.
      hw=min(.14,.18*bay);lo=.52;hi=.96;arch=true;
    }else{
      hw=min(.20,.24*bay);lo=.28;hi=.88;
    }

`;
