// Which groups have a chat window: any place people talk in, an organization, a team, a household or a room, but not
// the society itself or a circle of neighbours, which hold places rather than being one.
import type { Society, Team } from "@noopolis/model";

/** Whether `team` has a chat window to open. */
export const hasChat = (s: Society, team: Team | null | undefined): team is Team =>
  !!team && team.id !== s.rootGroupId && team.groupType !== "Circle";

/** The group the world's Chat control opens: the chosen group when it has a chat, else the open place's. */
export function chatPlace(s: Society, selected: string | null | undefined, focus: string | null | undefined): Team | null {
  const team = (id: string | null | undefined): Team | undefined => (id ? s.teams.find((t) => t.id === id) : undefined);
  const chosen = team(selected);
  if (hasChat(s, chosen)) return chosen;
  const open = team(focus);
  return hasChat(s, open) ? open : null;
}
