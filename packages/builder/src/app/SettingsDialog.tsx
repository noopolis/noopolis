// App settings dialog: browser-scoped user preferences rendered inside the shared #dialog host. General holds the
// view preferences, Providers the models agents may run on, Memory the model that searches agent memories (the
// last two load only when opened).
import * as React from "react";
import { Icon, SegmentedTabs, ToggleSwitch } from "../ui/components.ts";
import {
  effectiveCameraTransition,
  lookChoices,
  onLookChange,
  onPreferencesChange,
  prefersReducedMotion,
  qualityChoice,
  readPreferences,
  renderLook,
  setQualityChoice,
  setRenderLook,
  updatePreferences,
  type CameraTransition,
  type QualityChoice,
  type RenderLook,
  type UserPreferences,
} from "../worlds/contract/index.ts";
import { Kicker, openDialog } from "../workbench/shared/index.ts";

const transitionOptions: readonly { id: CameraTransition; label: string; detail: string }[] = [
  { id: "fly", label: "Fly", detail: "Zoom out, travel across the city, and zoom back in on far targets." },
  { id: "cut", label: "Cut", detail: "Quick fade out and back in, like changing the channel." },
];

const qualityOptions: readonly { id: QualityChoice; label: string }[] = [
  { id: "low", label: "Low" },
  { id: "medium", label: "Balanced" },
  { id: "high", label: "High" },
  { id: "auto", label: "Auto" },
];

function handleRadioKey<T extends string>(
  event: React.KeyboardEvent<HTMLButtonElement>,
  options: readonly { id: T }[],
  current: T,
  onSelect: (next: T) => void,
): void {
  const delta = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1
    : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
  if (!delta) return;
  event.preventDefault();
  const index = options.findIndex((o) => o.id === current);
  const next = options[(index + delta + options.length) % options.length];
  if (!next) return;
  onSelect(next.id);
  const group = event.currentTarget.closest('[role="radiogroup"]');
  const buttons = group ? Array.from(group.querySelectorAll<HTMLButtonElement>('[role="radio"]')) : [];
  buttons[options.indexOf(next)]?.focus();
}

export type SettingsTab = "general" | "providers" | "memory";
const TABS = [{ value: "general", label: "General" }, { value: "providers", label: "Providers" }, { value: "memory", label: "Memory" }] as const;
const SUBTITLES: Record<SettingsTab, string> = {
  general: "How worlds look and move in this browser",
  providers: "Models agents may run on. Keys stay in this browser",
  memory: "How agents search what they remember",
};
const providers = (): Promise<typeof import("../workbench/providers/index.ts")> => import("../workbench/providers/index.ts");
const ProvidersPanel = React.lazy(() => providers().then((mod) => ({ default: mod.ProvidersPanel })));
const MemorySettings = React.lazy(() => providers().then((mod) => ({ default: mod.MemorySettings })));

function SettingsDialog({ initial }: { initial: SettingsTab }): React.JSX.Element {
  const [tab, setTab] = React.useState<SettingsTab>(initial);
  const [prefs, setPrefs] = React.useState<UserPreferences>(() => readPreferences());
  const [quality, setQuality] = React.useState<QualityChoice>(() => qualityChoice());
  const [look, setLook] = React.useState<RenderLook>(() => renderLook());
  const reducedMotion = prefersReducedMotion();
  const activeTransition = effectiveCameraTransition(prefs, reducedMotion);

  React.useEffect(() => {
    const offPrefs = onPreferencesChange((next) => setPrefs(next));
    const offLook = onLookChange((next) => setLook(next));
    const syncQuality = (): void => setQuality(qualityChoice());
    window.addEventListener("noopolis-quality", syncQuality);
    return () => {
      offPrefs();
      offLook();
      window.removeEventListener("noopolis-quality", syncQuality);
    };
  }, []);

  function selectTransition(next: CameraTransition): void {
    setPrefs(updatePreferences({ cameraTransition: next }));
  }

  function toggleMinimap(checked: boolean): void {
    setPrefs(updatePreferences({ showMinimap: checked }));
  }

  function selectQuality(next: QualityChoice): void {
    if (next === quality) return;
    setQuality(next);
    setQualityChoice(next);
    window.dispatchEvent(new CustomEvent("noopolis-quality"));
  }

  function selectLook(next: RenderLook): void {
    if (next === look) return;
    setLook(next);
    setRenderLook(next);
  }

  function close(node: Element): void {
    node.closest("dialog")?.close();
  }

  return (
    <div className="app-settings-form" data-settings-tab={tab}>
      <header className="form-head">
        <div className="form-head-who">
          <span className="form-head-avatar" aria-hidden="true">
            <Icon name="cog" />
          </span>
          <div className="form-head-titles">
            <h2 id="form-title">Settings</h2>
            <p className="form-head-sub">{SUBTITLES[tab]}</p>
          </div>
        </div>
        <button type="button" className="icon-btn cancel" aria-label="Close settings" onClick={(e) => close(e.currentTarget)}>
          <Icon name="x" />
        </button>
      </header>

      <div className="form-tabs-bar">
        <SegmentedTabs label="Settings sections" className="agent-modal-tabs" value={tab} options={TABS}
          onChange={(next) => setTab(TABS.find((option) => option.value === next)?.value ?? "general")} />
      </div>
      {tab !== "general" ? (
        <div className="form-body app-settings-body">
          <React.Suspense fallback={<p className="app-settings-note">Loading…</p>}>
            {tab === "providers" ? <ProvidersPanel /> : <MemorySettings onFindModels={() => setTab("providers")} />}
          </React.Suspense>
        </div>
      ) : (
      <div className="form-body app-settings-body">
        <section className="app-settings-card">
          <Kicker>Camera transition</Kicker>
          <div className="sim-segmented app-settings-two" role="radiogroup" aria-label="Camera transition">
            {transitionOptions.map((option) => {
              const active = activeTransition === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  tabIndex={active ? 0 : -1}
                  className={"sim-segment" + (active ? " is-active" : "")}
                  onClick={() => selectTransition(option.id)}
                  onKeyDown={(e) => handleRadioKey(e, transitionOptions, activeTransition, selectTransition)}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
          <p className="app-settings-note">
            {transitionOptions.find((o) => o.id === activeTransition)?.detail}
            {reducedMotion && !prefs.cameraTransition ? " Cut is selected by default for reduced motion." : ""}
          </p>
        </section>

        <section className="app-settings-card">
          <Kicker>Map overlay</Kicker>
          <ToggleSwitch
            label="City minimap"
            description="Show a small overview map in the corner of real cities. Click or drag to move the camera."
            checked={prefs.showMinimap}
            onCheckedChange={toggleMinimap}
          />
        </section>

        <section className="app-settings-card">
          <Kicker>Render look</Kicker>
          <div className="sim-segmented app-settings-three" role="radiogroup" aria-label="Render look">
            {lookChoices.map((option) => {
              const active = look === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  tabIndex={active ? 0 : -1}
                  className={"sim-segment" + (active ? " is-active" : "")}
                  onClick={() => selectLook(option.id)}
                  onKeyDown={(e) => handleRadioKey(e, lookChoices, look, selectLook)}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
          <p className="app-settings-note">{lookChoices.find((o) => o.id === look)?.detail}</p>
        </section>

        <section className="app-settings-card">
          <Kicker>Display quality</Kicker>
          <div className="sim-segmented" role="radiogroup" aria-label="Display quality">
            {qualityOptions.map((option) => {
              const active = quality === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  tabIndex={active ? 0 : -1}
                  className={"sim-segment" + (active ? " is-active" : "")}
                  onClick={() => selectQuality(option.id)}
                  onKeyDown={(e) => handleRadioKey(e, qualityOptions, quality, selectQuality)}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
          <p className="app-settings-note">Visual detail in this browser. The simulation runs the same at every level.</p>
        </section>
      </div>
      )}

      <footer className="form-foot">
        <button type="button" className="button ink" onClick={(e) => close(e.currentTarget)}>Done</button>
      </footer>
    </div>
  );
}

/** Opens the browser settings dialog inside #dialog, on the General, Providers or Memory tab. */
export function openSettingsDialog(tab: SettingsTab = "general"): HTMLDialogElement {
  return openDialog(<SettingsDialog initial={tab} />);
}
