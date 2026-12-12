import { describe, expect, it } from "vitest";
import type { AgoraCard } from "@noopolis/model";
import { cardLightAt } from "./card-paint.ts";
import { cardPicture } from "./moltnet-card.ts";

const card = (scene: AgoraCard["scene"], minute: number, seed = 0x5a3c9e1): AgoraCard => ({ scene, minute, seed });
const mean = (data: Uint8Array): number => { let sum = 0; for (let i = 0; i < data.length; i += 4) sum += data[i]! + data[i + 1]! + data[i + 2]!; return sum / (data.length / 4) / 3; };
const colours = (data: Uint8Array): number => new Set(Array.from({ length: data.length / 4 }, (_, i) => (data[i * 4]! << 16) | (data[i * 4 + 1]! << 8) | data[i * 4 + 2]!)).size;

describe("Agora cards", () => {
  it("paints the same card the same, at the size asked", () => {
    const a = cardPicture(card("street", 600), 64), b = cardPicture({ ...card("street", 600) }, 64);
    expect(a.width).toBe(64);
    expect(a.data.length).toBe(64 * 64 * 4);
    expect(Buffer.from(b.data).equals(Buffer.from(a.data))).toBe(true);
  });

  it("lights a card with the world's sky: dark at night, warm windows, bright by day", () => {
    expect(cardLightAt(21 * 60).glow).toBeGreaterThan(0.9);
    expect(cardLightAt(13 * 60).glow).toBe(0);
    const noon = cardPicture(card("water", 13 * 60), 48), night = cardPicture(card("water", 21 * 60), 48);
    expect(mean(noon.data)).toBeGreaterThan(mean(night.data) + 40);
  });

  // The cards were flat blocks of a few colours; a painted scene has shading, gradients and soft edges.
  it("paints shaded scenes, not a few flat blocks", () => {
    for (const scene of ["street", "cafe", "park", "water", "home", "food", "sky", "work"] as const) {
      expect(colours(cardPicture(card(scene, 17 * 60 + 50), 96).data)).toBeGreaterThan(60);
    }
  });
});
