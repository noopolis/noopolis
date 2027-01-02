// The minds' worker for people who decide for themselves. The page starts it only when that is on, so that no other
// page loads their sheets, tables and decisions (mind-session-worker.ts).
import { ownChoiceParts } from "./own-choice-parts.ts";
import { handleSociety, withOwnChoice } from "./society-worker.ts";

withOwnChoice(ownChoiceParts);
const post = (message: object): void => self.postMessage(message);
self.onmessage = (event: MessageEvent<unknown>) => { handleSociety(event.data, post, event.ports); };
