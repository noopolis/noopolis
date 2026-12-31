import { networkName, reachableNetworks, type NetworkSpec } from "@noopolis/model";
import type { DecisionTargets, DecisionTool } from "./chat-decision.ts";
import { hasPhone } from "./society-phone.ts";
import type { World } from "./society-world.ts";

/** People in sight and voices the speaker recognized here. A reply stays
 * possible when someone steps out of sight. Avoid using a person's new
 * location to remove a voice the speaker remembers. */
function conversation(world: World, id: string) {
  const place = world.placeOf(id), now = world.seconds();
  const visible = new Set(place ? [] : world.passingNear(id).filter(p => !world.sleeping(p.id)).map(p => p.id));
  const voices = new Set<string>();
  for (const line of world.of(id).heard) {
    if (!place || line.place !== place.id || !line.read || !line.speaker || line.band === "gist" || line.untilSec === undefined) continue;
    if (line.untilSec <= now && now - line.untilSec <= 60) voices.add(line.speaker);
  }
  const names = new Map<string, string | null>();
  for (const [peer] of world.handles) {
    if (peer === id) continue;
    if (world.inSight(id, peer)) visible.add(peer);
    if (!voices.size) continue;
    const name = world.nameOf(peer);
    if (voices.has(name)) names.set(name, names.has(name) ? null : peer);
  }
  for (const peer of names.values()) if (peer) visible.add(peer);
  return [...visible].flatMap(peer => {
    const handle = world.handles.get(peer);
    return handle ? ["@" + handle] : [];
  });
}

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
  return { ...base, conversation: conversation(world, id), fields: { ...base.fields, "say.on": channels, "read.from": ["here", "signs", ...channels] } };
}

/** One world verb, distinct argument shapes. An unaddressed
 * message must never fall through to posting or speaking aloud. */
export function channelChoices(tool: DecisionTool, channels?: readonly string[], nearby?: readonly string[]): DecisionTool[] {
  if (tool.name !== "say" || !channels) return [tool];
  const text = tool.fields.find(f => f.name === "text"), to = tool.fields.find(f => f.name === "to");
  const on = tool.fields.find(f => f.name === "on");
  if (!text || !on?.optional || !tool.fields.every(f => ["text", "to", "volume", "on"].includes(f.name))) return [tool];
  const volume = tool.fields.find(f => f.name === "volume");
  const local = nearby && to?.optional ? to.options?.filter(contact => nearby.includes(contact)) ?? [] : undefined;
  const fields = tool.fields.filter(f => f !== on && (f !== to || local?.length !== 0)).map(f => {
    if (f === to && local) return { ...f, options: local };
    return f === volume && !f.options ? { ...f, options: ["normal", "whisper", "shout"] } : f;
  });
  const options: DecisionTool[] = [{ name: "say", fields, description: local?.length === 0
    ? "Speak aloud here. No particular listener. Volume may be normal, whisper or shout."
    : "Speak aloud here. For one listener use to. For the room omit it. Volume may be normal, whisper or shout." }];
  if (to?.options?.length && channels.includes("phone")) options.push({
    name: "say", fields: [{ name: "on", options: ["phone"] }, { ...to, optional: false }, text],
    description: "Send a private text to one contact, even elsewhere. Use on='phone' and to='@name'. Words only.",
  });
  const networks = channels.filter(n => n !== "phone");
  if (networks.length) options.push({
    name: "say", fields: [{ name: "on", options: networks }, text],
    description: "Post for the network to read. Set on to " + networks.join(" or ") + ".",
  });
  const others = local && to?.options?.filter(contact => !local.includes(contact));
  if (others?.length && volume && (!volume.options || volume.options.includes("shout"))) options.push({
    name: "say", fields: [{ name: "volume", options: ["shout"] }, { name: "to", options: others }, text],
    description: "Call out loud to someone out of sight. They may not hear you. The sound carries only within earshot.",
  });
  return options;
}
