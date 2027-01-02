// People who decide for themselves finish their thought on a step before the world takes the next one, as on the command
// line. So the same run comes out on a slow computer and on a fast one. Nothing here waits for a model.
interface Gate { id: number; thought: number; go?: (() => void) | undefined }
const gates = new Map<string, Gate>();
let count = 0;

/** A run of people who decide for themselves begins: the next step waits for their first thought. The id goes to the
 * minds and back, so a late word of an earlier run opens nothing. */
export function closeGate(projectId: string): number {
  gates.set(projectId, { id: ++count, thought: -1 });
  return count;
}
/** Whether the world waits for the thoughts of this project's people. */
export const gated = (projectId: string): boolean => gates.has(projectId);
/** The same people start again; undefined when the world waits for nobody. */
export const closeGateAgain = (projectId: string): number | undefined => gated(projectId) ? closeGate(projectId) : undefined;
/** No such run any more: a step that waited goes on. */
export function openGate(projectId: string): void {
  const go = gates.get(projectId)?.go;
  gates.delete(projectId);
  go?.();
}
/** Everybody has thought on `tick`; Infinity when the run failed and nobody will think again. */
export function notePace(projectId: string, { gate: id, tick }: { gate?: number; tick?: number }): void {
  const gate = gates.get(projectId);
  if (gate?.id !== id || !gate) return;
  gate.thought = Math.max(gate.thought, tick ?? -1);
  const { go } = gate;
  gate.go = undefined;
  go?.();
}
/** Whether the world may leave `tick` now. If not, `go` runs once after the next thought; only the last one asked waits. */
export function thoughtThrough(projectId: string, tick: number, go: () => void): boolean {
  const gate = gates.get(projectId);
  if (!gate || gate.thought >= tick) return true;
  gate.go = go;
  return false;
}
