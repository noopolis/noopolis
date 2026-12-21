import { placeRoom } from "@noopolis/model";
import { describe, expect, it } from "vitest";
import { chatMessages, noteMessage, onChat } from "./org-chat.ts";
import { setReplayTick } from "./replay-tick.ts";

const texts = (projectId: string): string[] => chatMessages(projectId).map((message) => message.text);

describe("the run's chat", () => {
  it("shows every message live and, scrubbed back, only those said up to the moment shown", () => {
    for (const [tick, text] of [[10, "Morning."], [20, "Pitches at noon."], [30, "Page one is set."]] as const)
      noteMessage("press", { room: placeRoom("paper"), agent: "ada", text, tick });
    expect(texts("press")).toEqual(["Morning.", "Pitches at noon.", "Page one is set."]);
    setReplayTick("press", 20);
    expect(texts("press")).toEqual(["Morning.", "Pitches at noon."]);
    setReplayTick("press", 5);
    expect(texts("press")).toEqual([]);
    setReplayTick("press", undefined);
    expect(texts("press")).toHaveLength(3);
  });

  it("drops what came after a moment the run goes on from again", () => {
    for (const [tick, text] of [[10, "One."], [20, "Two."], [30, "Three."]] as const) noteMessage("again", { room: placeRoom("desk"), agent: "bo", text, tick });
    noteMessage("again", { room: placeRoom("desk"), agent: "bo", text: "Two, again.", tick: 20 });
    expect(texts("again")).toEqual(["One.", "Two.", "Two, again."]);
  });

  it("files a common room's talk under its group and tells listeners of each message", () => {
    const heard: string[] = [];
    const stop = onChat((projectId) => heard.push(projectId));
    noteMessage("common", { room: placeRoom("paper/common"), agent: "cy", text: "Conference!", tick: 1 });
    stop();
    expect(chatMessages("common")[0]?.room).toBe(placeRoom("paper"));
    expect(heard).toEqual(["common"]);
  });
});
