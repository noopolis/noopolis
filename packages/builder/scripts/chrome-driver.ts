// The one way browser tests start headless Chrome. They skip unless NOOPOLIS_PLAYWRIGHT names the Playwright
// package (`pnpm test:browser` sets it). Two variables reproduce a slow CI machine locally:
// NOOPOLIS_CPU_THROTTLE=4 slows every page's main thread fourfold through CDP, and NOOPOLIS_SWIFTSHADER=1
// draws WebGL in software like GitHub's ubuntu runners. NOOPOLIS_GPU=1 draws WebGL on a Linux machine's GPU through
// ANGLE's Vulkan backend, where headless Chrome otherwise falls back to software (the CI runner's NVIDIA card).
import type { Browser, BrowserContext, LaunchOptions, Page } from "playwright-core";

export const driver = process.env.NOOPOLIS_PLAYWRIGHT;
const throttle = Number(process.env.NOOPOLIS_CPU_THROTTLE) || 1;
/** Whether the pages draw in software, as on GitHub's machines. */
export const softwareGl = !!process.env.NOOPOLIS_SWIFTSHADER;
// Only WebGL moves to Vulkan. The Vulkan feature would also move Chrome's own compositor there, which finds no
// surface to present to in headless mode and loses every page's WebGL context before its first draw.
export const gpuGl = !!process.env.NOOPOLIS_GPU && !softwareGl;
/** The look a page opens in while nothing in it chose one (`vitest.browser.config.ts` names the plain one for software
 *  graphics). An address, a saved setting or a pin still wins, and a page without storage keeps the visitor's default. */
const openingLook = process.env.NOOPOLIS_LOOK;
const timeoutFactor = Math.max(1, Number(process.env.NOOPOLIS_TIMEOUT_FACTOR) || 1);
/** The whole-test limit of a real-city test: `ms` with a graphics card. Software graphics draws one Amsterdam frame in 5
 *  to 30 s, so there it is the 300 s the other Amsterdam tests have, times the software factor like every limit. */
export const cityLimit = (ms: number): number => softwareGl ? 300_000 : ms;
const patchedProtos = new WeakSet<object>();
const PAGE_TIMEOUT_METHODS = ["waitForFunction", "waitForSelector", "goto", "reload", "screenshot"] as const;
const LOCATOR_TIMEOUT_METHODS = [
  "waitFor", "click", "dblclick", "tap", "screenshot", "fill", "selectOption",
  "hover", "press", "focus", "check", "uncheck", "innerText", "textContent", "getAttribute",
] as const;

function patchTimeoutOptions(proto: object, methods: readonly string[]): void {
  if (patchedProtos.has(proto)) return;
  patchedProtos.add(proto);
  const record = proto as Record<string, unknown>;
  for (const name of methods) {
    const orig = record[name];
    if (typeof orig !== "function") continue;
    record[name] = function (this: unknown, ...args: unknown[]) {
      const idx = name === "waitForFunction" ? 2 : args.length - 1;
      const opt = idx >= 0 ? args[idx] : undefined;
      if (opt && typeof opt === "object" && "timeout" in opt) {
        const timeout = (opt as { timeout?: unknown }).timeout;
        if (typeof timeout === "number" && Number.isFinite(timeout) && timeout > 0) {
          const next = [...args];
          next[idx] = { ...opt, timeout: Math.round(timeout * timeoutFactor) };
          return (orig as (...a: unknown[]) => unknown).apply(this, next);
        }
      }
      return (orig as (...a: unknown[]) => unknown).apply(this, args);
    };
  }
}
// On macOS, headless Chrome's Metal compositor stalls rAF against ANGLE SwiftShader unless GPU compositing is off;
// Linux headless Chrome composites SwiftShader natively and runs 5-10x slower with --disable-gpu-compositing.
const swiftshaderSwitches = process.platform === "darwin"
  ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-gpu-compositing"]
  : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
const glSwitches = softwareGl ? swiftshaderSwitches
  : gpuGl ? ["--use-angle=vulkan", "--enable-gpu", "--ignore-gpu-blocklist"] : [];

// The features Playwright 1.65 disables. Chrome honours only the last --disable-features switch, so adding one
// means repeating Playwright's list and dropping its own switch; chrome-driver.test.ts fails when the list drifts.
export const playwrightDisabledFeatures = ["AvoidUnnecessaryBeforeUnloadCheckSync", "DestroyProfileOnBrowserClose",
  "HttpsUpgrades", "HttpsFirstBalancedModeAutoEnable", "LensOverlay", "MediaRouter", "PaintHolding",
  "ThirdPartyStoragePartitioning", "AvoidCorsURLLoaderRestartOnRedirect", "TcpPortRandomizationWin", "OptimizationHints",
  "NetworkTimeServiceQuerying", "AimEnabled", "PreconnectToSearch", "msForceBrowserSignIn",
  "msEdgeUpdateLaunchServicesPreferredVersion"];
// On macOS, branded Chrome copies its app bundle into a code-sign clone at every launch. Under a full suite a clone
// is sometimes missing its framework and Chrome aborts in dyld before Playwright connects, so tests skip the clone.
const disabledFeatures = process.platform === "darwin" ? [...playwrightDisabledFeatures, "MacAppCodeSignClone"] : [];

async function preparePage(page: Page): Promise<Page> {
  if (timeoutFactor > 1) {
    // eslint-disable-next-line no-restricted-properties -- raise defaults by the single software-GL factor
    page.setDefaultTimeout(Math.round(30_000 * timeoutFactor));
    page.setDefaultNavigationTimeout(Math.round(30_000 * timeoutFactor));
    patchTimeoutOptions(Object.getPrototypeOf(page) as object, PAGE_TIMEOUT_METHODS);
    patchTimeoutOptions(Object.getPrototypeOf(page.locator("body")) as object, LOCATOR_TIMEOUT_METHODS);
  }
  if (throttle > 1)
    await (await page.context().newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: throttle });
  return page;
}

const plainContexts = throttle <= 1 && timeoutFactor <= 1 && !openingLook;

async function watch(context: BrowserContext): Promise<BrowserContext> {
  if (openingLook) await context.addInitScript((look) => {
    try { if (localStorage.getItem("noopolis.look") === null) localStorage.setItem("noopolis.look", look); } catch { /* no storage here */ }
  }, openingLook);
  const newPage = context.newPage.bind(context);
  context.newPage = async () => preparePage(await newPage());
  return context;
}

// Headless Chrome on Linux gives a reloaded file:// page the localStorage of an earlier document about half the
// time (often none), so a reload lands on the home page with an empty workspace. Treating file:// pages as one
// origin keeps every reload on the storage the previous document wrote. A second tab still opens without it about one
// time in sixteen, and never on a web address: a test with two tabs serves the build (static-site-driver.ts).
const fileOrigin = ["--allow-file-access-from-files"];

function chromeArgs(options: LaunchOptions, gl: "env" | "software" = "env", allowFileAccess = true): { args: string[]; ignoreDefaultArgs?: string[] } {
  const args = ["--use-mock-keychain", "--password-store=basic", ...options.args ?? [], ...(allowFileAccess ? fileOrigin : []),
    ...gl === "software" ? swiftshaderSwitches : glSwitches];
  return disabledFeatures.length ? {
    ignoreDefaultArgs: ["--disable-features=" + playwrightDisabledFeatures.join(",")],
    args: [...args, "--disable-features=" + disabledFeatures.join(",")],
  } : { args };
}

/** Chrome on a real profile in `dir` (a fresh temporary folder): unlike a plain launch's incognito context, its
 * storage quota holds a downloaded model in the browser cache. */
export async function launchChromeProfile(dir: string, options: LaunchOptions = {}): Promise<BrowserContext> {
  const { chromium } = (await import(driver ?? "playwright-core")) as typeof import("playwright-core");
  const context = await chromium.launchPersistentContext(dir, { ...options, ...chromeArgs(options), channel: "chrome", headless: true });
  if (plainContexts) return context;
  for (const page of context.pages()) await preparePage(page);
  return watch(context);
}

/** `gl: "software"` draws in SwiftShader whatever the environment asks, for renders compared pixel by pixel. */
export async function launchChrome(options: LaunchOptions = {}, gl: "env" | "software" = "env", allowFileAccess = true): Promise<Browser> {
  const { chromium } = (await import(driver ?? "playwright-core")) as typeof import("playwright-core");
  const features = chromeArgs(options, gl, allowFileAccess);
  const browser = await chromium.launch({ ...options, ...features, channel: "chrome", headless: true });
  if (plainContexts) return browser;
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (contextOptions) => watch(await newContext(contextOptions));
  browser.newPage = async (pageOptions) => {
    const context = await browser.newContext(pageOptions);
    const page = await context.newPage();
    Object.defineProperty(page, "close", { value: async () => context.close() });
    return page;
  };
  return browser;
}
