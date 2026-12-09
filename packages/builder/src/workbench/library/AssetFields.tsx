// The fields of the Library preset form: a voice or memory preset, its name and Markdown text.
import * as React from "react";
import type { LibraryAsset } from "@noopolis/model";
import { Field } from "../../ui/components.ts";

export interface AssetFieldsProps {
  kind: string;
  entry: LibraryAsset | undefined;
}

export function AssetFields({ kind, entry }: AssetFieldsProps): React.JSX.Element {
  return (
    <>
      <Field title="Name" name="name" value={entry?.name} required />
      <Field title="Description" name="description" value={entry?.description} />
      <Field title={kind === "personality" ? "Voice instructions" : "Memory document"} name="text" value={entry?.text} area rows={8} />
    </>
  );
}
