import { checkpoint } from "./personal-checkpoint.ts";
// The small things a body does inside a longer act. They belong to the act, to the own habits and to how tired this person is.
import type { HomeTask } from "./society-task-state.ts";

const acts: readonly [RegExp, readonly string[]][] = [
  [/^(?:read\b|leaf )/, ["turn a page", "turn a page", "look up from the page", "shift in the seat"]],
  [/^watch$/, ["shift in the seat", "stretch the legs", "reach for the remote", "lean forward"]],
  [/phone/, ["look up from the screen", "put the phone down and pick it up again", "shift in the seat"]],
  [/laptop|^write/, ["lean back", "read it over", "rub the eyes", "roll the shoulders"]],
  [/draw|sketch|sew|hem|cut|knit|puzzle/, ["look it over", "flex the fingers", "bend closer"]],
  [/^cook|stove/, ["stir the pot", "lift the lid", "wipe the hands"]],
  [/^eat$/, ["wipe the mouth", "put the fork down for a moment", "look into the distance"]],
  [/window|outside|smoke/, ["lean on the frame", "look down the street"]],
  [/tidy|clear|wash up|bed$|clean|wipe/, ["pick something up", "straighten the back", "look around the room"]],
  [/play|practice/, ["start over", "laugh to oneself", "pause for a moment"]],
  [/^(?:rest|lie down|sit|stretch|take a breather|keep|listen)/, ["close the eyes for a moment", "stretch the legs", "breathe out slowly", "shift in the seat"]],
];
const any = ["shift the weight", "stop for a moment", "scratch the head"];

export function asides(draw: (key: string) => number) {
  const pace = 55 + 130 * draw("aside pace");
  let task: string | undefined, next = 0, n = 0;
  /** What this body does now, or nothing. `near` are people in sight. `to` is set when it is meant for one of them. */
  return (now: number, work: HomeTask | undefined, tired: number, near: readonly { id: string; name: string }[]): { action: string; to?: string } | undefined => {
    if (!work || work.durationSec < 60) { task = undefined; return; }
    const wait = () => Math.round(pace * (.35 + 1.3 * draw("aside/" + ++n)));
    if (task !== work.taskId) { task = work.taskId; next = now + wait(); return; }
    if (now < next || now > work.startedSec + work.durationSec - 8) return;
    next = now + wait();
    const roll = draw("aside act/" + n), list = acts.find(([re]) => re.test(work.action))?.[1] ?? any;
    if (roll < .25 * (tired - .35)) return { action: roll < .1 * (tired - .35) ? "rub the eyes" : "yawn" };
    const other = roll > .84 ? near[Math.floor(draw("aside who/" + n) * near.length)] : undefined;
    if (other) return { action: "glance at " + other.name, to: other.id };
    const action = [...list].sort((a, b) => draw("aside taste/" + b) * (.4 + draw(n + b)) - draw("aside taste/" + a) * (.4 + draw(n + a)))[0]!;
    return { action };
  };
}

// From rule 43. Some small acts are part of the work itself and come again and again. The rest are own habits.
const parts: readonly [work: RegExp, action: string, everySec: number][] = [[/^(?:read\b|leaf )/, "turn a page", 90], [/^cook|stove/, "stir the pot", 60]];
const habits = ["scratch the head", "roll the shoulders", "rub the eyes", "flex the fingers", "look into the distance", "stop for a moment", "stretch the legs"];
/** Everybody has a few small acts of their own for each kind of work. The time between two is irregular, often long, and the same one stays away for a good while. */
export function ownAsides(draw: (key: string) => number) {
  const pace = 110 + 190 * draw("aside pace"), last = new Map<string, number>();
  const favourites = (list: readonly string[], most: number, kind: string) => [...new Set(list)].sort((a, b) => draw(kind + b) - draw(kind + a)).slice(0, most);
  const mine = favourites(habits, 2, "aside habit/");
  let task: string | undefined, next: number | undefined, page = 0, n = 0;
  const notice: ReturnType<typeof asides> = (now, work, tired, near) => {
    if (!work || work.durationSec < 60) { task = undefined; return; }
    const roll = (key: string) => draw("aside " + key + "/" + n), part = parts.find(([re]) => re.test(work.action));
    const wait = () => { n++; return Math.round(pace * (.4 + 5.5 * roll("gap") ** 3)); };
    const turn = () => { n++; return part ? Math.round(part[2] * (.6 + .6 * draw("aside part")) * (.7 + .6 * roll("part"))) : Infinity; };
    next ??= now + wait();
    if (task !== work.taskId) { task = work.taskId; page = now + turn(); next = Math.max(next, now + 20); return; }
    if (now > work.startedSec + work.durationSec - 8) return;
    if (part && now >= page) { page = now + turn(); return { action: part[1] }; }
    if (now < next) return;
    next = now + wait();
    const rested = (action: string) => now - (last.get(action) ?? -Infinity) > 60 * (18 + 24 * draw("aside rest/" + action));
    const done = (action: string, to?: string) => { if (!rested(action)) return; last.set(action, now); return { action, ...(to && { to }) }; };
    if (roll("tired") < .5 * (tired - .35)) return done("yawn");
    const other = roll("other") < .25 ? near[Math.floor(roll("who") * near.length)] : undefined;
    if (other) return done("glance at " + other.name, other.id);
    const own = acts.find(([re]) => re.test(work.action))?.[1] ?? any, open = [...new Set([...favourites(own.filter(a => a !== part?.[1]), 2, "aside own/"), ...mine])].filter(rested);
    const action = open[Math.floor(roll("act") * open.length)];
    return action ? done(action) : undefined;
  };
  return Object.assign(notice,{clock:checkpoint({last},()=>({task,next,page,n}),state=>{
    ({task,next,page,n}=state);
    if(task) task="before/"+task;
  })});
}
