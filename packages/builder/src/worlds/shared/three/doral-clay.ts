// Metres on the slope, so the courses stay level on each pitch of a hip roof.
export function clayRows(point: string, normal: string, paint: string): string {
  return `{
    vec3 nTile = ${normal};
    vec2 downTile = length(nTile.xz) > 0.02 ? normalize(nTile.xz) : vec2(0., 1.);
    vec3 roofAt = ${point};
    vec2 course = vec2(dot(roofAt.xz, vec2(downTile.y, -downTile.x)) / .22,
      (dot(roofAt.xz, downTile) * abs(nTile.y) - roofAt.y * length(nTile.xz)) / .37);
    vec2 blur = fwidth(course);
    float readable = 1. - smoothstep(.42, 1.25, max(blur.x, blur.y));
    vec2 cell = fract(course);
    float roll = cell.x * 6.283185;
    float barrel = .5 + .5 * cos(roll);
    float throat = 1. - smoothstep(.03, .14, barrel);
    float lap = smoothstep(.012, .12 + min(blur.y, .23), cell.y);
    float lip = smoothstep(.83, .98, cell.y);
    float variation = fract(sin(dot(mod(floor(course), 181.), vec2(12.98, 79.16))) * 4601.1) - .5;
    float relief = .88 + .31 * barrel - .16 * throat + .17 * sin(roll) + .21 * variation;
    relief *= .68 + .32 * lap + .12 * lip;
    ${paint} *= 1. + vec3(.07, -.04, -.11) * variation * readable;
    ${paint} *= mix(1., relief, readable);
  }`;
}
