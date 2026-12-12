// The pictures people post on Moltnet, painted from a few blocks of colour like the home's screens (home-pictures.ts):
// a street, a café, a park, the water, a room, a plate, the sky, a desk or a meme, lit for the minute they were taken.
// Never a photo and never a real person. The same card paints the same at any size, so the phone in a hand and the
// sidebar show one picture.
import type { CardScene, MoltnetCard } from "@noopolis/model";
import { paintRects, type Picture, type PaintRect } from "./home-pictures.ts";

// Cards are laid out on a 24 by 24 grid.
export const CARD_GRID = 24;

const SKY = { day: "#7fb6e0", dusk: "#e59a6b", night: "#1d2846" } as const;
/** The light a card was taken in: day, dusk or night. */
export const cardLight = (minute: number): keyof typeof SKY => {
  const m = ((minute % 1440) + 1440) % 1440;
  return m >= 7 * 60 + 30 && m < 18 * 60 + 30 ? "day" : m >= 6 * 60 && m < 20 * 60 ? "dusk" : "night";
};
const FACADES = ["#c9875a", "#a8573f", "#d9c3a0", "#7d5a4a", "#e3b06a", "#8e9aa6"] as const;
const PLATES = ["#c98a4b", "#d9483b", "#7da05a", "#e8c25a"] as const;
const tint = <T>(list: readonly T[], seed: number, k: number): T => list[(seed >>> (k * 3)) % list.length]!;

/** The blocks of one card on the 24 grid, back to front. */
export function cardRects({ scene, minute, seed }: MoltnetCard): PaintRect[] {
  const sky = SKY[cardLight(minute)], lit = sky === SKY.night ? "#ffd36b" : "#2c3440";
  const front = (k: number): string => tint(FACADES, seed, k);
  const scenes: Record<CardScene, () => PaintRect[]> = {
    street: () => [[0, 0, 24, 24, sky], [0, 6, 8, 14, front(0)], [8, 3, 8, 17, front(1)], [16, 7, 8, 13, front(2)],
      [2, 9, 2, 2, lit], [5, 9, 2, 2, lit], [10, 6, 2, 2, lit], [13, 10, 2, 2, lit], [18, 10, 2, 2, lit], [0, 20, 24, 4, "#4a4f57"], [3, 21, 4, 1, "#e9e4d8"]],
    cafe: () => [[0, 0, 24, 24, "#6b4a3a"], [0, 0, 24, 9, sky], [0, 8, 24, 1, "#3d2b22"], [3, 15, 18, 2, "#d9c3a0"], [10, 17, 4, 7, "#3d2b22"],
      [6, 11, 4, 4, "#f2efe9"], [7, 12, 2, 2, "#5a3825"], [14, 12, 3, 3, tint(PLATES, seed, 1)]],
    park: () => [[0, 0, 24, 24, sky], [0, 15, 24, 9, "#5f9a4f"], [3, 6, 7, 7, "#3f7d3a"], [6, 12, 2, 5, "#6b4a32"],
      [14, 4, 8, 9, "#4f8d42"], [17, 12, 2, 5, "#6b4a32"], [9, 18, 8, 1, "#7d5a3c"], [9, 19, 1, 2, "#5a3f2b"], [16, 19, 1, 2, "#5a3f2b"]],
    water: () => [[0, 0, 24, 24, sky], [0, 5, 6, 11, front(0)], [6, 3, 6, 13, front(1)], [12, 6, 6, 10, front(2)], [18, 4, 6, 12, front(3)],
      [0, 16, 24, 8, "#2f5f78"], [2, 18, 5, 1, "#6fa3bd"], [12, 20, 6, 1, "#6fa3bd"], [8, 14, 10, 2, "#5a3f2b"]],
    home: () => [[0, 0, 24, 24, "#d9cbb0"], [5, 3, 10, 10, "#f2efe9"], [6, 4, 8, 8, sky], [9, 4, 1, 8, "#f2efe9"], [0, 18, 24, 6, "#8a6a4a"],
      [17, 11, 4, 7, "#b5773f"], [16, 6, 6, 6, "#4f8d42"], [2, 14, 6, 4, tint(FACADES, seed, 2)]],
    food: () => [[0, 0, 24, 24, "#8a6a4a"], [3, 3, 18, 18, "#f1ede4"], [5, 5, 14, 14, "#e8e1d4"], [7, 8, 6, 5, tint(PLATES, seed, 0)],
      [12, 10, 5, 5, tint(PLATES, seed, 1)], [8, 14, 4, 3, tint(PLATES, seed, 2)]],
    sky: () => [[0, 0, 24, 24, sky], [0, 10, 24, 4, sky === SKY.night ? "#2c3866" : "#f0b27a"], [17, 4, 3, 3, sky === SKY.night ? "#f2f6fa" : "#ffe27a"],
      [0, 17, 5, 7, "#1b1e22"], [5, 15, 4, 9, "#1b1e22"], [9, 18, 7, 6, "#1b1e22"], [16, 14, 3, 10, "#1b1e22"], [19, 17, 5, 7, "#1b1e22"]],
    work: () => [[0, 0, 24, 24, "#9aa3ad"], [0, 15, 24, 9, "#7d5a3c"], [5, 4, 14, 10, "#1b1e22"], [6, 5, 12, 8, tint(["#5aa4e6", "#6fbf5f", "#e8a87c"], seed, 0)],
      [11, 14, 2, 2, "#1b1e22"], [3, 17, 10, 2, "#2b2f33"], [17, 16, 3, 4, "#f2efe9"]],
    meme: () => [[0, 0, 24, 24, "#ffffff"], [3, 1, 18, 2, "#222222"], [0, 4, 24, 15, "#f4c430"], [6, 7, 12, 10, "#f0a04b"],
      [6, 5, 3, 3, "#f0a04b"], [15, 5, 3, 3, "#f0a04b"], [8, 10, 3, 1, "#2b2b2b"], [13, 10, 3, 1, "#2b2b2b"], [10, 13, 4, 2, "#c0392b"], [5, 20, 14, 2, "#222222"]],
  };
  return scenes[scene]();
}

const cards = new Map<string, Picture>();

/** A card painted `size` pixels square, kept once painted. */
export function cardPicture(card: MoltnetCard, size: number): Picture {
  const key = `${card.scene}/${cardLight(card.minute)}/${card.seed}/${size}`;
  const kept = cards.get(key);
  if (kept) return kept;
  const picture = paintRects(size, size, cardRects(card), CARD_GRID);
  if (cards.size > 256) cards.clear();
  cards.set(key, picture);
  return picture;
}
