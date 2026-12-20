// The frame the playback hands the world view, kept so a second view (a Systems camera) can draw the same world.
// A subscriber gets the newest frame at once, so a paused world still has a first frame. Only the newest frame of a
// project is held, by reference. A subscriber that leaves hears nothing more.
export interface ViewFrameNote { frame: object; animate: boolean | undefined }
type Listener = (note: ViewFrameNote | null) => void;

const latest = new Map<string, ViewFrameNote>();
const listeners = new Map<string, Set<Listener>>();

export function publishViewFrame(projectId: string, frame: object | null, animate?: boolean): void {
  const note = frame ? { frame, animate } : null;
  if (note) latest.set(projectId, note); else latest.delete(projectId);
  for (const listener of listeners.get(projectId) ?? []) listener(note);
}

export function subscribeViewFrames(projectId: string, listener: Listener): () => void {
  let set = listeners.get(projectId);
  if (!set) listeners.set(projectId, (set = new Set()));
  set.add(listener);
  const note = latest.get(projectId);
  if (note) listener(note);
  return () => { set.delete(listener); if (!set.size) listeners.delete(projectId); };
}

/** How many subscribers a project has: the proof that a closed or denied feed holds none. */
export const viewFrameListeners = (projectId: string): number => listeners.get(projectId)?.size ?? 0;
