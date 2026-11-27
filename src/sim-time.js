const seconds = { ms: .001, s: 1, m: 60, h: 3600, d: 86400, w: 604800 };

export function tickMinutes(clock) {
  const match = /^(\d+(?:\.\d+)?)(ms|s|m|h|d|w)$/.exec(clock.sim_per_tick || clock.tick);
  if (!match || !Number(match[1])) throw Error("World time per tick must be positive.");
  return Number(match[1]) * seconds[match[2]] / 60;
}
