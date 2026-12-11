// A group's "How they work" tab: how its members treat each other, when they meet each week, the standing instructions
// every member reads (the group's TEAM.md, written for it until changed here), the chat rooms it declares and the tools
// it works with. Long text opens the focused editor.
import * as React from "react";
import { promptPreview, type Society, type Team } from "@noopolis/model";
import { Card, DocRow, PanelBody, Section } from "@noopolis/ui/react";
import type { LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { openTextEditor, type FolderState } from "../shared/index.ts";
import { editGroup } from "./GroupOverview.tsx";
import { GroupMeets } from "./GroupMeets.tsx";
import { Distribution } from "./Overview.tsx";
import { ToolsPanel } from "./ToolsPanel.tsx";

export function GroupWork({ s, team, folder, data }: { s: Society; team: Team; folder: FolderState | null | undefined; data: LibraryWorkspace }):
  React.JSX.Element {
  const written = promptPreview(s, team.id);
  const dynamics = (): void => void openTextEditor({
    title: "How they work together", subtitle: team.name, value: team.dynamics ?? "",
    placeholder: "Who decides, how often they meet, what they argue about",
    hint: "Shapes how its members treat each other. Written into the group's TEAM.md.",
    onSave: (text) => editGroup(team.id, (t) => { t.dynamics = text.trim(); }),
  });
  const instructions = (): void => void openTextEditor({
    title: "Group instructions", subtitle: team.name, value: team.prompt ?? written, mono: true,
    hint: "Every member reads this (TEAM.md). Until you change it, it is written from the group's other settings.",
    onSave: (text) => editGroup(team.id, (t) => {
      if (text.replace(/\r\n?/g, "\n") === written) delete t.prompt;
      else t.prompt = text;
    }),
    ...(team.prompt !== undefined && { reset: { label: "Write it for me again", onReset: () => editGroup(team.id, (t) => { delete t.prompt; }) } }),
  });
  return <PanelBody label="How they work">
    <Section title="Together">
      <Card className="insp-docs">
        <DocRow title="How they work together" preview={team.dynamics ?? ""} missing="Not described yet"
          hint="Who decides, how often they meet, what they argue about." onEdit={dynamics} />
        <DocRow title="Group instructions" meta={team.prompt === undefined ? "Written for you" : "Your own"} preview={team.prompt ?? written}
          missing="No instructions" hint="What every member reads about this group." onEdit={instructions} />
      </Card>
    </Section>
    <GroupMeets s={s} team={team} />
    <Distribution s={s} n={team} folder={folder} />
    <ToolsPanel s={s} n={team} data={data} />
  </PanelBody>;
}
