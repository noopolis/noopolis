import { describe, expect, it } from "vitest";
import type { ChatMessage } from "@noopolis/model";
import { chatRows } from "./chat-rows.ts";

const said = (id: number, room: string, agent: string, text: string): ChatMessage => ({ id, room, agent, text, tick: id });
const log = [
  said(1, "place-desks", "brass", "Conference at half past."),
  said(2, "place-desks", "spike", "Which lead?"),
  said(3, "net-wire", "klaxon", "Bridge story is confirmed."),
  said(4, "place-desks", "brass", "The bridge, then."),
  said(5, "net-wire", "morgue", "Sources attached."),
];

describe("the chat window's list", () => {
  it("lists every message in the order the rooms took them, newest last", () => {
    const messages = chatRows(log).flatMap((row) => (row.kind === "message" ? [row.message.id] : []));
    expect(messages).toEqual(log.map((message) => message.id));
  });

  it("heads each run of messages with its room, so talk in several rooms reads grouped", () => {
    expect(chatRows(log).map((row) => (row.kind === "room" ? "#" + row.room : row.message.id))).toEqual(
      ["#place-desks", 1, 2, "#net-wire", 3, "#place-desks", 4, "#net-wire", 5]);
  });

  it("lists one room alone under a single heading, and only the newest when there are too many", () => {
    expect(chatRows(log, "place-desks").map((row) => (row.kind === "room" ? "#" + row.room : row.message.id))).toEqual(["#place-desks", 1, 2, 4]);
    expect(chatRows(log, undefined, 2).flatMap((row) => (row.kind === "message" ? [row.message.id] : []))).toEqual([4, 5]);
  });
});
