import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { contactContent, identity, locales, supportActions } from "../src/content/site";

for (const locale of locales) {
  test(`carte ${locale} : activation explicite et itinéraire public`, async ({ page }) => {
    const external: string[] = [];
    page.on("request", (request) => {
      if (new URL(request.url()).origin !== "http://127.0.0.1:3000") external.push(request.url());
    });
    await page.route("https://www.openstreetmap.org/export/embed.html?**", (route) => route.fulfill({
      contentType: "text/html", body: "<!doctype html><html lang='fr'><title>Carte de test</title><body>Carte du quartier</body></html>",
    }));
    await page.goto(`/${locale}/contact`);
    const map = page.getByRole("region", { name: contactContent[locale].map.title, exact: true });
    await map.scrollIntoViewIfNeeded();
    await expect(map.locator("iframe")).toHaveCount(0);
    expect(external).toEqual([]);
    const directions = map.getByRole("link", { name: contactContent[locale].map.directions });
    const destination = new URL((await directions.getAttribute("href"))!);
    expect(destination.origin).toBe("https://www.google.com");
    expect(destination.searchParams.get("destination")).toBe(identity.address.fr);
    await expect(directions).toHaveAttribute("rel", "noopener noreferrer");
    await map.getByRole("button", { name: contactContent[locale].map.show }).focus();
    await page.keyboard.press("Enter");
    const frame = map.locator("iframe");
    await expect(frame).toBeFocused();
    await expect(frame).toHaveAttribute("referrerpolicy", "no-referrer");
    await expect(frame).toHaveAttribute("title", contactContent[locale].map.description);
    const mapParams = new URL((await frame.getAttribute("src"))!).searchParams;
    expect(mapParams.has("marker")).toBe(false);
    // La vue doit contenir le secteur de Sangoyah, sans le présenter comme le bureau GECA.
    const [west, south, east, north] = mapParams.get("bbox")!.split(",").map(Number);
    expect(-13.5827844).toBeGreaterThan(west);
    expect(-13.5827844).toBeLessThan(east);
    expect(9.6162278).toBeGreaterThan(south);
    expect(9.6162278).toBeLessThan(north);
    expect(external.every((url) => url.startsWith("https://www.openstreetmap.org/export/embed.html?"))).toBe(true);
  });
}

// Aucun appel réel. Les deux routes Laravel sont simulées avant le premier focus.
async function simulateContact(page: Page) {
  const endpoint = "http://127.0.0.1:8000/contact-public";
  const headers = {
    "Access-Control-Allow-Origin": "http://127.0.0.1:3000",
    "Access-Control-Allow-Headers": "Content-Type, Accept",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  };
  const state = { tokens: 0, posts: [] as unknown[], unexpected: [] as string[], status: 200, sent: true };
  await page.route("**/*", route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin === "http://127.0.0.1:3000" && req.method() === "GET") return route.continue();
    if (url.href === endpoint + "/jeton" && req.method() === "GET") {
      state.tokens++;
      return route.fulfill({ headers, json: { token: "a".repeat(64) } });
    }
    if (url.href === endpoint && req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (url.href === endpoint && req.method() === "POST") {
      state.posts.push(req.postDataJSON());
      return route.fulfill({ headers, status: state.status, json: { sent: state.sent } });
    }
    state.unexpected.push(req.method() + " " + url.pathname);
    return route.abort();
  });
  return state;
}

for (const locale of locales) {
  test(`contact ${locale} : validation, envoi simulé unique et effacement après confirmation`, async ({ page, request }) => {
    const text = contactContent[locale];
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    const state = await simulateContact(page);
    await page.goto(`/${locale}/contact`);
    const form = page.getByRole("form", { name: text.form.title });
    const submit = form.getByRole("button", { name: locale === "fr" ? "Envoyer le message" : "Send message" });
    await expect(submit).toBeEnabled();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(text.title);
    await expect(page.locator('.contact-mail-details a[href^="mailto:"]')).toHaveAttribute("href", `mailto:${identity.email}`);
    await expect(page.locator('.contact-mail-details a[href^="https:"]')).toHaveAttribute("href", supportActions.whatsappHref);
    await expect(page.locator(".contact-mail-details address")).toHaveText(identity.address[locale]);
    await expect(form.locator("input:invalid, textarea:invalid, select:invalid")).toHaveCount(4);
    await submit.click();
    await expect(form.locator("#contact-name")).toBeFocused();
    await form.locator("#contact-name").fill("Aïssatou O’Connor 王");
    await form.locator("#contact-email").fill("adresse-invalide");
    await form.locator("#contact-reason").selectOption("partnership");
    await form.locator("#contact-message").fill("Message de démonstration.");
    await submit.click();
    await expect(form.locator("#contact-email")).toBeFocused();
    expect(await form.locator("#contact-email").evaluate((el: HTMLInputElement) => el.validity.typeMismatch)).toBe(true);
    await form.locator("#contact-email").fill("exemple@example.com");
    await form.locator("#contact-message").fill("Court");
    await submit.click();
    await expect(form.locator("#contact-message")).toBeFocused();
    const message = "<script>window.contactInjected = true</script>\nNotre idée de projet.";
    await form.locator("#contact-message").fill(message);
    expect(state.posts).toEqual([]);
    expect((await new AxeBuilder({ page }).include(".contact-form").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
    await expect.poll(() => state.tokens).toBe(1);
    await submit.click();
    await expect(form.locator(".contact-submit")).toBeDisabled();
    await expect(form.getByRole("status")).toHaveText(locale === "fr" ? "Votre message a été envoyé à GECA." : "Your message has been sent to GECA.");
    expect(state.posts).toEqual([{
      name: "Aïssatou O’Connor 王", email: "exemple@example.com", reason: "partnership",
      organization: "", website: "", message, token: "a".repeat(64),
    }]);
    for (const field of ["name", "email", "message", "reason"]) await expect(form.locator(`[name=${field}]`)).toHaveValue("");
    expect(await page.evaluate(() => "contactInjected" in window)).toBe(false);
    expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
    expect(state.unexpected).toEqual([]);
    expect(errors).toEqual([]);
    expect((await request.post("/api/contact", { data: { message: "Essai refusé" } })).status()).toBe(404);
  });
}

test("contact : limites, refus du serveur et absence de fausse confirmation", async ({ page }) => {
  const state = await simulateContact(page);
  await page.goto("/fr/contact");
  const form = page.locator(".contact-form");
  for (const [name, limit] of Object.entries({ name: 100, email: 254, organization: 160, message: 3000 })) {
    await expect(form.locator(`[name=${name}]`)).toHaveAttribute("maxlength", String(limit));
  }
  await expect(form.locator("option")).toHaveCount(4);
  expect(await form.locator("option").evaluateAll(options => options.map(option => (option as HTMLOptionElement).value)))
    .toEqual(["", "partnership", "project", "other"]);
  await form.locator("#contact-name").fill("Exemple GECA");
  await form.locator("#contact-email").fill("exemple@example.test");
  await form.locator("#contact-reason").selectOption("project");
  const message = "Message de test technique.";
  await form.locator("#contact-message").fill(message);
  state.sent = false;
  for (const [status, error] of [[422, "Le message n’a pas été envoyé"], [429, "Trop de demandes"], [200, "L’envoi est indisponible"]] as const) {
    state.status = status;
    await form.locator(".contact-submit").click();
    await expect(form.getByRole("status")).toContainText(error);
    await expect(form.locator("#contact-message")).toHaveValue(message);
    await expect(form.locator("#contact-name")).toHaveValue("Exemple GECA");
  }
  expect(state.posts).toHaveLength(3);
  expect(state.tokens).toBe(3);
  expect(state.unexpected).toEqual([]);
});

for (const width of [320, 375, 768, 1024, 1440]) {
  test(`contact ${width}px : disposition, photos et accessibilité`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    // Mesurer la disposition au repos, pas au milieu de l’apparition de 12 px.
    // Les mouvements et leur arrêt au focus sont vérifiés dans les tests dédiés.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/fr/contact");
    await expect(page.locator(".contact-submit")).toBeEnabled();
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const introduction = (await page.locator(".contact-mail-details").boundingBox())!;
    const form = (await page.locator(".contact-form-panel").boundingBox())!;
    const frame = (await page.locator(".header-inner").boundingBox())!;
    for (const section of await page.locator("#main-content > section, .contact-forest, #main-content .container, .site-footer .container").all()) {
      const box = (await section.boundingBox())!;
      expect(box.x).toBeCloseTo(frame.x, 0);
      expect(box.width).toBeCloseTo(frame.width, 0);
    }
    const footer = (await page.locator(".site-footer").boundingBox())!;
    expect(footer.x).toBe(0);
    expect(footer.width).toBe(width);
    const gap = 40;
    if (width >= 768) {
      expect(introduction.y).toBeCloseTo(form.y, 0);
      expect(form.width / introduction.width).toBeCloseTo(width >= 1000 ? 1.2 : 1, 1);
      expect(form.x).toBeCloseTo(introduction.x + introduction.width + gap, 0);
    } else {
      expect(form.x).toBeCloseTo(introduction.x, 0);
      expect(form.width).toBeCloseTo(introduction.width, 0);
      expect(form.y).toBeCloseTo(introduction.y + introduction.height + gap, 0);
    }
    await expect(page.locator("main .temporary-image-label")).toHaveCount(0);
    for (const image of await page.locator("main img").all()) {
      await image.scrollIntoViewIfNeeded();
      await expect.poll(() => image.evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0)).toBe(true);
    }
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.evaluate(() => { (document.activeElement as HTMLElement)?.blur(); window.scrollTo(0, 0); });
    await page.screenshot({ path: `/tmp/geca-contact-${width}.png`, fullPage: true });
    await page.addStyleTag({ content: "html { font-size: 200%; }" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test("contact : sans JavaScript, saisie désactivée et coordonnées disponibles", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("http://127.0.0.1:3000/fr/contact");
  await expect(page.locator("#contact-name")).toBeDisabled();
  await expect(page.locator(".contact-submit")).toBeDisabled();
  await expect(page.getByText("Activez JavaScript pour envoyer le formulaire, ou écrivez-nous par e-mail.", { exact: true })).toBeVisible();
  await expect(page.locator('.contact-mail-details a[href^="mailto:"]')).toHaveAttribute("href", `mailto:${identity.email}`);
  await context.close();
});

test("contact : choix au clavier et passage FR vers EN", async ({ page }) => {
  await simulateContact(page);
  await page.goto("/fr/contact");
  const reason = page.getByRole("combobox");
  await expect(reason).toBeEnabled();
  await reason.focus();
  await page.keyboard.press("ArrowDown");
  await expect(reason).toHaveValue("partnership");
  await page.keyboard.press("ArrowDown");
  await expect(reason).toHaveValue("project");
  if (await page.locator(".menu-toggle").isVisible()) {
    await page.locator(".menu-toggle").focus();
    await page.keyboard.press("Enter");
  }
  const english = page.getByRole("link", { name: "EN", exact: true });
  await expect(english).toHaveAttribute("href", "/en/contact");
  await english.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/en\/contact$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(contactContent.en.title);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});
