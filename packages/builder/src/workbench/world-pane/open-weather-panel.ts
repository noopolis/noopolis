export const WORLD_MAP_PANEL = ".map-panel";
const frame = (): Promise<void> => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done())));

export async function pressWorldPanelControl(selector: string): Promise<boolean> {
  const target = document.querySelector<HTMLElement>(`${WORLD_MAP_PANEL} ${selector}`);
  target?.click();
  await frame();
  return !!target;
}

/** Session activity on its Systems tab and Services page, where the run's Weather settings are. */
export async function openWeather(): Promise<void> {
  if (!document.querySelector(`${WORLD_MAP_PANEL} .live-panel[data-view="activity"]`)) await pressWorldPanelControl(".live-clock");
  const panel = document.querySelector(WORLD_MAP_PANEL);
  if (!panel) return;
  const systemsTab = () => [...panel.querySelectorAll<HTMLElement>('[role="tab"]')].find(el => el.textContent?.trim() === "Systems");
  const tab = systemsTab() ?? await new Promise<HTMLElement | undefined>(resolve => {
    const observer = new MutationObserver(() => {
      const shown = systemsTab();
      if (shown) finish(shown);
      else if (!panel.querySelector('.live-panel[data-view="activity"]')) finish();
    });
    const timer = setTimeout(() => finish(), 15_000);
    function finish(shown?: HTMLElement): void {
      clearTimeout(timer);
      observer.disconnect();
      resolve(shown);
    }
    observer.observe(panel, { childList: true, subtree: true });
  });
  if (!tab) return;
  tab.click();
  await frame();
  await pressWorldPanelControl('[data-role="services"]');
}
