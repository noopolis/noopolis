// GLSL3 helper chunk for the detailed look's facades: observer-gated procedural surface relief (albedo modulation,
// tangent-space normal bump, roughness specular, cavity occlusion, sill/cornice contact shadows). The rooms behind the
// windows are facade-interior-chunks.ts, in every look. Plain strings: no three.js import.

export const facadeDetailChunk = `
uniform float detailAmount;
uniform highp sampler2DArray detailAlb;
uniform highp sampler2DArray detailNrm;
uniform vec3 viewFront;
#ifdef BLOCK_ROOFS
#define DUTCH_WALL false
#else
uniform bool planarWater;
#define DUTCH_WALL planarWater
#endif
bool houseWallKnown=false;

// Samples procedural masonry/stone/plaster relief near the camera; returns perturbed normal and cavity/roughness.
vec3 sampleWallSurface(
  vec3 baseAlbedo, vec3 N, mat3 frame, float style, float seed, float along, float bay, float up, float obs,
  out vec3 outN, out float outRough, out float outCavity
) {
  outN = N;
  outRough = 0.84;
  outCavity = 1.0;
  obs *= detailAmount;
  if (obs <= 0.001 || (style > 6.5 && !frontKnown)) return baseAlbedo;
  float pick = rand(seed, 3.0, 11.0);
  float layer = 3.0;
  float tile = 2.4;
  float bump = 0.45;
  if (style < 0.5) {
    layer = pick < 0.5 ? 3.0 : 2.0;
    tile = layer < 2.5 ? 1.5 : 2.4;
    bump = layer < 2.5 ? 0.52 : 0.34;
  } else if (style > 5.5) {
    layer = 2.0; tile = 1.5; bump = 0.56;
  } else if (style > 3.5 && style < 4.5) {
    layer = 1.0; tile = 1.85; bump = 0.55;
  } else if (style > 2.5 && style < 3.5) {
    layer = pick < 0.48 ? 1.0 : 3.0;
    tile = layer < 1.5 ? 1.9 : 2.5;
    bump = layer < 1.5 ? 0.48 : 0.35;
  } else {
    layer = pick < 0.38 ? 2.0 : (pick < 0.72 ? 3.0 : 1.0);
    tile = layer < 1.5 ? 1.85 : (layer < 2.5 ? 1.45 : 2.4);
    bump = layer < 2.5 ? 0.54 : 0.36;
  }
  // A Berlin front is plaster, where it is not cut stone or as red as only brick is. A church or a palace has no painted
  // plaster, so a brown red is brick there already.
  if (houseWallKnown && facadeMode > 1.5 && facadeMode < 2.5) {
    bool church = style > 3.5 && style < 4.5;
    bool brick = frontSeen ? frontBrick : !frontStone && baseAlbedo.r > (church || frontPalace ? 1.15 : 1.42) * baseAlbedo.g && baseAlbedo.r < 0.75;
    bool cut = (frontStone && !frontPalace) || (!brick && church);
    layer = cut ? 1.0 : (brick ? 2.0 : 3.0); tile = cut ? 1.9 : (brick ? 1.45 : 2.4); bump = 0.36;
  }
  if (DUTCH_WALL && (style < 3.5 || style > 4.5)) {
    bool pale = dot(baseAlbedo, vec3(.299, .587, .114)) > 0.45;
    if (!pale) { layer = 2.0; tile = 0.75; bump = 0.24; }
    else if (style < 2.5 || style > 4.5) { layer = 3.0; tile = 2.4; bump = 0.3; }
  }
  // Resort houses use rendered plaster, including garden-facing walls.
#ifdef VILLA_WINDOW
  if (facadeMode < -0.5) {
    // A lime finish over the render. Only the fine sand catches the light.
    vec2 coat = vec2(along * bay, up) * 2.6;
    vec2 sand = texture(detailNrm, vec3(coat, 3.)).xy - .5;
    outN = normalize(frame * vec3(sand * .068 * obs, 1.));
    outRough = .93;
    return baseAlbedo * (1. + .034 * sand.x * obs);
  }
#else
  if (facadeMode < -0.5) { layer = 3.0; tile = 2.4; bump = 0.26; }
#endif
  vec2 uv = vec2(along * bay / tile + seed * 0.137, up / tile + seed * 0.073);
  vec3 modAlb = texture(detailAlb, vec3(uv, layer)).rgb * 2.0;
  // The colour of a photo is that of its bricks and stones already: they give light and dark, stones a thin joint.
  bool seenStone = frontSeen && frontStone && !frontBrick;
  if (frontBrick || seenStone) modAlb = vec3(mix(1.0, dot(modAlb, vec3(0.3, 0.59, 0.11)), seenStone ? 0.4 : 1.0));
  vec4 nrm = texture(detailNrm, vec3(uv, layer));
  vec2 nxy = (nrm.xy * 2.0 - 1.0) * bump * obs;
  outN = normalize(frame * vec3(nxy, sqrt(max(1.0 - dot(nxy, nxy), 0.12))));
  outRough = mix(outRough, nrm.z, detailAmount);
  outCavity = mix(1.0, nrm.w, (seenStone ? 0.2 : 0.58) * obs);
  float baseWeather = mix(0.84, 1.0, smoothstep(0.0, 1.35, up));
  return baseAlbedo * mix(vec3(1.0), modAlb, 0.62 * obs) * outCavity * mix(1.0, baseWeather, obs);
}
`;

// Only the distant merged blocks have a plain roof in the facade stream.
export const blockRoofChunk = `#ifdef BLOCK_ROOFS
  if(style<0.){
    vec3 tiles=cityRoof(albedo),roofLight=sunShade(tiles,N,false,shadowVis);
    if(materialPass>0.) roofLight=blockRoofMaterialResponse(roofLight,tiles,point,N,shadowVis);
    if(nightGlow>0.) roofLight+=tiles*(lampLight(lightAt(point))+responseLight(point))*nightGlow;
    fragColor=vec4(skyTint(roofLight),opacity);
    return;
  }
#endif`;

export const windowFade = `  // Thin trim fades out first; once a window is under a pixel or two the wall shows its average glass instead.
  // Foreshortened walls keep their windows longer: the box filter averages a storey's height, not its width.
  float fine=(1.-smoothstep(.25,.6,wx))*(1.-smoothstep(.4,.9,wy)),cell=(1.-smoothstep(.4,.8,wx))*(1.-smoothstep(.9,1.4,wy));`;

export const windowMean = `  float cover=shows?2.*hw*(hi-lo)/(bay*h):0.;
  vec3 mean=mix(dayGlass,redLit?glow:(classical?vec3(.95,.62,.26):vec3(1.,.8,.5))*share*1.3,nightGlow);
  vec3 far=mix(base,mean,clamp(cover,0.,.6));`;

// Distant blocks often show only the average pane. Once cell is zero both trim and relief
// have faded too. Red doors and open windows still need their per-pane cutouts.
export const blockWindowChunk = `#ifdef BLOCK_ROOFS
{
${windowFade}
  if(cell==0.&&!redLit&&openArea.w<=0.){
    vec3 base=color;
#ifdef NIGHT_LAMPS
    base=nightKnee(nightWall(color,wallAlbedo)+(wallAlbedo+NIGHT_SHEEN)*nightSpill(point,N));
#else
    if(nightGlow>0.)base+=wallAlbedo*((lampLight(lightAt(point))+responseLight(point))*nightGlow);
#endif
${windowMean}
    fragColor=vec4(skyTint(far),opacity);
    return;
  }
}
#endif`;
