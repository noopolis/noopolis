// Small parts the Phone tab shares: names on a phone, clock times, room avatars in Moltnet's tones, Moltnet's mark and
// a painted card drawn into a canvas from the same blocks the phone in a hand paints.
import * as React from "react";
import { MOLTNET, seededDraw, type MoltnetCard, type MoltnetInbox, type Society } from "@noopolis/model";
import { cardPicture } from "../../worlds/contract/index.ts";

/** A name on a phone: the person's, a contact's, or the id. */
export const phoneName = (s: Society, inbox: MoltnetInbox, id: string): string =>
  s.people.find((p) => p.id === id)?.name ?? inbox.contacts.find((c) => c.id === id)?.name ?? id;

export const clock = (minute: number): string => {
  const m = ((Math.floor(minute) % 1440) + 1440) % 1440;
  return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
};

const toneOf = (key: string): number => Math.floor(seededDraw("moltnet-avatar", key) * 5);

/** A round avatar with the name's first letter, in one of Moltnet's tones. */
export function Avatar({ name, id, size = "md" }: { name: string; id: string; size?: "sm" | "md" | "lg" }): React.JSX.Element {
  return <span className={`moltnet-avatar is-${size}`} data-tone={toneOf(id)} aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>;
}

/** Moltnet's mark: three linked dots, and the name beside it. */
export function MoltnetMark({ label = true }: { label?: boolean }): React.JSX.Element {
  return (
    <span className="moltnet-mark">
      <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
        <path d="M16 20 L48 20 L32 44 Z" />
        <circle cx="16" cy="20" r="7" className="is-hi" /><circle cx="48" cy="20" r="7" /><circle cx="32" cy="44" r="7" />
      </svg>
      {label && <span>{MOLTNET}</span>}
    </span>
  );
}

const SCENE_WORDS: Readonly<Record<MoltnetCard["scene"], string>> = {
  street: "a street", cafe: "a café table", park: "a park", water: "the water", home: "a room at home", food: "a plate of food",
  sky: "the sky", work: "a desk at work", meme: "a meme of a laughing cat",
};

/** A painted card, as large as its box: painted from the same blocks as the card on the phone in a hand. */
export function CardImage({ card, size = 48 }: { card: MoltnetCard; size?: number }): React.JSX.Element {
  const ref = React.useRef<HTMLCanvasElement>(null);
  React.useEffect(() => {
    const canvas = ref.current, context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const picture = cardPicture(card, size);
    context.putImageData(new ImageData(new Uint8ClampedArray(picture.data), picture.width, picture.height), 0, 0);
  }, [card, size]);
  return <canvas ref={ref} className="moltnet-card" width={size} height={size} role="img" aria-label={"A painted picture of " + SCENE_WORDS[card.scene]} />;
}
