// The session record worker's entry: the live world worker sends it each settled frame over a channel, and it keeps
// each tick's line deflated (session-recording.ts) and reads them back for the page's replay.
import { attachRecordingPort, type RecordingPort, type RecordingRequest } from "./session-recording.ts";

const port: RecordingPort = { onmessage: null, postMessage: (reply) => globalThis.postMessage(reply) };
globalThis.addEventListener("message", (event: MessageEvent<RecordingRequest>) => port.onmessage?.({ data: event.data }));
attachRecordingPort(port);
