// Phase order mirrored from simfile composed lifecycle (read-only; no simfile import).
export const COMPOSED_RUN_PHASES = [
  "requested",
  "prepared",
  "world_created",
  "world_started_paused",
  "world_ready",
  "organization_started",
  "organization_ready",
  "topology_verified",
  "activated",
  "tick_1",
  "running",
  "terminal",
  "world_paused",
  "world_evidence_exported",
  "organization_evidence_exported",
  "cleaned",
  "completed",
] as const;

export type ComposedRunPhase = (typeof COMPOSED_RUN_PHASES)[number];

export function composedPhaseReached(current: string | undefined, target: ComposedRunPhase): boolean {
  if (!current) return false;
  const here = COMPOSED_RUN_PHASES.indexOf(current as ComposedRunPhase);
  const goal = COMPOSED_RUN_PHASES.indexOf(target);
  return here >= 0 && goal >= 0 && here >= goal;
}