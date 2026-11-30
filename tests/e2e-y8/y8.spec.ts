import { expect, test, type Page } from '@playwright/test';
import type {} from '../shared/hooks';

declare global {
  interface Window {
    __y8: { calls: string[]; mode: 'viewed' | 'noAd' | 'dismissed'; hold: boolean; finish?: () => void };
  }
}

const Y8_SDK = 'https://cdn.y8.com/minimal-sdk/2-0/y8.min.js';

/**
 * stand-in for y8.min.js: fires `y8sdk.ready` on load (and again on emitReadyEvent); showAd() records the call (and
 * whether init() came first), then plays the documented callbacks: beforeAd → (reward: adViewed / adDismissed) →
 * afterAd → adBreakDone, or only adBreakDone({ breakStatus: 'noAdPreloaded' })
 */
const STUB = `(() => {
  const g = (window.__y8 = window.__y8 || { calls: [], mode: 'viewed', hold: false });
  let inited = false;
  const sdk = {
    init(app, ad) { g.calls.push('init:' + app.appId + ':' + app.autoLogin + ':' + ad.gameId + ':' + ad.preloadAdBreaks + ':' + ad.sound); inited = true; setTimeout(() => ad.onReady && ad.onReady(), 0); },
    onAuth(cb) { setTimeout(() => cb(null, null), 0); },
    showAd(o) {
      g.calls.push((inited ? '' : 'BEFORE-INIT:') + o.type);
      return new Promise((res) => {
        if (g.mode === 'noAd') { o.adBreakDone && o.adBreakDone({ breakStatus: 'noAdPreloaded' }); return res(); }
        const play = () => {
          o.beforeAd && o.beforeAd();
          g.finish = () => {
            if (o.type === 'reward') (g.mode === 'viewed' ? o.adViewed : o.adDismissed)();
            o.afterAd && o.afterAd();
            o.adBreakDone && o.adBreakDone({ breakStatus: g.mode });
            res();
          };
          if (!g.hold) setTimeout(g.finish, 300);
        };
        if (o.type === 'reward') o.beforeReward(play); else play();
      });
    },
  };
  const ready = () => window.dispatchEvent(new Event('y8sdk.ready'));
  window.y8 = { sdk: () => sdk, emitReadyEvent: ready };
  ready();
})();`;

async function boot(page: Page, sdk: 'stub' | 'blocked' = 'stub') {
  // a controllable clock (it runs normally; fastForward() jumps over the 180 s ad gaps)
  await page.clock.install();
  const errors: string[] = [];
  const requests: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !(sdk === 'blocked' && /Failed to load resource/.test(m.text()))) errors.push(m.text());
  });
  page.on('request', (r) => requests.push(r.url()));
  await page.route(Y8_SDK, (r) => (sdk === 'stub' ? r.fulfill({ contentType: 'application/javascript', body: STUB }) : r.abort()));
  await page.goto('/?fresh&menu');
  await page.waitForSelector('body[data-ready="1"]');
  return { errors, requests };
}

const state = (page: Page) => page.evaluate(() => window.__mjg.state());
const calls = (page: Page) => page.evaluate(() => (window.__y8?.calls ?? []).slice(1));

async function playPairs(page: Page, n: number) {
  for (let k = 0; k < n; k++) {
    const r0 = (await state(page)).remaining!;
    const pr = (await page.evaluate(() => window.__mjg.pair()))!;
    for (const [x, y] of pr) {
      if (page.viewportSize()!.width < 600) await page.touchscreen.tap(x, y);
      else await page.mouse.click(x, y);
    }
    await expect.poll(() => state(page).then((s) => s.remaining)).toBe(r0 - 2);
  }
}

test('y8.min.js from the CDN once (async, in <head>), initialized with the App ID + Game ID, no ad before Play, no other portal', async ({ page }) => {
  const { errors, requests } = await boot(page);
  await expect(page.locator('[data-testid=play]')).toBeVisible();
  expect(await page.locator(`head script[src="${Y8_SDK}"][async]`).count()).toBe(1);
  expect(requests.filter((u) => u === Y8_SDK)).toHaveLength(1);
  expect(requests.some((u) => /crazygames|gamedistribution|gamepix|playgama|gamemonetize|googlesyndication/i.test(u))).toBe(false);
  await expect.poll(() => page.evaluate(() => window.__y8.calls)).toEqual(['init:6af4b118ca1c6869a74e0363:true:292543:on:on']);
  expect(errors).toEqual([]);
});

test('180 s rule: no start ad in the first 180 s; then one ad (paused + muted) per 180 s at most, never after every board; never before init', async ({ page }) => {
  const { errors } = await boot(page);
  // Play within the first 180 s after the game started: no start ad
  await page.click('[data-testid=play]');
  await expect.poll(() => state(page).then((s) => s.screen)).toBe('board');
  expect(await calls(page)).toEqual([]);
  await page.evaluate(() => window.__mjg.skipTutorial());
  await playPairs(page, 3);
  await page.evaluate(() => window.__mjg.solve());
  await expect(page.locator('[data-testid=win]')).toBeVisible();
  // still inside the first 180 s: Next goes straight to board 2
  await page.click('[data-testid=next]');
  await expect.poll(() => state(page).then((s) => s.modal === null && (s.remaining ?? 0) > 0)).toBe(true);
  expect(await calls(page)).toEqual([]);
  // 180 s later: the next break shows a `next` ad (paused + muted while it runs)
  await page.clock.fastForward('03:01');
  await page.evaluate(() => (window.__y8.hold = true));
  await page.evaluate(() => window.__mjg.solve());
  await expect(page.locator('[data-testid=win]')).toBeVisible();
  await page.click('[data-testid=next]');
  await expect.poll(() => calls(page)).toEqual(['next']);
  await expect.poll(() => state(page).then((s) => s.adPaused)).toBe(true);
  expect((await state(page)).audio).toMatchObject({ silent: true, suspend: true });
  await page.evaluate(() => window.__y8.finish!());
  await expect.poll(() => state(page).then((s) => s.modal === null && (s.remaining ?? 0) > 0)).toBe(true);
  expect((await state(page)).adPaused).toBe(false);
  await page.evaluate(() => (window.__y8.hold = false));
  // the very next board, under 180 s after that ad: no ad (never one after every board)
  await page.clock.fastForward('02:00');
  await page.evaluate(() => window.__mjg.solve());
  await expect(page.locator('[data-testid=win]')).toBeVisible();
  await page.click('[data-testid=win-menu]');
  await expect.poll(() => state(page).then((s) => s.screen)).toBe('title');
  expect(await calls(page)).toEqual(['next']);
  // Restart (retry) in the pause menu also follows the rule: 180 s after the last ad → an ad
  await page.click('[data-testid=play]');
  await expect.poll(() => state(page).then((s) => s.screen)).toBe('board');
  expect(await calls(page)).toEqual(['next']);
  await page.clock.fastForward('01:01');
  await page.click('[data-testid=menu]');
  await page.click('[data-testid=restart]');
  await expect.poll(() => calls(page)).toEqual(['next', 'next']);
  expect(await page.evaluate(() => window.__y8.calls.some((c) => c.startsWith('BEFORE-INIT')))).toBe(false);
  expect(errors).toEqual([]);
});

test('rewarded +1 hint: "▶ AD Watch ad · +1 hint"; no ad → disabled "Ad unavailable"; dismissed → nothing; viewed → the hint', async ({ page }) => {
  const { errors } = await boot(page);
  await page.click('[data-testid=play]');
  await expect.poll(() => state(page).then((s) => s.screen)).toBe('board');
  await page.evaluate(() => window.__mjg.skipTutorial());
  for (let i = 0; i < 3; i++) await page.click('[data-testid=hint]');
  // the HUD shows the ad mark on the +1
  await expect(page.locator('[data-testid=hint] .badge .ad-badge')).toHaveText('▶AD');
  await expect(page.locator('[data-testid=hint] .badge')).toHaveText('▶AD+1');
  await page.click('[data-testid=hint]');
  const btn = page.locator('[data-testid=reward]');
  await expect(btn).toHaveText('▶ADWatch ad · +1 hint');
  await expect(btn.locator('.ad-badge')).toBeVisible();
  await expect(btn).toBeEnabled();
  await page.evaluate(() => (window.__y8.mode = 'noAd'));
  await btn.click();
  await expect(btn).toHaveText('▶ADAd unavailable');
  await expect(btn).toBeDisabled();
  await expect(btn).toBeEnabled({ timeout: 5000 });
  await expect(btn).toHaveText('▶ADWatch ad · +1 hint');
  await page.evaluate(() => (window.__y8.mode = 'dismissed'));
  await btn.click();
  await expect(btn).toHaveText('▶ADAd unavailable');
  await expect(btn).toBeEnabled({ timeout: 5000 });
  expect((await state(page)).hintsLeft).toBe(0);
  // the reward only once the ad has completed
  await page.evaluate(() => {
    window.__y8.mode = 'viewed';
    window.__y8.hold = true;
  });
  await btn.click();
  await expect.poll(() => state(page).then((s) => s.adPaused)).toBe(true);
  expect((await state(page)).hintsLeft).toBe(0);
  await expect(btn).toBeVisible();
  await page.evaluate(() => window.__y8.finish!());
  await expect(btn).toHaveCount(0);
  expect((await state(page)).adPaused).toBe(false);
  expect((await calls(page)).filter((c) => c === 'reward')).toHaveLength(3);
  expect(errors).toEqual([]);
});

test('labels in every language: "Watch ad" / "Ad unavailable" with the AD badge', async ({ page }) => {
  const want: Record<string, [string, string]> = {
    en: ['Watch ad', 'Ad unavailable'],
    fr: ['Regarder une pub', 'Pub indisponible'],
    de: ['Werbung ansehen', 'Werbung nicht verfügbar'],
    it: ['Guarda pubblicità', 'Pubblicità non disponibile'],
    es: ['Ver anuncio', 'Anuncio no disponible'],
    pt: ['Ver anúncio', 'Anúncio indisponível'],
    nl: ['Advertentie bekijken', 'Advertentie niet beschikbaar'],
    pl: ['Obejrzyj reklamę', 'Reklama niedostępna'],
    tr: ['Reklam izle', 'Reklam mevcut değil'],
    ru: ['Смотреть рекламу', 'Реклама недоступна'],
  };
  await page.route(Y8_SDK, (r) => r.fulfill({ contentType: 'application/javascript', body: STUB }));
  for (const [lang, [watch, off]] of Object.entries(want)) {
    await page.goto(`/?fresh&menu&lang=${lang}`);
    await page.waitForSelector('body[data-ready="1"]');
    await page.click('[data-testid=play]');
    await expect.poll(() => state(page).then((s) => s.screen)).toBe('board');
    await page.evaluate(() => window.__mjg.skipTutorial());
    for (let i = 0; i < 3; i++) await page.click('[data-testid=hint]');
    await page.click('[data-testid=hint]');
    const btn = page.locator('[data-testid=reward]');
    await expect(btn, lang).toContainText(watch);
    await expect(btn.locator('.ad-badge'), lang).toBeVisible();
    await page.evaluate(() => (window.__y8.mode = 'noAd'));
    await btn.click();
    await expect(btn, lang).toContainText(off);
    await expect(btn, lang).toBeDisabled();
  }
});

test('hidden page / lost focus pauses and mutes the game; coming back resumes it', async ({ page }) => {
  const { errors } = await boot(page);
  await page.click('[data-testid=play]');
  await expect.poll(() => state(page).then((s) => s.screen)).toBe('board');
  await page.evaluate(() => {
    document.hasFocus = () => false;
    window.dispatchEvent(new Event('blur'));
  });
  await expect.poll(() => state(page).then((s) => s.adPaused)).toBe(true);
  expect((await state(page)).audio.silent).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect.poll(() => state(page).then((s) => s.adPaused)).toBe(false);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(() => state(page).then((s) => s.adPaused)).toBe(true);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(() => state(page).then((s) => s.adPaused)).toBe(false);
  expect(errors).toEqual([]);
});

test('with the SDK blocked (ad blocker) the game plays a board; rewarded buttons are shown disabled ("Ad unavailable")', async ({ page }) => {
  const { errors } = await boot(page, 'blocked');
  await page.click('[data-testid=play]');
  await expect.poll(() => state(page).then((s) => s.screen)).toBe('board');
  await page.evaluate(() => window.__mjg.skipTutorial());
  await playPairs(page, 2);
  for (let i = 0; i < 3; i++) await page.click('[data-testid=hint]');
  await expect(page.locator('[data-testid=hint] .badge')).toHaveText('▶AD+1');
  await page.click('[data-testid=hint]');
  const btn = page.locator('[data-testid=reward]');
  await expect(btn).toHaveText('▶ADAd unavailable');
  await expect(btn).toBeDisabled();
  await page.click('[data-testid=no-thanks]');
  await page.evaluate(() => window.__mjg.solve());
  await expect(page.locator('[data-testid=win]')).toBeVisible();
  await page.click('[data-testid=next]');
  await expect.poll(() => state(page).then((s) => s.journey)).toBe(1);
  expect(errors).toEqual([]);
});
