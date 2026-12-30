// Straight columns of round barrel tiles (25 cm wide, 38 cm row step) laid down each roof pitch.
// Uses flat per-triangle roofLay where present so screen-space normal noise cannot scramble the courses.
export function clayRows(point: string, normal: string, paint: string, sun: string, lay?: string): string {
  const slope = lay
    ? `float tilt = length(${lay});
    vec3 nTile = ${normal};
    vec2 upSlope = tilt > .01 ? ${lay} / tilt : (length(nTile.xz) > .02 ? -normalize(nTile.xz) : vec2(0., 1.));
    float slopeSec = tilt > .01 ? sqrt(1. + tilt * tilt) : 1. / max(abs(nTile.y), .25);`
    : `vec3 nTile = ${normal};
    vec2 upSlope = length(nTile.xz) > .02 ? -normalize(nTile.xz) : vec2(0., 1.);
    float slopeSec = 1. / max(abs(nTile.y), .25);`;
  return `{
    ${slope}
    vec2 across = vec2(-upSlope.y, upSlope.x);
    vec3 roofAt = ${point};
    float colU = dot(roofAt.xz, across) / .25;
    float rowS = dot(roofAt.xz, upSlope) * slopeSec / .38;
    vec2 fw = fwidth(vec2(colU, rowS));
    float colVis = 1. - smoothstep(.18, .55, fw.x);
    float rowVis = 1. - smoothstep(.18, .55, fw.y);
    float u = fract(colU), f = fract(rowS);
    float phi = u * 6.2831853;
    float arch = .5 - .5 * cos(phi);
    float sunSide = clamp(dot(across, (${sun}).xz), -1., 1.);
    float roundness = -sin(phi) * (.15 * sunSide + .06);
    float valley = 1. - smoothstep(0., .32, arch);
    float colTone = 1. + (.18 * (arch - .5) + roundness - .23 * (valley - .15)) * colVis;
    float stepShadow = smoothstep(.80, .98, f);
    float lip = (1. - smoothstep(.03, .16, f)) * smoothstep(.15, .65, arch);
    float rowTone = 1. + (-.25 * (stepShadow - .09) + .08 * (lip - .035)) * rowVis;
    float id = fract(sin(dot(mod(floor(vec2(colU, rowS)), 197.), vec2(12.9898, 78.233))) * 43758.5453) - .5;
    float bothVis = colVis * rowVis;
    ${paint} *= colTone * rowTone * (1. + .06 * id * bothVis);
    ${paint} *= 1. + vec3(.03, -.01, -.035) * id * bothVis;
  }`;
}
