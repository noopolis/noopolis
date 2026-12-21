// Which groups have a chat window: any place people talk in, an organization, a team, a household or a room, but not
// the society itself or a circle of neighbours, which hold places rather than being one.
import type { Society, Team } from "@noopolis/model";

/** Whether `team` has a chat window to open. */
export const hasChat = (s: Society, team: Team | null | undefined): team is Team =>
  !!team && team.id !== s.rootGroupId && team.groupType !== "Circle";

/** The group the world's Chat control opens: the first of `ids` (the chosen group, the place whose interior is open,
 * the group in focus) that has a chat. */
export function chatPlace(s: Society, ...ids: readonly (string | null | undefined)[]): Team | null {
  for (const id of ids) {
    const team = id ? s.teams.find((t) => t.id === id) : undefined;
    if (hasChat(s, team)) return team;
  }
  return null;
}
