// One worker for a society's minds: each agent's mind as its profile sets it, woken while the session plays
// (society-worker.ts). The city clock runs on while a mind thinks unless the session waits for agents.
import { handleSociety } from "./society-worker.ts";

const post = (message: object): void => self.postMessage(message);
self.onmessage = (event: MessageEvent<unknown>) => { handleSociety(event.data, post, event.ports); };
