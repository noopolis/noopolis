// Whether the people of a simulation decide for themselves, each from what they know, or follow the world's routine.
type OwnChoiceProject = { liveSession?: Record<string, unknown> | undefined };

export const ownChoice = (project: OwnChoiceProject | null | undefined): boolean => project?.liveSession?.["ownChoice"] === true;

export function setOwnChoice(project: OwnChoiceProject, on: boolean): void {
  project.liveSession = { ...project.liveSession, ownChoice: true };
  if (!on) delete project.liveSession["ownChoice"];
}
