// The one way browser tests start headless Chrome. They skip unless NOOPOLIS_PLAYWRIGHT names the Playwright
// package (`pnpm test:browser` sets it). Two variables reproduce a slow CI machine locally:
// NOOPOLIS_CPU_THROTTLE=4 slows every page's main thread fourfold through CDP, and NOOPOLIS_SWIFTSHADER=1
// draws WebGL in software like GitHub's ubuntu runners. NOOPOLIS_GPU=1 draws WebGL on a Linux machine's GPU through
// ANGLE's Vulkan backend, where headless Chrome otherwise falls back to software (the CI runner's NVIDIA card).
import type { Browser, BrowserContext, LaunchOptions, Page } from "playwright-core";

export const driver = process.env.NOOPOLIS_PLAYWRIGHT;
const throttle = Number(process.env.NOOPOLIS_CPU_THROTTLE) || 1;
const softwareGl = !!process.env.NOOPOLIS_SWIFTSHADER;
// Only WebGL moves to Vulkan. The Vulkan feature would also move Chrome's own compositor there, which finds no
// surface to present to in headless mode and loses every page's WebGL context before its first draw.
export const gpuGl = !!process.env.NOOPOLIS_GPU && !softwareGl;
const glSwitches = softwareGl ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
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

async function throttled(page: Page): Promise<Page> {
  if (throttle > 1)
    await (await page.context().newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: throttle });
  return page;
}

function watch(context: BrowserContext): BrowserContext {
  const newPage = context.newPage.bind(context);
  context.newPage = async () => throttled(await newPage());
  return context;
}

// Headless Chrome on Linux gives a reloaded file:// page the localStorage of an earlier document about half the
// time (often none), so a reload lands on the home page with an empty workspace. Treating file:// pages as one
// origin keeps every reload on the storage the previous document wrote.
const fileOrigin = ["--allow-file-access-from-files"];

function chromeArgs(options: LaunchOptions, gl: "env" | "software" = "env"): { args: string[]; ignoreDefaultArgs?: string[] } {
  const args = ["--use-mock-keychain", "--password-store=basic", ...options.args ?? [], ...fileOrigin,
    ...gl === "software" ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : glSwitches];
  return disabledFeatures.length ? {
    ignoreDefaultArgs: ["--disable-features=" + playwrightDisabledFeatures.join(",")],
    args: [...args, "--disable-features=" + disabledFeatures.join(",")],
  } : { args };
}

/** Chrome on a real profile in `dir` (a fresh temporary folder): unlike a plain launch's incognito context, its
 * storage quota holds a downloaded model in the browser cache. */
export async function launchChromeProfile(dir: string, options: LaunchOptions = {}): Promise<BrowserContext> {
  const { chromium } = (await import(driver ?? "playwright-core")) as typeof import("playwright-core");
  return chromium.launchPersistentContext(dir, { ...options, ...chromeArgs(options), channel: "chrome", headless: true });
}

/** `gl: "software"` draws in SwiftShader whatever the environment asks, for renders compared pixel by pixel. */
export async function launchChrome(options: LaunchOptions = {}, gl: "env" | "software" = "env"): Promise<Browser> {
  const { chromium } = (await import(driver ?? "playwright-core")) as typeof import("playwright-core");
  const features = chromeArgs(options, gl);
  const browser = await chromium.launch({ ...options, ...features, channel: "chrome", headless: true });
  if (throttle <= 1) return browser;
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
