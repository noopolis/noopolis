// The Berlin newsroom with a Building chat message for Foreman at the start, which Foreman then posts twice: to the
// daily network's newsroom room, which accepts it, and to a room the network does not have, which denies it.
import { readFileSync } from "node:fs";
import { validateSociety, type Society } from "@noopolis/model";
import { registryDocument } from "../catalog/index.ts";

export const REPOST_TEXT = "Review test: chalk triangle.";
export function repostNewsroom(): Society {
  const text = REPOST_TEXT, town = registryDocument("society/scene-clank-and-slop");
  // The press shift design's daily network, with its newsroom room open to the newsroom's own team.
  const press = (JSON.parse(readFileSync(new URL("../catalog/press-shift.design.json", import.meta.url), "utf8")) as { society: Society }).society;
  town.liveSession = { ...town.liveSession, transmissions: [{ id: "review-chat", channel: "chat", at: "09:15", text, sender: "Building board", building: "home-foreman" }] } as Society["liveSession"];
  const [daily, ...others] = structuredClone(press.networks ?? []);
  const [room, ...rooms] = daily?.rooms ?? [];
  if (!daily || !room) throw Error("The press shift design has no daily newsroom room.");
  town.networks = [{ ...daily, rooms: [{ ...room, members: ["friedrichstadt"] }, ...rooms] }, ...others];
  town.liveDecisions = ["newsroom", "unavailable"].map((target, index) => ({ id: "repost-" + target, agent: "foreman", tick: 4 + index,
    choices: [{ weight: 1, action: { type: "say", text, room: target, network: "daily" } }] })) as Society["liveDecisions"];
  return validateSociety(town);
}
