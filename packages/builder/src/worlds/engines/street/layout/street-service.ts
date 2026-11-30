// @ts-nocheck
// Distance along a street service is a world observation in model metres.
// The visual skin supplies the automated rail line.
export function installStreetService(project, world) {
  if (world.variables?.street_traffic_distance || project.liveSession?.publicTransport !== undefined) return false;
  const enabled = project.liveSession?.streetTraffic === true;
  if (!enabled) return false;
  if (world.generators?.street_traffic_odometer) throw Error("The street traffic generator name is already in use.");
  world.variables ??= {};
  world.generators ??= {};
  world.variables.street_traffic_distance = { scope: "global", initial: 0, range: "0..1000000000" };
  world.generators.street_traffic_odometer = { kind: "deterministic", variable: "street_traffic_distance", delta_eq: "6" };
  return true;
}
