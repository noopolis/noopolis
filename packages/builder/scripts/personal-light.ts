import type { HomeTask } from "./society-task-state.ts";
import type { Option } from "./personal-types.ts";

/** Long acts that leave the head free. Anything real may end them. */
const LIGHT: ReadonlySet<string> = new Set(["read", "watch", "look outside", "rest", "lie down"]);
export const atEase = (task: HomeTask | undefined) => !!task && (!!task.easy || LIGHT.has(task.action));
export const isLight = (o: Option) => !!o.session?.easy || o.goal.startsWith("free/") || LIGHT.has(o.goal);
