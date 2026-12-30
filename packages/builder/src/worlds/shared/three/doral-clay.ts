// Metres on the slope, so the courses stay level on each pitch of a hip roof.
export function clayRows(point: string, normal: string, paint: string): string {
  return `{
    vec3 nTile = ${normal};
    vec2 downTile = length(nTile.xz) > 0.02 ? normalize(nTile.xz) : vec2(0., 1.);
    vec3 roofAt = ${point};
    vec2 course = vec2(dot(roofAt.xz, vec2(downTile.y, -downTile.x)) / .22,
      (dot(roofAt.xz, downTile) * abs(nTile.y) - roofAt.y * length(nTile.xz)) / .37);
    vec2 blur = fwidth(course);
    float readable = 1. - smoothstep(.32, 1.1, max(blur.x, blur.y));
    vec2 cell = fract(course);
    float cap = .5 + .5 * cos(6.283185 * cell.x);
    float lap = smoothstep(.015, .096 + min(blur.y, .25), cell.y);
    float variation = fract(sin(dot(mod(floor(course), 181.), vec2(12.98, 79.16))) * 4601.1);
    float relief = .84 + .24 * cap + .13 * variation - .23 * (1. - lap) + .065 * sin(cell.x * 6.283185);
    ${paint} *= mix(1., relief, readable);
  }`;
}
