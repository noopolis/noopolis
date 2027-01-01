import { expect,test } from "vitest";
import type { Option } from "./personal-choice.ts";
import { subjects, subjectLines, type Sharing } from "./personal-subjects.ts";
import { conversationTopic, stillTrue } from "./personal-conversation.ts";
import type { World } from "./society-world.ts";

const near: Sharing = { listener:"jo",tie:"child",warmth:.9,sociability:.9,company:.8,stress:.1,busy:false,elapsed:100 };
function view(doing?:string, words?:string) {
  const historical = words ? [{speaker:"jo", text:words, called:true,band:"clear",line:"old",untilSec:40}] : [];
  return { seconds:() => 100, nameOf:(id:string) => id, workInSight:() => ({entries:doing ? [{agent:"jo",action:doing,taskId:"seen"}] : []}),
    of:(id:string) => { expect(id).toBe("me"); return {heard:historical,said:[],items:[]}; } } as unknown as World;
}
test("a spontaneous joke depends on visible work, a close tie and a wish to share", () => {
  const mind = subjects("me");
  expect(mind.consider(view(),near)).toBeUndefined();
  expect(mind.consider(view("draw"),{...near,sociability:.05,company:.05,busy:true})).toBeUndefined();
  const line = mind.consider(view("draw"),near)!;
  expect(line.expression?.subject).toMatchObject({kind:"playful",source:"seen"});
  expect(stillTrue(view("draw"),"me",line)).toBe(true);
  expect(stillTrue(view(),"me",line)).toBe(false);
  mind.remember({verb:"say",speech:line} as Option,100);
  expect(mind.consider(view("draw"),near)).toBeUndefined();
});
test("a worry comes from this person's stress, and can be told once", () => {
  const mind = subjects("me"), friend: Sharing = {...near,stress:.9,tie:"partner"};
  const s = mind.consider(view(),friend);
  expect(s?.expression?.subject?.kind).toBe("concern");
  mind.remember({verb:"say",speech:s} as Option,100);
  expect(mind.consider(view(),friend)).toBeUndefined();
});
test("a question follows something the listener actually said", () => {
  const mind = subjects("me");
  for (const [words,kind] of [["Can I borrow some pencils?","follow"],["I'm planning to go to the market later.","plans"]]) {
    const s = mind.consider(view(undefined,words),near)?.expression?.subject;
    expect(s).toMatchObject({kind,source:"old"});
    expect(subjectLines(s!).every(line => conversationTopic(line)==="work")).toBe(true);
  }
});
