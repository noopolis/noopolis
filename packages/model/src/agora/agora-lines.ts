// What people say in the square: a caption under each painted picture and the answers that fit it. Plain lines with no
// names and no device, so any city, and the Athens square, can carry them.
import type { CardScene } from "./agora-types.ts";

/** What a post says under its picture, by what the picture shows. */
export const CAPTIONS: Readonly<Record<CardScene, readonly string[]>> = {
  street: ["Walk home", "This street at this hour", "Out and about"],
  cafe: ["Coffee break", "Best table in town", "Second coffee, no regrets"],
  park: ["Fresh air", "Green break", "Bench time"],
  water: ["The water today", "Never gets old", "Quiet by the water"],
  home: ["Home sweet home", "Plants are thriving", "Sunday mode"],
  food: ["Lunch!", "Cooked this myself", "Dinner is served"],
  sky: ["Look at that sky", "Sunset from the window", "Clouds"],
  work: ["Another day", "Desk view", "Busy busy"],
  meme: ["This is us", "Too real", "Sending this to everyone"],
};

/** How people answer a post, by what its picture shows. */
export const ANSWERS: Readonly<Record<CardScene, readonly string[]>> = {
  street: ["I know that corner", "Nice light", "Walk safe"],
  cafe: ["Save me a seat", "Which place is that?", "Jealous"],
  park: ["So green!", "Where is that?", "Love this spot"],
  water: ["Beautiful", "I needed this", "Take me there"],
  home: ["Cosy", "Love the plants", "Looks so calm"],
  food: ["Recipe please", "That looks so good", "Hungry now"],
  sky: ["Wow", "Saw it too", "What a colour"],
  work: ["Hang in there", "Almost weekend", "Coffee after?"],
  meme: ["Haha", "Too real", "Dying"],
};
