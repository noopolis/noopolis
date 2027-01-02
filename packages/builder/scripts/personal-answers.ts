// What one person answers to a line that they heard, and what they can hand over.
import { packageLabel, requiresBothHands } from "@noopolis/model";
import { supportedOffers } from "./society-offers.ts";
import { isGroceryItem } from "./society-home-rooms.ts";
import { cannotGive, handsFull } from "./society-carrying.ts";
import { gestureTargets } from "./society-gesture.ts";
import { subjectAnswer } from "./personal-subjects.ts";
import type { Needs, Option, PersonalFacts, Speech } from "./personal-types.ts";
import type { World } from "./society-world.ts";

/** Whether I hold this thing, have it free and can reach that person. */
export const giver = (world: World, id: string, menu: ReturnType<World["targets"]>, handle: (who: string) => string) => (item: string, to: string) => {
  const me = world.of(id), owned = me.items.find(x => x.kind !== "money" && packageLabel(x) === item), task = world.activeTasks.get(id);
  if (!owned || cannotGive(me, owned, 1, true) || task && (task.toolId === owned.id || task.materialId === owned.id
    || requiresBothHands(task.prop, task.action))) return false;
  return !!menu.fields["hand.item"]?.includes(item) && !!(menu.dependent?.["hand.to"]?.options[item] ?? menu.fields["hand.to"])?.includes(handle(to));
};
interface Answering {
  world: World; id: string; question: string; destination: string | undefined; needs: Needs; likesBooks: boolean; departing: boolean; conversing: boolean;
  ingredient: (taskId?: string) => string | undefined;
  handle: (who: string) => string;
  canGive: (item: string, to: string) => boolean;
  add: (o: Option) => void;
  speak: (s: Speech, basis?: Option["basis"]) => unknown;
}
export function answerCue({ topic, speaker: listener, source, request }: NonNullable<PersonalFacts["cue"]>, c: Answering) {
  const { world, id, needs, handle } = c;
  if (topic === "request") {
    if (!request || c.departing || !c.canGive(request, listener)) { c.speak({ act: "decline", listener, topic, source }); return; }
    if (c.conversing) c.add({ verb: "hand", params: { item: request, to: handle(listener) }, goal: "give", drive: "duty", finish: true, basis: "request", target: listener });
    c.speak({ act: "offer", listener, topic, source, fact: request }, "request");
    return;
  }
  const fact = topic === "work" && c.conversing ? subjectAnswer(c.question, world, id, listener, c.destination, c.ingredient(world.activeTasks.get(id)?.taskId), c.likesBooks)
    : topic === "payment" && world.shopFloor(world.placeOf(id))?.baskets.get(id)?.length ? "ready"
    : topic === "food" && needs.hunger > .4 ? /^What (?:sounds good|do you feel like eating)/i.test(c.question) ? "snack" : "hungry" : topic === "wellbeing" && needs.tiredness > .55 ? "tired" : undefined;
  if (c.conversing && (topic === "hello" || topic === "leaving" || fact === "Sure." || fact === "I like it so far.") && gestureTargets(world, id).includes(handle(listener)))
    c.add({ verb: "use", params: { thing: handle(listener), action: "nod" }, goal: "acknowledge", drive: "company", finish: true, target: listener });
  c.speak({ act: "answer", listener, topic, source, ...(fact && { fact }) });
}

/** Something actually held out to me can interrupt ordinary work. The take
 * verb still tests reach and hands again before anything changes owner. */
export function reachableOffers(w:World,id:string,working:boolean) {
  const me=w.of(id);
  if (!w.offers.length || working && !w.changes.delivery) return [];
  const task=w.activeTasks.get(id);
  if (working && task && (task.room==="bathroom" || /^(cook|tend|pour|cut|sleep)/.test(task.action))) return [];
  return supportedOffers(w.offers,w.state).filter(o=>o.to===id && w.nextTo(id,o.from)
    && o.item.kind!=="money" && !handsFull(me,o.item) && (!working || isGroceryItem(o.item))
    && (!w.changes.delivery || !o.item.delivery || o.item.delivery.agent===id));
}
