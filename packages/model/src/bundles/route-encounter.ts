// Coarse route observations for worlds without 3D positions. A missing
// sample carries no information about whether someone is still at the door.
interface Journey {
  from?: string | undefined;
  to?: string | undefined;
  progress?: number | undefined;
}

const STAIR_BAND = 0.28;
const STREET_BAND = 0.14;

export function routeSample({ from, to, progress }: Journey) {
  if (progress === undefined || !Number.isFinite(progress) || progress < 0 || progress > 1) return undefined;
  const block = progress <= STAIR_BAND ? from : progress >= 1 - STAIR_BAND ? to : undefined;
  return { from, to, progress, block };
}

type Sample = ReturnType<typeof routeSample>;

export function routeEncounter(a: Sample, b: Sample, sameBuilding: (left: string, right: string) => boolean) {
  if (!a || !b) return undefined;
  if (a.block && b.block && sameBuilding(a.block, b.block)) return "stairs";
  if (!a.from || !a.to) return undefined;
  const following = a.from === b.from && a.to === b.to && Math.abs(a.progress - b.progress) <= STREET_BAND;
  const crossing = a.from === b.to && a.to === b.from && Math.abs(a.progress + b.progress - 1) <= STREET_BAND;
  return following || crossing ? "street" : undefined;
}
