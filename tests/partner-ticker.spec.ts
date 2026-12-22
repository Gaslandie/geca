import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { homeContent } from "../src/content/site";

for (const width of [320, 768, 1440]) {
  test(`bandeau ${width}px : noms authentiques, pause et logos conservés`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/fr");
    const ticker = page.locator(".partner-ticker");
    await ticker.scrollIntoViewIfNeeded();
    await expect(ticker).toHaveAttribute("data-enabled", "true");
    await expect(ticker.locator("ul").first().locator("li")).toHaveText(homeContent.partners.items.map(partner => partner.name));
    await expect(ticker.locator("img")).toHaveCount(0);
    await expect(page.locator(".partners .partner-logo")).toHaveCount(12);
    const track = ticker.locator(".partner-ticker-track");
    const pause = ticker.getByRole("button");
    await expect(track).toHaveCSS("animation-duration", "180s");
    await expect(pause).toHaveCount(1);
    await page.mouse.move(0, 0);
    await expect(ticker).toBeInViewport();
    await expect(track).toHaveCSS("animation-play-state", "running");
    await pause.focus();
    await expect(pause).toBeFocused();
    await expect(track).toHaveCSS("animation-play-state", "paused");
    await page.keyboard.press("Tab");
    await expect(pause).not.toBeFocused();

    // Tab peut faire défiler la page. Vérifier la reprise dans la zone visible.
    await ticker.scrollIntoViewIfNeeded();
    await expect(ticker).toBeInViewport();
    await expect(track).toHaveCSS("animation-play-state", "running");

    // Un bandeau sorti de l’écran doit s’arrêter même sans pause manuelle.
    await page.locator(".site-footer").scrollIntoViewIfNeeded();
    await expect(ticker).not.toBeInViewport();
    await expect(ticker).toHaveAttribute("data-paused", "true");
    await expect(track).toHaveCSS("animation-play-state", "paused");
    await ticker.scrollIntoViewIfNeeded();
    await expect(ticker).toBeInViewport();
    await expect(ticker).toHaveAttribute("data-paused", "false");
    await expect(track).toHaveCSS("animation-play-state", "running");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(ticker).toHaveAttribute("data-enabled", "false");
    await expect(ticker.getByRole("button")).toHaveCount(0);
    await page.addStyleTag({ content: ":root {font-size:200%}" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect((await new AxeBuilder({ page }).include(".partner-ticker").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
  });
}

test("bandeau sans JavaScript : liste entière et une seule lecture des noms", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: {width:320,height:900} });
  const page = await context.newPage();
  await page.goto("http://127.0.0.1:3000/fr");
  const ticker = page.locator(".partner-ticker");
  await expect(ticker).toHaveAttribute("data-enabled", "false");
  await expect(ticker.locator(".partner-ticker-copy")).toBeHidden();
  await expect(ticker.getByRole("listitem")).toHaveText(homeContent.partners.items.map(partner => partner.name));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await context.close();
});

test("tactile : mise en pause et reprise effective du bandeau sans autre appui", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 }, hasTouch: true, reducedMotion: "no-preference" });
  await page.goto("http://127.0.0.1:3000/fr");
  const ticker = page.locator(".partner-ticker");
  const button = ticker.getByRole("button");
  const track = ticker.locator(".partner-ticker-track");
  await button.tap();
  await expect(button).toHaveAccessibleName("Reprendre — les noms des partenaires");
  await expect(track).toHaveCSS("animation-play-state", "paused");
  await button.tap();
  await expect(button).toHaveAccessibleName("Pause — les noms des partenaires");
  await expect(track).toHaveCSS("animation-play-state", "running");
  const position = () => track.evaluate(el => el.getBoundingClientRect().left);
  const start = await position();
  await expect.poll(position).toBeLessThan(start - 1);
  await page.close();
});
