// Which shot tells a tour chapter best: a camera standing on the platform while people wait, board and the vehicle
// leaves; a chase behind a tram on its way; a close-up of people talking, at home or at work; over the shoulder or at
// street level for someone walking. The tour asks for one each time its subject changes, unless the viewer picked a shot
// meanwhile. Two chapters in a row never get the same shot of a person when another tells the step as well.
import type { ShotMode } from "../layout/street-shot.ts";
import type { MomentKind, MomentSubject } from "./city-moments.ts";

// A second choice for each shot of a person, when the chapter before had the first.
const OTHER: Readonly<Partial<Record<ShotMode, ShotMode>>> = { closeup: "street", street: "shoulder", shoulder: "street" };

/** The shot for a chapter's subject; `turn` alternates the walking shots so two walks in a row do not look alike, and
 *  `previous` is the shot the chapter before ended on. A stop asks for the platform camera; the view keeps the sky where no
 *  platform stands near it. */
export function chapterShot(kind: MomentKind, subject: MomentSubject, turn = 0, previous?: ShotMode): ShotMode {
  const best = firstShot(kind, subject, turn);
  // A place to talk or to stay is a close-up whatever came before; a step on the way changes shot.
  const kept = kind === "chat" || kind === "work" || kind === "home" || subject.type !== "agent";
  return !kept && best === previous ? OTHER[best] ?? best : best;
}

function firstShot(kind: MomentKind, subject: MomentSubject, turn: number): ShotMode {
  if (subject.type === "spot") return "platform";
  if (kind === "chat" || kind === "home" || kind === "work") return subject.type === "agent" ? "closeup" : "street";
  if (subject.type === "vehicle") return kind === "board" ? "street" : "shoulder";
  if (kind === "ride" || kind === "arrive") return "street";
  if (kind === "commute") return turn % 2 ? "street" : "shoulder";
  return "shoulder";
}
