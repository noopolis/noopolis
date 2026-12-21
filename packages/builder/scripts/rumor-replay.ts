// A separate entry point so a malformed replay command can never start a live recording or a batch.
import path from "node:path";
import { parseArgs } from "node:util";
import { replayRecording, simfileCli } from "./rumor-batch.ts";

const { values } = parseArgs({ options: { recording: { type: "string" }, out: { type: "string" }, simfile: { type: "string" } } });
if (!values.recording || !values.out) throw new Error("Use --recording=<file> --out=<fresh directory>.");
await replayRecording(values.recording, path.resolve(values.out), simfileCli(values.simfile));
