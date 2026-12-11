// The pictures a home's screens show, painted here in a few blocks of colour (no image files, nothing copied): a game
// on the TV, a meme and a feed on a phone. RGBA rows from the top, as placeFixture's `image` takes them.

export interface Picture { width: number; height: number; data: Uint8Array }
type Rect = readonly [x: number, y: number, w: number, h: number, hex: string];

function paint(width: number, height: number, rects: readonly Rect[]): Picture {
  const data = new Uint8Array(width * height * 4);
  for (const [x0, y0, w, h, hex] of rects) {
    const v = parseInt(hex.slice(1), 16);
    for (let y = Math.max(0, y0); y < Math.min(height, y0 + h); y++) {
      for (let x = Math.max(0, x0); x < Math.min(width, x0 + w); x++) data.set([v >> 16, (v >> 8) & 255, v & 255, 255], (y * width + x) * 4);
    }
  }
  return { width, height, data };
}

const cache = new Map<string, Picture>();
const once = (key: string, make: () => Picture): Picture => cache.get(key) ?? cache.set(key, make()).get(key)!;

/** A side-scrolling game: sky, sun, hills, a path, coins and the player's little figure. */
export const gamePicture = (): Picture => once("game", () => paint(32, 18, [
  [0, 0, 32, 18, "#5aa4e6"], [25, 2, 3, 3, "#ffe27a"], [3, 3, 6, 2, "#f2f6fa"], [14, 4, 5, 1, "#f2f6fa"],
  [0, 10, 10, 8, "#6fbf5f"], [8, 8, 9, 10, "#5fae52"], [18, 11, 14, 7, "#6fbf5f"], [0, 13, 32, 5, "#4f9a4a"],
  [0, 14, 32, 2, "#c9a56a"], [16, 9, 1, 1, "#ffd23f"], [19, 8, 1, 1, "#ffd23f"], [22, 9, 1, 1, "#ffd23f"],
  [9, 11, 2, 1, "#2b2b2b"], [9, 12, 2, 2, "#d9483b"],
]));

/** A meme: a caption bar over a cartoon cat laughing on a yellow ground, and a second caption under it. */
export const memePicture = (): Picture => once("meme", () => paint(16, 32, [
  [0, 0, 16, 32, "#ffffff"], [2, 2, 12, 1, "#222222"], [4, 4, 8, 1, "#222222"],
  [0, 7, 16, 17, "#f4c430"], [3, 11, 10, 9, "#f0a04b"], [3, 9, 2, 3, "#f0a04b"], [11, 9, 2, 3, "#f0a04b"],
  [5, 13, 2, 1, "#2b2b2b"], [9, 13, 2, 1, "#2b2b2b"], [6, 16, 4, 2, "#c0392b"], [2, 15, 1, 1, "#7cc6ff"], [13, 15, 1, 1, "#7cc6ff"],
  [3, 26, 10, 1, "#222222"], [5, 28, 6, 1, "#222222"],
]));

/** A feed of posts: a bar at the top, then pictures with lines of text under them. */
export const feedPicture = (): Picture => once("feed", () => paint(16, 32, [
  [0, 0, 16, 32, "#f4f5f7"], [0, 0, 16, 3, "#3b5998"], [1, 4, 14, 8, "#8fc1e3"], [1, 9, 14, 3, "#6b9e5a"],
  [1, 13, 10, 1, "#555555"], [1, 15, 7, 1, "#999999"], [1, 18, 14, 8, "#e8a87c"], [5, 20, 5, 4, "#c25b56"],
  [1, 27, 11, 1, "#555555"], [1, 29, 6, 1, "#999999"],
]));
