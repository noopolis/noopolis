// Distance along a street service is a world observation in model metres.
// The visual skin supplies its loop geometry. A held reading holds every vehicle.
export function installStreetService(project, world, authored) {
  if (world.variables?.street_traffic_distance) return false;
  const enabled = project.liveSession?.streetTraffic ?? (
    !authored && project.sceneRenderer === "metropolis" && project.cityArchitecture !== "roman"
  );
  if (!enabled) return false;
  world.variables ??= {};
  world.generators ??= {};
  if (world.generators.street_traffic_odometer) throw Error("The street traffic generator name is already in use.");
  world.variables.street_traffic_distance = { scope: "global", initial: 0, range: "0..1000000000" };
  world.generators.street_traffic_odometer = { kind: "deterministic", variable: "street_traffic_distance", delta_eq: "6" };
  return true;
}
