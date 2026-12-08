// The page's one form dialog (#dialog): a React root of its own that shows one form at a time.
import * as React from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { drawIcons } from "../../ui/index.ts";
import { FormDialog } from "../../ui/components.ts";
import { withWorlds } from "./worlds.ts";

const roots = new WeakMap<HTMLDialogElement, Root>();

function pageDialog(): HTMLDialogElement {
  const dialog = document.querySelector("#dialog");
  if (!(dialog instanceof HTMLDialogElement)) throw Error("The page has no #dialog.");
  return dialog;
}

function dialogRoot(dialog: HTMLDialogElement): Root {
  const known = roots.get(dialog);
  if (known) return known;
  const root = createRoot(dialog);
  roots.set(dialog, root);
  // A closed dialog holds nothing, so panes that still write the dialog as markup never meet React's nodes.
  dialog.addEventListener("close", () => {
    if (!dialog.open) flushSync(() => root.render(null));
  });
  dialog.addEventListener("click", (event) => {
    if (event.target !== dialog || !roots.has(dialog) || !dialog.querySelector(":scope > form")) return;
    const r = dialog.getBoundingClientRect();
    const outside = event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom;
    // A cancelable cancel event first, as Escape sends, so a form with unsaved changes can ask before it closes.
    if (outside && dialog.dispatchEvent(new Event("cancel", { cancelable: true }))) dialog.close();
  });
  return root;
}

// Shows one form in the page dialog, replacing whatever it showed, and focuses its first field.
export function openDialog(content: React.ReactElement): HTMLDialogElement {
  const dialog = pageDialog();
  if (dialog.open) dialog.close();
  const root = dialogRoot(dialog);
  flushSync(() => root.render(null));
  dialog.replaceChildren();
  dialog.setAttribute("aria-labelledby", "form-title");
  flushSync(() => root.render(content));
  dialog.showModal();
  drawIcons(dialog);
  withWorlds((worlds) => worlds.drawRobotAvatars(dialog));
  const first = dialog.querySelector<HTMLElement>("input:not([type=checkbox]),textarea,select")
    ?? dialog.querySelector<HTMLElement>('[type="submit"]');
  first?.focus();
  return dialog;
}

// A form dialog: the fields, the submit label, what a submit does and an optional Remove action.
export function modal(
  title: string,
  body: React.ReactNode,
  submit: string,
  onSave: (data: FormData) => unknown,
  remove?: (() => void) | null,
  className?: string,
): HTMLDialogElement {
  return openDialog(
    <FormDialog title={title} submit={submit} onSubmit={onSave} onRemove={remove} {...(className ? { className } : {})}>{body}</FormDialog>,
  );
}

// Asks before a change that cannot be undone.
export function confirmChange(title: string, description: string, label: string, done: () => unknown): HTMLDialogElement {
  return modal(title, <p>{description}</p>, label, done);
}
