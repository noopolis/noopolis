import { networkName, reachableNetworks, type NetworkSpec } from "@noopolis/model";
import type { DecisionTargets, DecisionTool } from "./chat-decision.ts";
import { hasPhone } from "./society-phone.ts";
import type { World } from "./society-world.ts";

/** Only the speaker's own access. An address is no guarantee of a
 * person's presence, device, readiness, or ability to hear. */
export function channelTargets(world: World, id: string, networks: readonly NetworkSpec[]): DecisionTargets {
  const base = world.targets(id), place = world.placeOf(id);
  const reachable = reachableNetworks(networks, { id, items: world.of(id).items },
    place ? { place: place.id, moving: false } : { moving: true });
  const names = reachable.map(net => {
    const label = networkName(net);
    return ["phone", "here", "signs"].includes(label.trim().toLowerCase()) ? net.id : label;
  }).filter(n => n.trim() && !["phone", "here", "signs"].includes(n.trim().toLowerCase()));
  const channels = [...new Set([...(hasPhone(world, id) ? ["phone"] : []), ...names])];
  return { ...base, fields: { ...base.fields, "say.on": channels, "read.from": ["here", "signs", ...channels] } };
}

/** One world verb, three different argument shapes. An unaddressed
 * message must never fall through to posting or speaking aloud. */
export function channelChoices(tool: DecisionTool, channels?: readonly string[]): DecisionTool[] {
  if (tool.name !== "say" || !channels) return [tool];
  const text = tool.fields.find(f => f.name === "text"), to = tool.fields.find(f => f.name === "to");
  const on = tool.fields.find(f => f.name === "on");
  if (!text || !on?.optional || !tool.fields.every(f => ["text", "to", "volume", "on"].includes(f.name))) return [tool];
  const fields = tool.fields.filter(f => f.name !== "on").map(f => f.name === "volume" && !f.options
    ? { ...f, options: ["normal", "whisper", "shout"] } : f);
  const options: DecisionTool[] = [{ name: "say", fields, description: "Speak aloud here. For one listener use to. For the room omit it. Volume may be normal, whisper or shout." }];
  if (to?.options?.length && channels.includes("phone")) options.push({
    name: "say", fields: [{ name: "on", options: ["phone"] }, { ...to, optional: false }, text],
    description: "Send a private text to one contact, even elsewhere. Use on='phone' and to='@name'. Words only.",
  });
  const networks = channels.filter(n => n !== "phone");
  if (networks.length) options.push({
    name: "say", fields: [{ name: "on", options: networks }, text],
    description: "Post for the network to read. Set on to " + networks.join(" or ") + ".",
  });
  return options;
}
