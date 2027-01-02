/** Reproducible exponential for the clocks and choice weights. Engines may
 * disagree on the last bit of Math.exp. Halve to [-1/8, 1/8], evaluate the
 * Taylor polynomial there, then undo each halving with a square. */
export function personalExp(x: number, exact: boolean): number {
  if (!exact) return Math.exp(x);
  if (x < -746) return 0;
  if (x > 710) return Infinity;
  let halves = 0;
  while (x < -.125 || x > .125) { x /= 2; halves++; }
  let y = 1;
  for (let i = 12; i > 0; i--) y = 1 + x * y / i;
  for (let i = 0; i < halves; i++) y *= y;
  return y;
}
