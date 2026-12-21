import { describe, expect, it } from "vitest";
import { teamFields } from "../project/model.ts";
import type { Person, Society } from "../project/schema.ts";
import { ANSWERS } from "./agora-lines.ts";
import { audienceOf, squareOf } from "./agora-square.ts";
import { agoraView } from "./agora.ts";
import type { AgoraPost } from "./agora-types.ts";

const person = (id: string, teamIds: string[], mind?: Person["mind"]): Person =>
  ({ id, name: id, role: "", story: "", goal: "", instructions: "", teamIds, tools: [], ...(mind && { mind }) });
// Two districts: mara and julian share a flat in Almagro with rosa next door; tomas lives in Palermo and is mara's friend;
// ines lives in Palermo with no tie to anyone in Almagro; ada is an LLM agent in Almagro.
const city = (id = "two-squares"): Society => ({
  id, name: "City", description: "", projectType: "society",
  relations: [{ id: "r1", from: "mara", to: "tomas", type: "friend", note: "" }],
  teams: [
    { ...teamFields("almagro", "Almagro"), groupType: "Circle" }, { ...teamFields("palermo", "Palermo"), groupType: "Circle" },
    { ...teamFields("flat", "The flat", "almagro"), groupType: "Household" }, { ...teamFields("next", "Next door", "almagro"), groupType: "Household" },
    { ...teamFields("loft", "Loft", "palermo"), groupType: "Household" }, { ...teamFields("studio", "Studio", "palermo"), groupType: "Household" },
  ],
  people: [person("mara", ["flat"]), person("julian", ["flat"]), person("rosa", ["next"]), person("tomas", ["loft"]),
    person("ines", ["studio"]), person("ada", ["next"], { body: "llm" })],
});
const who = (s: Society, id: string): Person => s.people.find((p) => p.id === id)!;
const NIGHT = 23 * 60 + 59;

describe("the Agora", () => {
  it("stands each person in their home's district square", () => {
    const s = city();
    expect([squareOf(s, "mara"), squareOf(s, "rosa"), squareOf(s, "tomas")]).toEqual(["almagro", "almagro", "palermo"]);
  });

  it("shows a post to the people near its square and to those who follow its author, and counts them as its reach", () => {
    const s = city(), post: AgoraPost = { id: "p", square: "palermo", author: "tomas", text: "Market day", minute: 600, source: "test", replies: [] };
    const seen = (id: string): boolean => agoraView(s, who(s, id), NIGHT, [post]).some((p) => p.id === "p");
    expect([seen("tomas"), seen("ines"), seen("mara"), seen("julian"), seen("rosa")]).toEqual([true, true, true, false, false]);
    expect(audienceOf(s, post).map((p) => p.id).sort()).toEqual(["ines", "mara"]);
    expect(agoraView(s, who(s, "ines"), NIGHT, [post]).find((p) => p.id === "p")?.reach).toBe(2);
  });

  it("lets a view say who is near, so a square that is a place needs no phone", () => {
    const s = city(), post: AgoraPost = { id: "p", square: "palermo", author: "tomas", text: "Hear me", minute: 600, source: "test", replies: [] };
    const present = new Set(["julian"]), near = (viewer: Person): boolean => present.has(viewer.id);
    const seen = (id: string): boolean => agoraView(s, who(s, id), NIGHT, [post], near).some((p) => p.id === "p");
    expect([seen("julian"), seen("ines"), seen("mara")]).toEqual([true, false, true]);
  });

  it("gives the same square for the same seed, and another for another seed", () => {
    const posts = (s: Society): string[] => agoraView(s, who(s, "mara"), NIGHT).map((p) => `${p.id} ${p.minute} ${p.text} ${p.replies.length}`);
    expect(posts(city())).toEqual(posts(city()));
    expect(posts(city())).not.toEqual(posts(city("other-seed")));
  });

  it("shows posts and answers only once the clock reaches them", () => {
    const s = city(), mara = who(s, "mara"), all = agoraView(s, mara, NIGHT);
    const answered = all.find((p) => p.replies.length);
    expect(answered).toBeDefined();
    const before = agoraView(s, mara, answered!.replies[0]!.minute - 1).find((p) => p.id === answered!.id);
    expect(before?.replies ?? []).toHaveLength(0);
    for (const minute of [8 * 60, 13 * 60]) expect(agoraView(s, mara, minute).every((p) => p.minute <= minute)).toBe(true);
  });

  it("has answers only from mechanical people who can see the post, in words that fit its picture", () => {
    const s = city();
    for (const viewer of s.people) for (const post of agoraView(s, viewer, NIGHT)) {
      const audience = new Set(audienceOf(s, post).map((p) => p.id));
      for (const reply of post.replies) {
        expect(audience.has(reply.author) && reply.author !== "ada").toBe(true);
        if (post.source === "seeded") expect(ANSWERS[post.card!.scene]).toContain(reply.text);
      }
    }
  });

  it("seeds nothing in an LLM agent's name", () => {
    const s = city();
    expect(s.people.flatMap((p) => agoraView(s, p, NIGHT)).some((p) => p.author === "ada")).toBe(false);
  });
});
