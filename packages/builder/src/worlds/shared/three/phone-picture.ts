// The picture a phone in a hand shows: Moltnet's screen (phone-screen.ts) painted in Moltnet's own colours on the
// phone's 16 by 32 screen. The chats list, a thread's bubbles, a post in the Agora with its painted card, or a call.
// Built from the same PhoneScreen the sidebar's Phone tab renders, kept once per picture key.
import { moltnetTones as t } from "@noopolis/ui";
import { cardRects, CARD_GRID, paintInto, paintRects, screenPictureKey, type Picture, type PhoneScreen, type PaintRect } from "../layout/index.ts";

const W = 16, H = 32;
const tone = (screen: PhoneScreen, k: number): string => t.tones[(screen.tone + k) % t.tones.length]!;
// The top bar: Moltnet's three linked dots and the screen's title.
const bar: PaintRect[] = [[0, 0, W, 4, t.panel], [1, 1, 1, 1, t.green], [3, 1, 1, 1, t.green], [2, 2, 1, 1, t.green], [5, 1, 7, 1, t.mute]];

function chats(screen: PhoneScreen): PaintRect[] {
  return [0, 1, 2, 3].flatMap((k): PaintRect[] => {
    const y = 5 + k * 6, unread = ((screen.pattern + k) & 1) === 0;
    return [[1, y, 4, 4, tone(screen, k)], [6, y, 7, 1, t.ink], [6, y + 2, 8, 1, t.mute], ...(unread ? [[14, y + 1, 1, 1, t.green] as const] : [])];
  });
}

function thread(screen: PhoneScreen): PaintRect[] {
  const out: PaintRect[] = [[0, 4, W, 3, t.panel2], [1, 4, 2, 2, tone(screen, 0)], [4, 5, 7, 1, t.ink]];
  for (let k = 0, y = 9; k < 6; k++, y += 3) {
    const mine = ((screen.pattern >> (k % 2)) + k) % 3 === 0, width = 6 + ((screen.pattern + k * 3) % 5);
    out.push(mine ? [W - 1 - width, y, width, 2, t.greenDim] : [1, y, width, 2, t.line]);
  }
  return [...out, [1, 28, 14, 3, t.panel], [12, 29, 2, 1, t.green]];
}

function agora(screen: PhoneScreen): PaintRect[] {
  const stories = [0, 1, 2, 3].flatMap((k): PaintRect[] => [[1 + k * 4, 4, 3, 3, t.green], [2 + k * 4, 5, 1, 1, tone(screen, k)]]);
  return [...stories, [1, 8, 2, 2, tone(screen, 0)], [4, 8, 6, 1, t.ink], [1, 26, 10, 1, t.ink], [1, 28, 6, 1, t.mute], [13, 26, 2, 1, t.coral]];
}

function call(screen: PhoneScreen): PaintRect[] {
  return [[4, 8, 8, 8, tone(screen, 0)], [6, 10, 1, 1, t.bg], [9, 10, 1, 1, t.bg], [6, 13, 4, 1, t.bg], [4, 18, 8, 1, t.ink], [6, 20, 4, 1, t.green],
    [1, 26, 3, 3, t.panel2], [6, 26, 4, 3, t.coral], [12, 26, 3, 3, t.panel2]];
}

const kept = new Map<string, Picture>();

/** The phone's screen as a picture, the same for equal screens. */
export function phonePicture(screen: PhoneScreen): Picture {
  const key = screenPictureKey(screen), found = kept.get(key);
  if (found) return found;
  const body = screen.view === "chats" ? chats(screen) : screen.view === "thread" ? thread(screen) : screen.view === "call" ? call(screen) : agora(screen);
  const picture = paintRects(W, H, [[0, 0, W, H, t.bg], ...(screen.view === "call" ? [] : bar), ...body]);
  if (screen.view === "agora" && screen.card) paintInto(picture, [1, 11, 14, 14], cardRects(screen.card), CARD_GRID);
  if (kept.size > 128) kept.clear();
  kept.set(key, picture);
  return picture;
}
