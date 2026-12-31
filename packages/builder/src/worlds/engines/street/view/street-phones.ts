// The phones of people at home in the street view: what each does there this frame (the activity its pose acts on)
// and, from it, the Moltnet screen their phone shows (phone-screen.ts), for the phone drawn in their hand.
import type { Person, Society } from "@noopolis/model";
import { isMindTyping, phoneScreen, type HomeActivity, type PhoneScreen } from "../../../shared/layout/index.ts";
import type { LiveLayer } from "../../../shared/view/index.ts";

export interface StreetPhones {
  /** Notes what a person at home does now and hands it back. */
  note(id: string, activity: HomeActivity): HomeActivity;
  /** The frame's motion with each person's phone screen. */
  motion(motion: LiveLayer["motion"]): LiveLayer["motion"];
}

export function streetPhones(project: Society): StreetPhones {
  const doing = new Map<string, HomeActivity>();
  let people: Map<string, Person> | undefined;
  return {
    note(id, activity) {
      doing.set(id, activity);
      return activity;
    },
    motion(motion) {
      if (!motion) return motion;
      const minute = motion.minute;
      const phone = (id: string): PhoneScreen | undefined => {
        const activity = doing.get(id), person = (people ??= new Map(project.people.map((p) => [p.id, p]))).get(id);
        return activity && person && minute !== undefined ? phoneScreen(project, person, activity, minute, isMindTyping(id)) : undefined;
      };
      return { ...motion, phone };
    },
  };
}
