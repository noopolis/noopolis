import { DORAL_FILM_GLSL } from "./doral-film-tone.ts";

// Both the plaster on the wings and the baked court use this linear reflectance
// under the night sky. Daytime irradiance and reflections fall away at dusk.
export const WALL_SKY = [.013, .016, .023] as const;
export const WALL_ILLUMINATION = `vec3 nightWall(vec3 paint) {
  return paint * vec3(${WALL_SKY.join(", ")});
}`;

export const COURT_SKY = DORAL_FILM_GLSL + WALL_ILLUMINATION + "\n";

export const COURT_OUTPUT = `
  if (uDoralNight > .08) {
    vec3 surface = nightWall(diffuseColor.rgb);
    vec3 luminous = dot(ownGlow, vec3(.2126, .7152, .0722)) * vec3(1., .69, .39);
    vec3 night = doralFilmInput(doralLinearToSrgb(surface + luminous));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, night, smoothstep(.08, .99, uDoralNight));
  }`;
