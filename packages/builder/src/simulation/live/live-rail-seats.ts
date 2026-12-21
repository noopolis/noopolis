// A crowded train can move hundreds of cohort members in one simulation tick. Keep a stable visual sample
// through the whole run, with an individual seat for every named person. Passenger counts stay in the manifest.
const COHORT_SEATS = 16;

export function railSeatSample(before: readonly (string | null)[], passengers: readonly string[], previous: readonly string[] | undefined,
  named: (id: string) => boolean): (string | null)[] {
  const aboard = new Set(passengers);
  const seats = before.map(id => id && aboard.has(id) ? id : null);
  const held = new Set(seats);
  const prior = new Set(previous);
  const arrivals = passengers.filter(id => !held.has(id) && !prior.has(id));
  const take = arrivals.filter(named);
  const cohort = arrivals.filter(id => !named(id));
  const free = Math.min(cohort.length, Math.max(0, COHORT_SEATS - seats.filter(id => id && !named(id)).length));
  for (let i = 0; i < free; i++) take.push(cohort[Math.floor(i*cohort.length/free)]!);
  for (const id of take) {
    const vacant = seats.indexOf(null);
    if (vacant < 0) seats.push(id); else seats[vacant] = id;
  }
  while (seats.length && seats.at(-1) === null) seats.pop();
  return seats;
}
