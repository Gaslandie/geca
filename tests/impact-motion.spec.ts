import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { homeContent } from "../src/content/site";

test("hero : apparition commune, arrêt au clavier et aucune répétition", async ({ page }) => {
  await page.addInitScript(() => {
    const animate = Element.prototype.animate;
    Object.assign(window, { heroRevealCalls: 0, heroReveal: null });
    Element.prototype.animate = function (...args) {
      const animation = animate.apply(this, args);
      if (this.classList.contains("hero-actions")) {
        const state = window as unknown as { heroRevealCalls: number; heroReveal: Animation };
        state.heroRevealCalls++;
        state.heroReveal = animation;
        animation.pause();
        animation.currentTime = 0;
      }
      return animation;
    };
  });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/fr");
  await page.locator(".hero-actions").scrollIntoViewIfNeeded();
  await expect.poll(() => page.evaluate(() =>
    (window as unknown as { heroRevealCalls: number }).heroRevealCalls,
  )).toBe(1);
  const offset = () => page.locator(".hero-actions").evaluate((element) =>
    new DOMMatrixReadOnly(getComputedStyle(element).transform).m42,
  );
  expect(await offset()).toBe(56);
  expect(await page.locator(".hero-actions").evaluate((element) => new DOMMatrixReadOnly(getComputedStyle(element).transform).a)).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const duration = await page.evaluate(() => {
    const animation = (window as unknown as { heroReveal: Animation }).heroReveal;
    const duration = Number(animation.effect!.getComputedTiming().duration);
    animation.currentTime = (animation.effect!.getTiming().delay ?? 0) + duration / 2;
    return duration;
  });
  expect(duration).toBe(1200);
  expect(await offset()).toBeGreaterThan(0);
  expect(await offset()).toBeLessThan(56);
  await page.locator(".hero-actions a").first().focus();
  await expect.poll(offset).toBe(0);
  await page.locator(".home-impact").scrollIntoViewIfNeeded();
  await page.locator(".hero").scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => (window as unknown as { heroRevealCalls: number }).heroRevealCalls)).toBe(1);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(() => page.locator(".hero").evaluate((element) => element.getAnimations({ subtree: true }).length)).toBe(0);
});

for (const width of [320, 768, 1440]) {
  test(`impact ${width}px : grille de résultats, chiffres lisibles et texte agrandi`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/fr");
    const section = page.locator(".home-impact");
    await section.scrollIntoViewIfNeeded();
    const cards = section.locator(".support-stats > div");
    await expect(cards).toHaveCount(4);
    await expect(section.locator(".stat-count")).toHaveText(["35 000", "365 000", "150 000", "84"]);
    await expect(section.locator(".support-stats dt")).toHaveText(["arbres plantés en 2019", "arbres plantés en 2020", "arbres plantés en 2021", "collectivités accompagnées"]);
    await expect(section.locator(".home-impact-details li")).toHaveText([...homeContent.impact.achievements]);
    await expect(section.locator(".impact-photo")).toHaveCount(0);
    const heading = (await section.locator("#impact-title").boundingBox())!;
    const first = (await cards.first().boundingBox())!;
    expect(first.y).toBeGreaterThanOrEqual(heading.y + heading.height);
    const column = (await section.locator(".support-results-panel").boundingBox())!;
    expect(heading.x + heading.width / 2).toBeCloseTo(column.x + column.width / 2, 0);
    const boxes = await cards.evaluateAll(elements => elements.map(element => {
      const box = element.getBoundingClientRect();
      return {left:box.left,right:box.right,top:box.top,bottom:box.bottom};
    }));
    const columns = width < 600 ? 1 : width < 1000 ? 2 : 4;
    expect(new Set(boxes.map(box => box.left)).size).toBe(columns);
    expect(new Set(boxes.map(box => box.top)).size).toBe(4 / columns);
    for (let index = 0; index < boxes.length; index++) for (let other = index + 1; other < boxes.length; other++) {
      const a = boxes[index], b = boxes[other];
      expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top).toBe(true);
    }
    expect((await new AxeBuilder({ page }).include(".home-impact").analyze()).violations).toEqual([]);
    await section.screenshot({ path: `/tmp/geca-impact-new-${width}.png` });
    await page.addStyleTag({ content: ":root { font-size: 200%; }" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test("apparitions : une seule lecture, préférence modifiée et contenu toujours visible", async ({ page }) => {
  await page.addInitScript(() => {
    const animate = Element.prototype.animate;
    const log: Element[] = [];
    Object.assign(window, { gecaMotionCalls: log });
    Element.prototype.animate = function (...args) {
      log.push(this);
      return animate.apply(this, args);
    };
  });
  await page.goto("/fr");
  await page.locator(".home-impact").scrollIntoViewIfNeeded();
  const statCalls = () => page.evaluate(() => (window as unknown as { gecaMotionCalls: Element[] }).gecaMotionCalls.filter(element => element.matches(".home-impact .support-stats > div")).length);
  for (const card of await page.locator(".home-impact .support-stats > div").all()) await card.scrollIntoViewIfNeeded();
  await expect.poll(statCalls).toBe(4);
  expect(await page.locator(".home-impact .support-stats > div").first().evaluate((element) => getComputedStyle(element).opacity)).toBe("1");
  await page.locator(".hero").scrollIntoViewIfNeeded();
  await page.locator(".home-impact").scrollIntoViewIfNeeded();
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  expect(await statCalls()).toBe(4);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(() => page.locator(".home-impact").evaluate((element) => element.getAnimations({ subtree: true }).length)).toBe(0);
  await expect(page.locator(".home-impact .stat-count")).toHaveText(["35 000", "365 000", "150 000", "84"]);
  const before = await statCalls();
  await page.locator(".hero").scrollIntoViewIfNeeded();
  await page.locator(".home-impact").scrollIntoViewIfNeeded();
  expect(await statCalls()).toBe(before);
  expect(await page.locator(".home-impact .support-stats > div").first().evaluate((element) => getComputedStyle(element).opacity)).toBe("1");
  await page.evaluate(() => scrollTo(0, 0));
  if (await page.locator(".menu-toggle").isVisible()) await page.locator(".menu-toggle").click();
  expect(await page.locator(".main-nav").evaluate((element) => getComputedStyle(element).animationName)).toBe("none");
});

for (const mode of ["reduce", "saveData", "unsupported", "noAnimate"] as const) {
  test(`contenu visible sans apparitions : ${mode}`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript((selected) => {
      if (selected === "saveData") Object.defineProperty(navigator, "connection", { value: { saveData: true }, configurable: true });
      if (selected === "unsupported") Object.defineProperty(window, "IntersectionObserver", { value: undefined, configurable: true });
      if (selected === "noAnimate") {
        Object.defineProperty(Element.prototype, "animate", { value: undefined, configurable: true });
        Object.assign(window, { gecaMotionCalls: [] });
        return;
      }
      const animate = Element.prototype.animate;
      const log: string[] = [];
      Object.assign(window, { gecaMotionCalls: log });
      Element.prototype.animate = function (...args) {
        log.push(this.className);
        return animate.apply(this, args);
      };
    }, mode);
    if (mode === "reduce") await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/fr");
    await page.locator(".home-impact").scrollIntoViewIfNeeded();
    await expect(page.locator("#impact-title")).toBeVisible();
    await expect(page.locator(".stat-count")).toHaveText(["35 000", "365 000", "150 000", "84"]);
    expect(await page.evaluate(() => (window as unknown as { gecaMotionCalls: string[] }).gecaMotionCalls)).toEqual([]);
    expect(errors).toEqual([]);
  });
}

for (const [path, selectors] of [
  ["/fr", ".domain, .home-impact .support-stats > div, .project-card, .news-card, .cta-grid > div"],
  ["/fr/a-propos", ".about-since, .about-conviction, .about-purpose-card, .about-steps li, .about-domain-grid li"],
  ["/fr/projets", ".portfolio-project"],
  ["/fr/a-propos/domaines-intervention", ".intervention-detail"],
  ["/fr/contact", ".contact-form-panel"],
  ["/fr/devenir-partenaire", ".partnership-strength-card"],
  ["/fr/a-propos/mission-vision-valeurs", ".mission-value-card"],
]) {
  test(`cartes ${path} : apparition unique, relief et réduction des mouvements`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.addInitScript(() => {
      const animate = Element.prototype.animate;
      const calls = new Map<Element, number>();
      Object.assign(window, { cardMotionCalls: calls });
      Element.prototype.animate = function (...args) {
        calls.set(this, (calls.get(this) ?? 0) + 1);
        return animate.apply(this, args);
      };
    });
    await page.goto(path);
    if (path === "/fr") {
      // Les logos ont leur propre carrousel, sans animation d’apparition supplémentaire.
      const logos = page.locator(".partner-list li");
      await expect(logos).toHaveCount(12);
      await logos.first().scrollIntoViewIfNeeded();
      expect(await logos.evaluateAll(elements => elements.every(el => el.matches('[data-reveal="off"]') &&
        !(window as unknown as { cardMotionCalls: Map<Element, number> }).cardMotionCalls.has(el)))).toBe(true);
    }
    const cards = page.locator(`main :is(${selectors})`);
    expect(await cards.count()).toBeGreaterThan(0);
    for (const card of await cards.all()) {
      await card.scrollIntoViewIfNeeded();
      await expect.poll(() => card.evaluate((element) =>
        (window as unknown as { cardMotionCalls: Map<Element, number> }).cardMotionCalls.get(element) ?? 0,
      )).toBe(1);
      await card.evaluate(async (element) => {
        await Promise.all(element.getAnimations().map((animation) => animation.finished.catch(() => {})));
      });
      expect(await card.evaluate((element) => getComputedStyle(element).opacity)).toBe("1");
      // Le cercle reçoit le contour, les résultats et le formulaire gardent un cadre fixe.
      const fixed = await card.evaluate(el => el.matches(".support-stats > div, .contact-form-panel"));
      if (fixed) {
        const before = await card.evaluate(el => [el.clientWidth, el.clientHeight, getComputedStyle(el).boxShadow]);
        await card.hover();
        expect(await card.evaluate(el => [el.clientWidth, el.clientHeight, getComputedStyle(el).boxShadow])).toEqual(before);
      } else {
        const circle = card.locator(".domain-circle");
        const relief = await circle.count() ? circle : card;
        await relief.hover();
        await expect.poll(() => relief.evaluate(el => getComputedStyle(el).boxShadow)).not.toBe("none");
      }
      await page.mouse.move(0, 0);
    }
    await page.evaluate(() => scrollTo(0, 0));
    await cards.last().scrollIntoViewIfNeeded();
    expect(await cards.last().evaluate((element) =>
      (window as unknown as { cardMotionCalls: Map<Element, number> }).cardMotionCalls.get(element),
    )).toBe(1);
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const card of await cards.all()) {
      expect(await card.evaluate((element) => element.getAnimations().length)).toBe(0);
      expect(await card.evaluate((element) => getComputedStyle(element).transitionDuration)).toBe("0s");
    }
    await page.reload();
    await cards.last().scrollIntoViewIfNeeded();
    expect(await cards.last().evaluate((element) =>
      (window as unknown as { cardMotionCalls: Map<Element, number> }).cardMotionCalls.get(element) ?? 0,
    )).toBe(0);
    await expect(cards.last()).toBeVisible();
  });
}


// Régression des compteurs de la présentation actuelle : results-count.spec.ts.
