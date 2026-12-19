// App settings dialog: browser-scoped user preferences rendered inside the shared #dialog host. General holds the
// view preferences, Providers the models agents may run on, Memory the model that searches agent memories (the
// last two load only when opened).
import * as React from "react";
import { Icon, Segmented, SegmentedTabs, SettingsRow, SettingsSection, ToggleSwitch } from "@noopolis/ui/react";
import {
  celShading,
  effectiveCameraTransition,
  lookChoices,
  onLookChange,
  onPreferencesChange,
  prefersReducedMotion,
  qualityChoice,
  readPreferences,
  renderLook,
  setCelShading,
  setQualityChoice,
  setRenderLook,
  updatePreferences,
  type CameraTransition,
  type QualityChoice,
  type RenderLook,
  type UserPreferences,
} from "../worlds/contract/index.ts";
import { openDialog } from "../workbench/shared/index.ts";

const transitionOptions: readonly { id: CameraTransition; label: string; detail: string }[] = [
  { id: "fly", label: "Fly", detail: "Zoom out, travel across the city and zoom back in." },
  { id: "cut", label: "Cut", detail: "A quick fade, like changing the channel." },
];

const qualityOptions: readonly { id: QualityChoice; label: string }[] = [
  { id: "low", label: "Low" },
  { id: "medium", label: "Balanced" },
  { id: "high", label: "High" },
  { id: "auto", label: "Auto" },
];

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
  const [cel, setCel] = React.useState<boolean>(() => celShading());
  const reducedMotion = prefersReducedMotion();
  const activeTransition = effectiveCameraTransition(prefs, reducedMotion);

  React.useEffect(() => {
    const offPrefs = onPreferencesChange((next) => setPrefs(next));
    const offLook = onLookChange((next) => { setLook(next); setCel(celShading()); });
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

  function toggleNames(checked: boolean): void {
    setPrefs(updatePreferences({ showNames: checked }));
  }

  function toggleTechnical(checked: boolean): void {
    setPrefs(updatePreferences({ showTechnical: checked }));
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

  function toggleCel(checked: boolean): void {
    setCel(checked);
    setCelShading(checked);
  }

  function close(node: Element): void {
    node.closest("dialog")?.close();
  }

  return (
    <div className="app-settings-form v33-settings" data-settings-tab={tab}>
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
      <div className="form-body app-settings-body">
        {tab !== "general" ? (
          <React.Suspense fallback={<p className="app-settings-note">Loading…</p>}>
            {tab === "providers" ? <ProvidersPanel /> : <MemorySettings onFindModels={() => setTab("providers")} />}
          </React.Suspense>
        ) : (
          <>
            <SettingsSection title="Camera">
              <SettingsRow label="Transition" description={(transitionOptions.find((o) => o.id === activeTransition)?.detail ?? "")
                + (reducedMotion && !prefs.cameraTransition ? " Cut is the default for reduced motion." : "")}
                control={<Segmented label="Camera transition" value={activeTransition} options={transitionOptions} onChange={selectTransition} />} />
              <SettingsRow label="City minimap" htmlFor="settings-minimap" description="A small map of real cities in the corner. Click or drag it to move the camera."
                control={<ToggleSwitch bare id="settings-minimap" label="City minimap" checked={prefs.showMinimap} onCheckedChange={toggleMinimap} />} />
            </SettingsSection>
            <SettingsSection title="Display">
              <SettingsRow label="Names" htmlFor="settings-names" description="Show the name over each agent and named body in every world."
                control={<ToggleSwitch bare id="settings-names" label="Names" checked={prefs.showNames} onCheckedChange={toggleNames} />} />
              <SettingsRow label="Render look" description={lookChoices.find((o) => o.id === look)?.detail}
                control={<Segmented label="Render look" value={look} options={lookChoices} onChange={selectLook} />} />
              <SettingsRow label="Cel shading" htmlFor="settings-cel"
                description={look === "detailed" ? "Ink outlines and flat bands of light. Works with the Current and Pixel looks."
                  : "Ink outlines and flat bands of light that keep each surface's colour. Names and signs stay sharp."}
                control={<ToggleSwitch bare id="settings-cel" label="Cel shading" checked={cel} disabled={look === "detailed"} onCheckedChange={toggleCel} />} />
              <SettingsRow label="Quality" description="Visual detail in this browser. The simulation runs the same at every level."
                control={<Segmented label="Display quality" value={quality} options={qualityOptions} onChange={selectQuality} />} />
            </SettingsSection>
            <SettingsSection title="Advanced">
              <SettingsRow label="Technical details" htmlFor="settings-technical"
                description="Show simulation steps, engine names and file names in the session and timeline panels."
                control={<ToggleSwitch bare id="settings-technical" label="Technical details" checked={prefs.showTechnical} onCheckedChange={toggleTechnical} />} />
            </SettingsSection>
          </>
        )}
      </div>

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
