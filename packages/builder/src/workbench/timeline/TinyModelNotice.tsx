// Said before the first play when people would talk on a tiny model (under a billion weights, such as SmolLM2 135M),
// which talks nonsense in a scene. It never blocks: the clock plays on while it asks. It offers each bigger chat
// model set up here (an endpoint such as Ollama among them), connecting an endpoint, or keeping the tiny one.
import * as React from "react";
import { ownChoice, type Society } from "@noopolis/model";
import { Action, Icon } from "@noopolis/ui/react";
import { editProject, openProvidersAt, preferChatModel, readProviders, saveProviders, talkOn, tinyTalk, useConfiguredModels } from "../shared/index.ts";

const answered = new Set<string>();

export function TinyModelNotice({ project }: { project: Society }): React.JSX.Element | null {
  useConfiguredModels();
  const [, setShown] = React.useState(0);
  const done = (): void => { answered.add(project.id); setShown((n) => n + 1); };
  const talk = answered.has(project.id) || ownChoice(project) ? null : tinyTalk(project);
  if (!talk) return null;
  const tiny = talk.tiny.split("/").pop() ?? talk.tiny;
  const names = talk.people.slice(0, 2).map((person) => person.name).join(" and ") + (talk.people.length > 2 ? " and " + (talk.people.length - 2) + " more" : "");
  const pick = (ref: string): void => {
    saveProviders(preferChatModel(readProviders(), ref));
    editProject((society) => { talkOn(society, talk.people, ref); return names + " talk on " + ref.split("/").pop() + "."; });
    done();
  };
  const endpoint = talk.bigger.some((model) => model.provider.type === "endpoint");
  return (
    <div className="live-model-notice" role="status" data-tiny-model={talk.tiny}>
      <p><Icon name="alert" /><span><b>{names + (talk.people.length === 1 ? " talks" : " talk")} on {tiny}, a tiny model.</b> Its lines often make no sense. Pick a bigger model?</span></p>
      <div className="live-model-actions">
        {talk.bigger.slice(0, 3).map((model) => (
          <button key={model.ref} type="button" className="button ink" data-tiny-pick={model.ref} onClick={() => pick(model.ref)}>{"Use " + model.label}</button>
        ))}
        {!endpoint && <Action action="app-settings" id="providers" label="Connect an endpoint" className={talk.bigger.length ? "button outline" : "button ink"} onClick={() => openProvidersAt("endpoints")} />}
        <button type="button" className="button outline" data-tiny-keep onClick={done}>Keep the tiny model</button>
      </div>
    </div>
  );
}
