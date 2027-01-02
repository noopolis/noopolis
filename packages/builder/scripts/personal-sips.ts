import type { OpenCup } from "./society-cup.ts";
import type { HomeTask } from "./society-task-state.ts";
import { hash } from "./society-bodies.ts";

/** A sip takes a little attention. Sample only once per remaining portion and
 * kind of work, independent of how often the world asks. */
export function sipGap(key:string,cup:OpenCup,task:HomeTask|undefined,diligence:number) {
  const work=task?.action ?? "free";
  const draw=hash([key,cup.at,cup.label,cup.left,work].join("/"))/4294967296;
  const occupied=!task ? 0 : ["rest","watch","look outside"].includes(work) ? 6
    : work==="eat" ? 11 : 18+32*diligence;
  const cooling=15*cup.left/cup.total;
  return Math.max(15,Math.round(8+cooling+occupied+(15+occupied*.6)*draw*2));
}
