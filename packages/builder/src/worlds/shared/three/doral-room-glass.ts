// Windows of the arrival houses: dark brown glass with a soft sky reflection, and the lit room behind each pane.
// The room is a box behind the wall, found by following the view ray; it needs no geometry of its own.
// Works on gl_FragColor (linear), metres of the arrival part.
export const ROOM_GLASS = `
  vec3 at = (vDoralWorld - vec3(-151.5, 0.334, -13.5)) * 2.4;
  vec3 look = normalize(vDoralWorld - cameraPosition);
  vec3 out3 = normalize(cross(dFdx(at), dFdy(at)));
  if (dot(out3, look) > 0.0) out3 = -out3;
  vec3 side = normalize(vec3(out3.z, 0.0001, -out3.x));
  vec3 way = vec3(dot(look, side), look.y, max(-dot(look, out3), 0.06));
  const vec3 BOX = vec3(4.4, 3.4, 5.5);
  float along = dot(at, side), wall = floor(dot(at, out3) * 0.5);
  vec3 from = vec3(fract(along / BOX.x) * BOX.x, fract(at.y / BOX.y) * BOX.y, 0.0);
  float tx = ((way.x > 0.0 ? BOX.x : 0.0) - from.x) / (abs(way.x) < 0.0001 ? 0.0001 : way.x);
  float ty = ((way.y > 0.0 ? BOX.y : 0.0) - from.y) / (abs(way.y) < 0.0001 ? 0.0001 : way.y);
  float tz = BOX.z / way.z, reach = min(min(tx, ty), tz);
  vec3 hit = from + way * reach;
  float dice = doralHash(vec2(floor(along / BOX.x) + 3.0, floor(at.y / BOX.y) + wall));
  vec3 sconce = hit - vec3(BOX.x * (0.3 + 0.4 * dice), 2.1, BOX.z), ceiling = hit - vec3(BOX.x * 0.5, BOX.y, BOX.z * 0.45);
  float glow = exp(-dot(sconce, sconce) * 0.9) + 0.6 * exp(-dot(ceiling, ceiling) * 0.7);
  float bulb = smoothstep(0.22, 0.08, length(sconce)) + smoothstep(0.24, 0.10, length(ceiling));
  // Under the canopy and at the lobby door every room is lit, elsewhere only some, and weaker
  float lobby = smoothstep(-46.0, -42.0, at.x) * (1.0 - smoothstep(-10.0, -6.0, at.x)) * smoothstep(-24.0, -20.0, at.z) * (1.0 - smoothstep(24.0, 28.0, at.z));
  float lit = mix(step(0.55, dice) * 0.08, 0.60 + 0.5 * dice, lobby) * uDoralLampGain * (1.0 - 0.75 * uDoralSunStrength);
  float rim = pow(1.0 - way.z, 3.0), sky = 0.6 + 0.8 * doralNoise(at.xy * 0.35 + at.z * 0.35);
  gl_FragColor.rgb *= mix(1.0, 0.45, lobby) * (0.75 + 1.6 * rim) * sky;
  // The low sun is behind the roofs: flat panes mirror the rose sky.
  gl_FragColor.rgb += vec3(0.075, 0.056, 0.050) * (0.25 + rim) * sky * (1.0 - lobby) * (1.0 - smoothstep(0.30, 0.90, uDoralSunStrength)) * (1.0 - uDoralNight);
  gl_FragColor.rgb += lit * (vec3(0.030, 0.014, 0.005) + vec3(0.30, 0.125, 0.035) * glow + vec3(1.9, 0.85, 0.24) * bulb);
`;
