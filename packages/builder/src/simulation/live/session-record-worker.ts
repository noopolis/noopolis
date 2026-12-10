// The session record worker's entry: the live dock hands it each tick's line, and it keeps them deflated
// (session-recording.ts), so recording costs the page one string per tick and no compression.
import { attachRecordingPort, type RecordingPort, type RecordingRequest } from "./session-recording.ts";

const port: RecordingPort = { onmessage: null, postMessage: (reply) => globalThis.postMessage(reply) };
globalThis.addEventListener("message", (event: MessageEvent<RecordingRequest>) => port.onmessage?.({ data: event.data }));
attachRecordingPort(port);
