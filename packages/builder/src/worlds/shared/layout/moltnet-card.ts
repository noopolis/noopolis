// The pictures people post on the Agora: small painted city scenes in the world's own light (card-paint.ts). A
// street, a café, a park, the water, a room, a plate, the sky, a desk or a meme, lit for the quarter hour they were
// taken in. Never a photo and never a real person. The same card paints the same at any size, so the phone in a hand
// and the sidebar show one picture.
import type { AgoraCard, CardScene } from "@noopolis/model";
import { CardBrush, LIGHT_STEP, mixRgb, rgb } from "./card-paint.ts";
import type { Picture } from "./home-pictures.ts";

/** The light step a card was taken in, as part of a picture's name. */
export const cardLight = (minute: number): number => Math.floor((((minute % 1440) + 1440) % 1440) / LIGHT_STEP);

const FACADES = ["#c9875a", "#a8573f", "#d9c3a0", "#7d5a4a", "#e3b06a", "#8e9aa6"] as const;
const PLATES = ["#c98a4b", "#d9483b", "#7da05a", "#e8c25a"] as const;
const tint = <T>(list: readonly T[], seed: number, k: number): T => list[(seed >>> (k * 3)) % list.length]!;

type Scene = (b: CardBrush, seed: number) => void;

// A row of houses along a street, a tree and a lamp.
const street: Scene = (b, seed) => {
  b.sky(16);
  b.building(-1, 19, 6, 11, tint(FACADES, seed, 0), seed).building(5.5, 19, 6, 15, tint(FACADES, seed, 1), seed >>> 3)
    .building(12.5, 19, 5, 10, tint(FACADES, seed, 2), seed >>> 6).building(18, 19, 7, 13, tint(FACADES, seed, 3), seed >>> 9);
  b.rect(0, 19, 24, 1.4, b.lit("#b9b2a5", "top")).rect(0, 20.4, 24, 3.6, b.lit("#4a4f57", "top"));
  for (let x = 1; x < 24; x += 5) b.rect(x, 22, 2.4, 0.35, b.lit("#e9e4d8", "top"));
  b.tree(16.2, 19.6, 2.1).rect(3.2, 13.5, 0.3, 6.2, b.lit("#2b2f33"));
  b.glowAt(3.35, 13.5, 4).ellipse(3.35, 13.4, 0.55, 0.4, b.lamp());
};

// A table by the window of a café, the street outside.
const cafe: Scene = (b, seed) => {
  b.sky(9).building(-1, 10, 9, 8, tint(FACADES, seed, 0), seed, 1).building(9, 10, 8, 9, tint(FACADES, seed, 1), seed >>> 4, 1);
  b.rect(0, 9.6, 24, 0.6, b.lit("#4a4f57", "top"));
  b.rect(0, 10, 24, 14, b.lit("#7a4f39", "flat")).rect(0, 0, 24, 1, b.lit("#3d2b22")).rect(0, 10, 24, 0.7, b.lit("#3d2b22"));
  for (const x of [0, 8, 16]) b.rect(x, 0, 0.6, 10, b.lit("#3d2b22"));
  b.rect(11.9, 10.7, 0.2, 1.4, b.lit("#2b2f33")).glowAt(12, 13, 6).ellipse(12, 12.5, 1.2, 0.6, b.lamp());
  b.polygon([[2, 18], [22, 18], [24, 22], [0, 22]], b.lit("#d9c3a0", "top")).rect(0, 22, 24, 2, b.lit("#5a3825"));
  b.ellipse(8, 19.2, 2.6, 0.9, b.lit("#f2efe9", "top")).ellipse(8, 19.1, 1.3, 0.45, b.lit("#5a3825", "top"));
  b.rect(6.7, 16.2, 2.6, 3, b.lit("#f2efe9")).ellipse(8, 16.2, 1.3, 0.45, b.lit("#4a2a18", "top"));
  b.ellipse(15.5, 19.8, 3.2, 1.1, b.lit("#f1ede4", "top")).ellipse(15.5, 19.6, 1.9, 0.6, b.lit(tint(PLATES, seed, 1), "top"));
};

// Trees in a park, a path and a bench, the city behind.
const park: Scene = (b, seed) => {
  b.sky(13);
  const haze = (hex: string): readonly [number, number, number] => mixRgb(b.lit(hex), b.light.horizon, 0.55);
  b.rect(0, 7, 4, 7, haze(tint(FACADES, seed, 0))).rect(4, 9, 5, 5, haze(tint(FACADES, seed, 1))).rect(17, 6, 4, 8, haze(tint(FACADES, seed, 2))).rect(21, 9, 3, 5, haze("#8e9aa6"));
  b.gradient(0, 13, 24, 11, b.lit("#6fa45a", "top"), b.lit("#4f8a43", "top"));
  b.polygon([[10.5, 13], [13.5, 13], [19, 24], [5, 24]], b.lit("#cbb48c", "top"));
  b.tree(4, 18, 3, "#3f7d3a").tree(19.5, 17, 3.4).tree(13.5, 13.6, 1.5, "#5a9a4c");
  b.rect(14.6, 12.5, 0.3, 7, b.lit("#2b2f33")).glowAt(14.75, 12.5, 4).ellipse(14.75, 12.4, 0.5, 0.4, b.lamp());
  b.rect(7, 19.5, 6, 0.8, b.lit("#7d5a3c", "top")).rect(7, 18, 6, 0.6, b.lit("#6b4a32")).rect(7.5, 20.3, 0.5, 1.6, b.lit("#4a3424")).rect(12, 20.3, 0.5, 1.6, b.lit("#4a3424"));
};

// Tall narrow houses with gables along a canal, mirrored in the water, a boat.
const water: Scene = (b, seed) => {
  b.sky(15);
  const xs = [-0.5, 4.5, 9.5, 14, 19];
  xs.forEach((x, k) => {
    const h = 8 + ((seed >>> (k * 2)) % 4), hex = tint(FACADES, seed, k), w = 4.6;
    b.building(x, 15, w, h, hex, seed >>> k, 0.8);
    b.polygon([[x, 15 - h], [x + w / 2, 15 - h - 2.2], [x + w, 15 - h]], b.lit(hex));
  });
  b.rect(0, 15, 24, 1, b.lit("#8a8378", "top")).water(16, seed);
  xs.forEach((x, k) => b.rect(x + 0.4, 16.2, 3.8, 3 + (k % 2), b.lit(tint(FACADES, seed, k)), 0.22));
  b.polygon([[6, 19.4], [15, 19.4], [14, 21], [7, 21]], b.lit("#5a3f2b")).rect(8, 18.6, 4, 0.8, b.lit("#e9e4d8"));
};

// A room at home: a window, a sofa, a plant and a lamp.
const home: Scene = (b, seed) => {
  b.rect(0, 0, 24, 24, b.lit("#d9cbb0", "flat"));
  b.rect(4, 3, 10, 10, b.lit("#f2efe9")).gradient(5, 4, 8, 8, b.light.zenith, b.light.horizon).rect(8.7, 4, 0.6, 8, b.lit("#f2efe9"));
  b.gradient(0, 17, 24, 7, b.lit("#9a774f", "top"), b.lit("#7a5a3c", "top"));
  b.rect(1, 13, 11, 5, b.lit(tint(FACADES, seed, 2))).rect(1, 11.5, 11, 2, b.lit(tint(FACADES, seed, 2), "top")).rect(1, 17.5, 11, 1, b.lit("#3d2b22"));
  b.rect(16, 13, 3, 5, b.lit("#b5773f")).ellipse(17.5, 10.5, 3, 3, b.lit("#4f8d42", "flat")).ellipse(17, 9.5, 2, 1.8, b.lit("#5fa04f", "top"));
  b.rect(21.3, 6, 0.4, 12, b.lit("#2b2f33")).glowAt(21.5, 6, 5).polygon([[20, 6], [23, 6], [22.3, 4], [20.7, 4]], b.lamp());
};

// A plate seen from above on a wooden table, a glass and a napkin.
const food: Scene = (b, seed) => {
  b.gradient(0, 0, 24, 24, b.lit("#9a774f", "top"), b.lit("#7a5a3c", "top"));
  for (let y = 3; y < 24; y += 5) b.rect(0, y, 24, 0.25, b.lit("#5a3f2b", "top"));
  b.ellipse(12.5, 13, 9.5, 8.5, [0, 0, 0], 0.18).ellipse(12, 12, 9, 8, b.lit("#f1ede4", "top")).ellipse(12, 12, 6.6, 5.8, b.lit("#e8e1d4", "top"));
  b.ellipse(10, 11, 3, 2.4, b.lit(tint(PLATES, seed, 0), "top")).ellipse(14.5, 13.2, 2.6, 2.2, b.lit(tint(PLATES, seed, 1), "top"))
    .ellipse(10.5, 15, 2, 1.4, b.lit(tint(PLATES, seed, 2), "top")).ellipse(9.4, 10.3, 1, 0.7, b.lit("#ffffff", "top"), 0.35);
  b.ellipse(21, 4, 2.4, 2.4, mixRgb(b.light.mirror, rgb("#ffffff"), 0.4), 0.6).ellipse(21, 4, 1.6, 1.6, b.light.mirror, 0.4);
  b.polygon([[0, 18], [4, 17], [5, 24], [0, 24]], b.lit("#e9e4d8", "top"));
};

// The sky over the rooftops: the sun or the moon, clouds and a few lit windows.
const sky: Scene = (b, seed) => {
  b.sky(24);
  const night = b.light.glow > 0.5, disc = night ? rgb("#f2f6fa") : mixRgb(rgb("#fff4d6"), b.light.sun, 0.5);
  b.ellipse(17, 6, 3.4, 3.4, disc, 0.18).ellipse(17, 6, 1.8, 1.8, disc);
  const cloud = mixRgb(b.light.horizon, [1, 1, 1], night ? 0.05 : 0.35);
  b.ellipse(6, 7, 4, 1.2, cloud, 0.8).ellipse(8, 6.3, 2.4, 1.2, cloud, 0.8).ellipse(19, 11, 3.5, 0.9, cloud, 0.6);
  const roof = b.lit("#2b2f38", "flat");
  b.rect(0, 17, 5, 7, roof).rect(5, 15, 4, 9, roof).rect(9, 18, 7, 6, roof).rect(16, 14, 3, 10, roof).rect(19, 17, 5, 7, roof).rect(17, 12, 0.5, 2, roof);
  for (let i = 0; i < 7; i++) b.rect(((seed >>> (i * 3)) % 22) + 1, 18.5 + (i % 3) * 1.6, 0.8, 0.9, b.pane(((seed >>> i) & 1) === 1));
};

// A desk at work: a screen, a mug and a plant by the window.
const work: Scene = (b, seed) => {
  b.rect(0, 0, 24, 24, b.lit("#aeb4ba", "flat")).rect(15, 2, 8, 9, b.lit("#e9e4d8")).gradient(15.6, 2.6, 6.8, 7.8, b.light.zenith, b.light.horizon);
  b.gradient(0, 15, 24, 9, b.lit("#8a6a4a", "top"), b.lit("#6b4f36", "top"));
  const screen = rgb(tint(["#5aa4e6", "#6fbf5f", "#e8a87c"], seed, 0));
  b.rect(3, 4, 12, 9, b.lit("#1b1e22")).rect(3.6, 4.6, 10.8, 7.8, mixRgb(screen, [1, 1, 1], 0.15)).glowAt(9, 9, 6);
  b.rect(4.5, 6, 6, 0.6, [0.95, 0.95, 0.95]).rect(4.5, 7.5, 8, 0.5, [0.95, 0.95, 0.95], 0.6).rect(8.4, 13, 1.2, 2.4, b.lit("#1b1e22"));
  b.polygon([[4, 17], [14, 17], [14.5, 18.6], [3.5, 18.6]], b.lit("#2b2f33", "top"));
  b.rect(17, 15.6, 2.6, 3, b.lit("#f2efe9")).ellipse(18.3, 15.6, 1.3, 0.4, b.lit("#4a2a18", "top"));
  b.rect(20.5, 12.5, 2.4, 3, b.lit("#b5773f")).ellipse(21.7, 11, 2, 2, b.lit("#4f8d42", "flat"));
};

// A meme: a cartoon cat laughing on a yellow ground, a caption above and below. Memes are drawn flat, not lit.
const meme: Scene = (b) => {
  b.rect(0, 0, 24, 24, [1, 1, 1]).rect(3, 1, 18, 2, rgb("#222222")).rect(0, 4, 24, 15, rgb("#f4c430"));
  b.ellipse(12, 12, 6, 5, rgb("#f0a04b")).polygon([[6.5, 9], [8, 4.5], [10, 8]], rgb("#f0a04b")).polygon([[14, 8], [16, 4.5], [17.5, 9]], rgb("#f0a04b"));
  b.rect(8.5, 10, 2.5, 0.8, rgb("#2b2b2b")).rect(13, 10, 2.5, 0.8, rgb("#2b2b2b")).ellipse(12, 14, 2.2, 1.4, rgb("#c0392b")).rect(5, 20, 14, 2, rgb("#222222"));
};

const SCENES: Record<CardScene, Scene> = { street, cafe, park, water, home, food, sky, work, meme };

const cards = new Map<string, Picture>();

/** A card painted `size` pixels square, kept once painted. */
export function cardPicture(card: AgoraCard, size: number): Picture {
  const key = `${card.scene}/${cardLight(card.minute)}/${card.seed}/${size}`;
  const kept = cards.get(key);
  if (kept) return kept;
  const brush = new CardBrush(size, card.minute);
  SCENES[card.scene](brush, card.seed >>> 0);
  const picture = brush.picture();
  if (cards.size > 256) cards.clear();
  cards.set(key, picture);
  return picture;
}
