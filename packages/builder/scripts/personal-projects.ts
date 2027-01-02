import { cardboardSupply } from "@noopolis/model";
import type { AgentMindSpec } from "./society-bodies.ts";

export type GoalOwner = Pick<AgentMindSpec,"id"|"goal"|"items"> & Partial<Pick<AgentMindSpec,"name">>;
export interface ProjectClause { text: string; activity?: string; modelMaking?: boolean }

// This is a deliberately bounded English grammar. An imperative in a private goal
// belongs to its owner. A name after the action can be a beneficiary or an object.
const actions = new Set(("assemble bake budget build buy check compare construct cook create cut design draw edit finish fill get go hem illustrate keep knit learn look make mend need pay pick plan play prepare practice practise proofread put read rehearse repair run save see sew shape shop sketch spend stitch translate trim type use work write").split(" "));
const basic = (verb:string) => [verb,verb.replace(/ies$/, "y"),verb.replace(/s$/, ""),verb.replace(/es$/, "")].find(v=>actions.has(v));
const fold = (s:string) => s.normalize("NFKC").toLowerCase().trim().replace(/\s+/g," ");
const ownerPrefix = (s:string,name:string) => [name,name.split(" ")[0]].find(n=>n && s.startsWith(n+" "));
function actionPhrase(text:string, name:string) {
  let s=fold(text).replace(/^please /,"");
  const owner=ownerPrefix(s,name);
  if (owner) s=s.slice(owner.length+1);
  else s=s.replace(/^(?:i|he|she|they) /,"").replace(/^(?:my|his|her|their) (?:goal|plan|aim) is to /,"");
  // "I need Jo to ..." and "she hopes that Jo ..." assign the act to Jo.
  if (/^(?:want|need|ask|hope|expect|promise|intend|plan)s? (?!to )/.test(s) && !/^needs? (?:some |the )?cardboard\b/.test(s)) return;
  s=s.replace(/^(?:(?:would like|(?:want|need|plan|hope|like|love|intend|promise)s?) to |(?:will|must|should) )/,"");
  if (/^(?:not|never|no longer|don't|do not|avoid|stop|without)\b/.test(s)) return;
  const [first,...rest]=s.split(" "), verb=first && basic(first);
  if (!verb || /^(?:check|see|learn|read|find out) (?:if|whether|why|who)\b/.test(s)) return;
  return [verb,...rest].join(" ");
}

export function activityFor(s:string, stock:boolean): Omit<ProjectClause,"text"> | undefined {
  // Material work has a real verb and a physical precondition. A plan for a
  // miniature can use available board. We cannot infer board from any model.
  if (/^(?:build|make|assemble|create|construct|shape|cut|trim|need|finish)\b/.test(s)) {
    if (/\b(?:wood|wooden|timber|steel|metal|plastic|stone|clay)\b/.test(s)) return;
    if (/\b(?:cardboard|corrugated board)\b/.test(s)) return {activity:"cut"};
    if (/\b(?:miniature|diorama|scale model|model of)\b/.test(s))
      return {modelMaking:true,...(stock && {activity:"cut"})};
  }
  if (/^(?:build|construct|assemble|cut|shape|trim)\b/.test(s)) return;
  // An ambiguous action word alone is weak evidence. Let similarity test its context.
  if (/^draw\b/.test(s) && !/\b(?:maps?|pictures?|portraits?|art|pencils?|paper|scenes?|designs?|drawings?|sketch(?:es)?)\b/.test(s)) return {};
  if (/^read\b/.test(s) && !/\b(?:book|story|journal|novel|paper|newspaper|article|letter|pages?|chapter|poem)\b/.test(s)) return {};
  if (/^cook\b/.test(s) && !/\b(?:food|soup|meal|dinner|lunch|stove|breakfast|supper|pasta|rice|vegetables|bread)\b/.test(s)) return {};
  if (/^(?:draw|sketch|illustrate)\b|^(?:make|finish|create)\b.*\b(?:drawing|sketch|portrait|illustration)\b/.test(s))
    return {activity:"drawing"};
  if (/^(?:proofread|type|translate)\b|^(?:work|edit|use)\b.*\b(?:online|laptop|computer)\b/.test(s)) return {activity:"laptop"};
  if (/^write\b.*\b(?:page|note|letter|poem|journal|essay|draft|story|book|card|message|diary|report)\b/.test(s)) return {activity:"writing"};
  if (/^(?:cook|bake)\b|^(?:make|prepare)\b.*\b(?:meal|lunch|dinner|breakfast|supper)\b/.test(s)) return {activity:"meal"};
  if (/^(?:rehearse|play|practi[cs]e)\b.*\b(?:violin|cello|piano|guitar|music|instrument|song|scales)\b/.test(s)) return {activity:"music"};
  if (/^(?:sew|knit|hem|stitch|mend)\b|^(?:repair|finish)\b.*\b(?:seam|garment|fabric|cotton|clothes)\b/.test(s)) return {activity:"sewing"};
  if (/^read\b/.test(s)) return {activity:"read"};
  if (/^budget\b|^check (?:my |the |his |her |their )?balance$|^(?:pay|check|save|keep|manage)\b.*\b(?:solvent|bills|bank|money|budget|savings)\b/.test(s)) return {activity:"budget"};
  if (/^(?:buy|shop for|go shopping)\b/.test(s)) return {activity:"shopping"};
  // Supervising an activity is not evidence that the owner performs it.
  if (/^keep\b/.test(s)) return;
  // Delegated work, instructions and unknown subjects have already been excluded.
  // Leave paraphrases to the encoder, including unclear outcomes with no exact verb.
  return {};
}
// Keep lists of objects and qualities together. A fresh verb or subject
// can start a separate activity, including a change of doer.
function parts(sentence:string) {
  const result:string[]=[];
  for (const phrase of sentence.split(/,\s*(?:and\s+)?/i)) {
    const [head,...rest]=phrase.split(/\s+and\s+/i);
    result.push(head ?? "");
    for (const item of rest) {
      const first=fold(item).split(" ")[0];
      if ((first && basic(first)) || /^(?:i|he|she|they|my|his|her|their)\s/i.test(item) || /^\p{Lu}/u.test(item))
        result.push(item);
      else result[result.length-1]+=" and "+item;
    }
  }
  return result;
}
export function projectClauses(person:GoalOwner): ProjectClause[] {
  const name=fold(person.name ?? "");
  const stock=!!person.items?.some(i=>i.kind==="tool" && i.count>0 && cardboardSupply(i.label));
  const result: ProjectClause[]=[];
  for (const sentence of (person.goal ?? "").split(/[.!?;\n]+/u)) {
    let own=true;
    for (const part of parts(sentence)) {
      const text=part.trim();
      if (!text) continue;
      const s=actionPhrase(text,name);
      if (!s) {
        if (/^(?:ask|let|help|watch|teach|tell|have|remind|encourage|wait|want|need)\b/i.test(text) || /^\p{Lu}/u.test(text)) own=false;
        continue;
      }
      if (!own && !/^(?:I|she|he|they)\s/i.test(text) && !ownerPrefix(fold(text),name)) continue;
      own=true;
      const match=activityFor(s,stock);
      if (match) result.push({text,...match});
    }
  }
  return result;
}
