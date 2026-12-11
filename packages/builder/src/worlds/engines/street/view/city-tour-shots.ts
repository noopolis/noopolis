// Which shot tells a tour chapter best: a camera standing on the platform while people wait, board and the vehicle
// leaves; a chase behind a tram on its way; a close-up of people talking; over the shoulder or at street level for
// someone walking. The tour asks for one each time its subject changes, unless the viewer picked a shot meanwhile.
import type { ShotMode } from "../layout/street-shot.ts";
import type { MomentKind, MomentSubject } from "./city-moments.ts";

/** The shot for a chapter's subject; `turn` alternates the walking shots so two walks in a row do not look alike. A stop
 *  asks for the platform camera; the view keeps the sky where no platform stands near it. */
export function chapterShot(kind: MomentKind, subject: MomentSubject, turn = 0): ShotMode {
  if (subject.type === "spot") return "platform";
  if (kind === "chat") return subject.type === "agent" ? "closeup" : "street";
  if (subject.type === "vehicle") return kind === "board" ? "street" : "shoulder";
  if (kind === "ride") return "street";
  if (kind === "commute") return turn % 2 ? "street" : "shoulder";
  return "shoulder";
}
