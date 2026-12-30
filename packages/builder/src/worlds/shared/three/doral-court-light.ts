import { DORAL_FILM_GLSL } from "./doral-film-tone.ts";

// Both the plaster on the wings and the baked court use this linear reflectance
// under the night sky. Daytime irradiance and reflections fall away at dusk.
export const WALL_SKY = [.013, .016, .023] as const;
export const WALL_ILLUMINATION = `vec3 nightWall(vec3 paint) {
  return paint * vec3(${WALL_SKY.join(", ")});
}`;

export const COURT_SKY = DORAL_FILM_GLSL + WALL_ILLUMINATION + `
varying vec3 vCourtM;
uniform float uRoomFinish;
float courtFalloff(vec3 d, float reach) {
  float r = length(d) / reach;
  return (1. - smoothstep(.4, 1., r)) / (1. + 5. * r * r);
}
`;

// Index the room on the long axis of each gallery. A lamp lights the curtain,
// the nearby wall and the boards immediately outside that room.
export const COURT_OUTPUT = `
  if (uDoralNight > .08) {
    vec3 surface = nightWall(diffuseColor.rgb);
    vec3 pCourt = vCourtM;
    vec3 ember = vec3(1., .61, .30);
    vec3 paint = sqrt(clamp(diffuseColor.rgb, .02, 1.));
    float firstLight = dot(ownGlow, vec3(.2126, .7152, .0722));
    vec3 luminous = min(firstLight, 1.3) * ember;
    vec3 lantern = vec3(abs(pCourt.x) - 7.303, pCourt.y - 3.42, pCourt.z + 9.103);
    float litByPost = courtFalloff(lantern, 7.);
    float portico = 1. - smoothstep(23.5, 28., abs(pCourt.x));
    vec3 porchLamp = vec3(mod(pCourt.x + 2.45, 4.9) - 2.45, min(abs(pCourt.y - 3.1), abs(pCourt.y - 6.32)), pCourt.z + 15.62);
    float wash = .42 * portico * courtFalloff(porchLamp, 5.45);
    if(uRoomFinish > .5){
      float span = abs(pCourt.x) > abs(pCourt.z) ? pCourt.z : pCourt.x;
      float storey = floor(max(0., pCourt.y - .1) / 3.35);
      float door = floor((span + 1.72) / 3.46);
      float openRoom = 1. - step(1., mod(door + 2. * storey + step(0., pCourt.x), 3.));
      vec2 gallery = vec2(span - door * 3.46, pCourt.y - storey * 3.35 - 1.91);
      float scatter = exp(-.48 * dot(gallery, gallery));
      wash += (.026 + .109 * openRoom) * (.25 + scatter);
      if(uRoomFinish > 1.5) luminous += ember * openRoom * (.14 + .26 * scatter);
    }
    vec3 night = doralFilmInput(doralLinearToSrgb(surface + luminous + paint * ember * (wash + .63 * litByPost)));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, night, smoothstep(.08, .99, uDoralNight));
  }`;
