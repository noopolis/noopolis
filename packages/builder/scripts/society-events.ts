// Notifications shared by the live worker and headless simulation.
import type { Clothes } from "@noopolis/model";
import type { BodyGo } from "./society-bodies.ts";
import type { CognitionFeedEntry } from "./society-cognition-bridge.ts";
import type { Council } from "./society-council.ts";
import type { TypingEvent } from "./society-phone.ts";
import type { GestureSignal } from "./society-gesture-signal.ts";
import type { InnerStep } from "./society-talk.ts";
import type { HomeActionEvent } from "./society-tasks.ts";
import type { SaidManner } from "./society-verbs.ts";

export type SocietyEvent =
  | HomeActionEvent | TypingEvent | import("./society-task-changes.ts").TaskChange
  | { kind: "cognition"; agent: string; time: string; tick: number; entry: CognitionFeedEntry }
  | { kind: "act"; agent: string; body: string; text: string; reason: string; beat: number; time: string; go?: BodyGo }
  | { kind: "voice"; agent: string; text: string; beat: number; time: string }
  | { kind: "heard"; agent: string; as: string; band: string; text: string; time: string; tick?: number }
  | { kind: "say"; agent: string; place: string; where: string; text: string; beat: number; time: string; verb?: SaidManner["verb"]; spot?: string; reason?: string }
  | { kind: "state"; phase: "running" | "idle"; note: string; agent?: string; /** The clock of the morning people live before the first step, while they do. */ morning?: string }
  | { kind: "message"; room: string; agent: string; text: string; tick: number; time: string; spot?: string }
  | { kind: "council"; agent: string; council: Council }
  | { kind: "inner"; agent: string; beat: number; step: InnerStep }
  | { kind: "worn"; agent: string; tick: number; clothes: Clothes }
  | { kind: "spot"; agent: string; place: string; room: string; onBed?: boolean }
  | GestureSignal | import("./society-dish-signal.ts").DishSignal | import("./society-thing-signal.ts").ThingsSignal
  | { kind: "sleep"; agent: string; asleep: boolean; place?: string };
