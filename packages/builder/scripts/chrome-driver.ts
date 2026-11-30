// The one way browser tests start headless Chrome. They skip unless NOOPOLIS_PLAYWRIGHT names the Playwright
// package (`pnpm test:browser` sets it). Two variables reproduce a slow CI machine locally:
// NOOPOLIS_CPU_THROTTLE=4 slows every page's main thread fourfold through CDP, and NOOPOLIS_SWIFTSHADER=1
// draws WebGL in software like GitHub's ubuntu runners.
import type { Browser, BrowserContext, LaunchOptions, Page } from "playwright-core";

export const driver = process.env.NOOPOLIS_PLAYWRIGHT;
const throttle = Number(process.env.NOOPOLIS_CPU_THROTTLE) || 1;
const softwareGl = !!process.env.NOOPOLIS_SWIFTSHADER;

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

export async function launchChrome(options: LaunchOptions = {}): Promise<Browser> {
  const { chromium } = (await import(driver ?? "playwright-core")) as typeof import("playwright-core");
  const args = [...options.args ?? [], ...softwareGl ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : []];
  const browser = await chromium.launch({ ...options, args, channel: "chrome", headless: true });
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
