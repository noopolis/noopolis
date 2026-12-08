// Run settings for a mind society. The key stays in this closure.

export interface MindRunPublic {
  model: string;
  hasKey: boolean;
}

export interface MindRunConfig {
  setModel(model: string): void;
  setKey(key: string): void;
  /** Safe to log, store or put in a URL. */
  snapshot(): MindRunPublic;
  /** Only the society worker may take the key. */
  keyForWorker(): string;
  /** A form the builder can mount. The key field is never copied into a data attribute. */
  mount(parent: ParentNode): HTMLFormElement;
}

export function createMindRunConfig(initialModel = ""): MindRunConfig {
  let model = initialModel;
  let key = "";
  return {
    setModel(next: string) { model = next; },
    setKey(next: string) { key = next; },
    snapshot: () => ({ model, hasKey: key.length > 0 }),
    keyForWorker: () => key,
    mount(parent: ParentNode) {
      const form = document.createElement("form");
      form.setAttribute("aria-label", "Mind run");
      const modelField = document.createElement("input");
      modelField.name = "model";
      modelField.value = model;
      const keyField = document.createElement("input");
      keyField.name = "key";
      keyField.type = "password";
      keyField.autocomplete = "off";
      form.append(modelField, keyField);
      form.addEventListener("change", () => {
        model = modelField.value;
        key = keyField.value;
      });
      parent.append(form);
      return form;
    },
  };
}
