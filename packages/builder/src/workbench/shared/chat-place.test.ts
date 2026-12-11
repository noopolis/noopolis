import { expect, it } from "vitest";
import { teamFields, type Society } from "@noopolis/model";
import { gridSociety } from "../../simulation/cities/index.ts";
import { chatPlace, hasChat } from "./chat-place.ts";

const society = (): Society => {
  const s = gridSociety(2);
  const team = (id: string, groupType: string, parentId: string): Society["teams"][number] => ({ ...teamFields(id, id), groupType, parentId });
  s.teams.push(team("quarter", "Circle", s.rootGroupId ?? ""), team("paper", "Organization", "quarter"), team("desks", "Team", "paper"),
    team("flat", "Household", "quarter"));
  return s;
};

it("opens the chat of the chosen place, else the open interior's, never the society's or a circle's", () => {
  const s = society(), root = s.rootGroupId ?? "";
  const has = (id: string): boolean => hasChat(s, s.teams.find((t) => t.id === id));
  expect([root, "quarter", "paper", "desks", "flat"].filter(has)).toEqual(["paper", "desks", "flat"]);
  expect(chatPlace(s, "desks", "paper", root)?.id).toBe("desks");
  expect(chatPlace(s, "brass", "paper", root)?.id).toBe("paper");
  expect(chatPlace(s, null, "", "quarter")).toBeNull();
});
