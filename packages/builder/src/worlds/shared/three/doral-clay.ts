// Metres on the slope, so the courses stay level on each pitch of a hip roof.
export function clayRows(point: string, normal: string, paint: string): string {
  return `{
    vec3 nTile = ${normal};
    vec2 downTile = length(nTile.xz) > 0.02 ? normalize(nTile.xz) : vec2(0., 1.);
    vec3 roofAt = ${point};
    vec2 course = vec2(dot(roofAt.xz, vec2(downTile.y, -downTile.x)) / .22,
      (dot(roofAt.xz, downTile) * abs(nTile.y) - roofAt.y * length(nTile.xz)) / .37);
    vec2 blur = fwidth(course);
    float rowFade = 1. - smoothstep(.18, .55, blur.x);
    float courseFade = 1. - smoothstep(.18, .55, blur.y);
    float readable = 1. - smoothstep(.22, .68, max(blur.x, blur.y));
    vec2 cell = fract(course);
    float roll = cell.x * 6.283185;
    float barrel = .5 + .5 * cos(roll);
    float throat = (1. - smoothstep(.04, .18 + blur.x * .9, barrel)) * rowFade;
    float lap = smoothstep(.012, .12 + min(blur.y, .23), cell.y);
    float lip = smoothstep(.82 - blur.y * .4, .98, cell.y) * courseFade;
    float variation = fract(sin(dot(mod(floor(course), 181.), vec2(12.98, 79.16))) * 4601.1) - .5;
    float relief = .88 + (.30 * barrel + .16 * sin(roll)) * rowFade - .16 * throat + .14 * variation * readable;
    relief *= mix(1., .70 + .30 * lap + .11 * lip, courseFade);
    ${paint} *= 1. + vec3(.06, -.035, -.09) * variation * readable * readable;
    ${paint} *= mix(1., relief, readable);
  }`;
}
