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
  vec3 ray = reflect(look, out3);
  float rim = pow(1. - clamp(way.z, 0., 1.), 3.);
  float horizon = smoothstep(-.18, .24, ray.y + .08 * doralNoise(ray.xz * 11.));
  vec3 sky = mix(vec3(.26,.204,.174), vec3(.24,.39,.61), smoothstep(.30, .90, uDoralSunStrength));
  vec3 reflection = mix(vec3(.061,.074,.054), sky, horizon);
  float glass = .21 + .44 * rim;
  vec3 room = gl_FragColor.rgb * .55 + vec3(.046,.039,.030) * (.66 + .54 * dice);
  gl_FragColor.rgb = mix(room, reflection, glass) * (1. - .94 * uDoralNight);
  gl_FragColor.rgb += lit * (vec3(0.030, 0.014, 0.005) + vec3(0.30, 0.125, 0.035) * glow + vec3(1.9, 0.85, 0.24) * bulb);
`;

// The facade uses city units. Trace the view through a ten centimetre reveal,
// then move to the separate curtain plane. The reflected ray stays at the pane.
export const VILLA_WINDOW = `if(facadeMode<-.5){
  vec2 slope = vt.xy / vt.z;
  vec2 glassAt = q - slope * (.10 / 2.4);
  vec2 rim = hf - abs(glassAt);
  if(min(rim.x,rim.y)<0.) return wallBase * (glassAt.y < -hf.y ? 1.08 : glassAt.y > hf.y ? .53 : .74);
  vec2 clothAt = glassAt - slope * (.18 / 2.4);
  float suite = rand(seed,col,k+19.), draws = rand(seed,col,k+43.);
  float fold = .83 + .105*cos(68.*clothAt.x) + .06*cos(129.*clothAt.x+.7);
  float edge = (.34 + .55*draws) * hf.x;
  float cotton = step(.26,suite)*smoothstep(edge-.008,edge+.008,abs(clothAt.x));
  vec2 backAt = glassAt - slope * 1.5;
  float pool = lit ? exp(-7.*dot(backAt,backAt)) : 0.;
  vec3 room = mix(vec3(.184,.168,.143)*(.82+.24*suite),vec3(.417,.389,.325)*fold,cotton);
  room *= mix(vec3(1.),lit ? vec3(.92,.67,.46) : vec3(.19,.21,.23),nightGlow);
  room += warm*pool*(1.-cotton)*(.08+.94*nightGlow);
  vec3 ray = reflect(-V,N);
  float horizon = smoothstep(-.16,.19,ray.y + .048*sin(dot(ray,frame[0])*16.));
  vec3 skyLift = mix(vec3(.11,.16,.22),vec3(.22,.16,.14),sunGrade.y);
  vec3 mirror = mix(vec3(.17,.21,.16),sunSkyTint*.52+skyLift,horizon);
  float fresnel = .24+.54*pow(1.-clamp(vt.z,0.,1.),3.);
  vec3 pane = mix(room,mirror,fresnel*(1.-.91*nightGlow));
  return mix(dayGlass,pane*(.81+.19*smoothstep(0.,.016,min(rim.x,rim.y))),obs);
}`.replace(/\s+/g, " ");
