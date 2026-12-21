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

/** The live clock as the dock shows it: playing or not, busy stepping or compiling, and the worker's last acknowledged
 * tick. A paused, settled clock is the moment a What if branches from. */
export interface PlaybackNote { running: boolean; busy: boolean; tick: number | undefined }
type PlaybackListener = (note: PlaybackNote) => void;
const playbacks = new Map<string, PlaybackNote>();
const playbackListeners = new Map<string, Set<PlaybackListener>>();

export function publishPlayback(projectId: string, note: PlaybackNote): void {
  const was = playbacks.get(projectId);
  if (was && was.running === note.running && was.busy === note.busy && was.tick === note.tick) return;
  playbacks.set(projectId, note);
  for (const listener of playbackListeners.get(projectId) ?? []) listener(note);
}

/** Hears the clock's state, the newest at once. */
export function subscribePlayback(projectId: string, listener: PlaybackListener): () => void {
  let set = playbackListeners.get(projectId);
  if (!set) playbackListeners.set(projectId, (set = new Set()));
  set.add(listener);
  const note = playbacks.get(projectId);
  if (note) listener(note);
  return () => { set.delete(listener); if (!set.size) playbackListeners.delete(projectId); };
}
