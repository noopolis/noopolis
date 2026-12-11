// The same section as cutAt in layout/sightline.ts, evaluated on the solid surface.
// No frame seed, blending, or change of draw order as the camera passes a corner.
export const sightlineShader = `
uniform vec4 cutCenterRadius;
uniform vec3 cutFront;
void cutScenery(vec3 world) {
  float r = cutCenterRadius.w;
  if (r <= 0.) return;
  vec3 delta = world - cutCenterRadius.xyz;
  float ahead = dot(delta, cutFront);
  vec3 lateral = delta - ahead * cutFront;
  float lateral2 = dot(lateral, lateral);
  if (lateral2 < r*r && ahead*4.*r > lateral2 && delta.y > -.15*r) discard;
}`;
