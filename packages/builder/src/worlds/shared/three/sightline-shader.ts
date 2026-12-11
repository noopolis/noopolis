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
  // Narrow the section near foot level so a flat roof touching its sill opens gradually.
  float width2 = min(r*r, 8.*r*(delta.y + .15*r));
  if (lateral2 < width2 && ahead*4.*r > lateral2) discard;
}`;
