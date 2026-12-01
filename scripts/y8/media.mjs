// Y8 media 1.0.1 (docs.y8.com/studio/media), all into submission-y8/media/, from the real game. Y8 asked for active
// gameplay only: no result screens, no garden / journey viewer, no menus, no cuts, no trailer.
//
// It runs on the RECORDING build (`Y8_RECORDING=1 vite build --mode y8` → dist-y8-recording/): the Y8 build with its ad
// adapter disabled (no SDK tag, no ads). That build is only for media; the upload zip is the normal dist-y8/.
//
//  - screenshots-1280x720/{1..3}.png and screenshots-760x570/{1..3}.png: six different journey boards across the four
//    seasons, each in active play (tiles on the board, HUD visible, a few pairs already taken, no dialog or popup),
//    captured natively at that size (deviceScaleFactor 1, PNG, no resizing or editing)
//  - gameplay-1280x720.mp4: ONE continuous Playwright recordVideo take (viewport 1280x720) of real tile-matching on a
//    100-tile board: the script picks a valid free pair (the game's own solver) and clicks it at a human pace (one
//    pair every ~1.5–2.5 s, with mouse travel and the odd hover), and stops long before the board could be cleared
//    (no "Board cleared" popup). While recording, the game state is sampled every 200 ms and the take is rejected if
//    anything but active play shows (a dialog, the result screen, a menu, an ad pause). The only processing afterwards
//    is the conversion to H.264 MP4: it starts at the first gameplay frame (the page load before it is not part of
//    the take) and runs for CLIP seconds, with no cut inside. A frame per second is then extracted for review
//    (submission-y8/media/.review/, not committed) and checked to be the board.
//  - promo-*.jpg (only with --only promos): the cover art, unchanged since 1.0 (Y8 accepted them).
// Usage: node scripts/y8/media.mjs [--only shots,video,promos]
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { serve } from '../serve.mjs';

const args = process.argv.slice(2);
const only = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : ['shots', 'video'];
const OUT = 'submission-y8/media';
const MB = 1024 * 1024;
/** gameplay seconds in the MP4 (Y8: 30–40 s) */
const CLIP = 36;
mkdirSync(OUT, { recursive: true });

// the recording build: Y8 build without its ad adapter
process.env.Y8_RECORDING = '1';
execFileSync('npx', ['vite', 'build', '--mode', 'y8'], { stdio: 'inherit', env: process.env });
const html = readFileSync('dist-y8-recording/index.html', 'utf8');
if (html.includes('cdn.y8.com')) throw new Error('the recording build must not load the Y8 SDK');
const { url, close } = await serve(4186, 'y8'); // vite preview inherits Y8_RECORDING → serves dist-y8-recording/
const browser = await chromium.launch();

/** seeded randomness, so a re-run makes the same take */
let rs = 1987;
const rnd = () => ((rs = (rs * 1103515245 + 12345) % 2147483648) / 2147483648);
const between = (a, b) => a + (b - a) * rnd();

const state = (p) => p.evaluate(() => window.__mjg.state());
/** active play: the board, no dialog / result screen / tutorial / ad pause, tiles left */
const activePlay = (s) => s.screen === 'board' && s.modal === null && !s.adPaused && (s.remaining ?? 0) > 0 && s.tutorial === 0;

async function openBoard(ctx, n) {
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.error('pageerror', e.message));
  await p.goto(`${url}?fresh&menu`);
  await p.waitForSelector('body[data-ready="1"]');
  await p.evaluate((k) => {
    window.__mjg.setJourney(k - 1);
    window.__mjg.skipTutorial();
    window.__mjg.showTitle();
  }, n);
  await p.click('[data-testid=play]');
  await p.waitForFunction(() => {
    const s = window.__mjg.state();
    return s.screen === 'board' && (s.remaining ?? 0) > 0;
  });
  await p.evaluate(() => window.__mjg.skipTutorial());
  // the board's entrance animation
  await p.waitForTimeout(1500);
  const s = await state(p);
  if (!activePlay(s)) throw new Error(`board ${n}: not in active play: ${JSON.stringify(s)}`);
  return p;
}

/** move the mouse like a hand (a few steps, a short rest), then click */
async function humanClick(p, x, y) {
  await p.mouse.move(x + between(-6, 6), y + between(-6, 6), { steps: Math.round(between(8, 16)) });
  await p.waitForTimeout(between(120, 260));
  await p.mouse.click(x, y);
}

/** take one valid free pair at a natural pace; sometimes hover another tile first */
async function playPair(p, hover = false) {
  const pr = await p.evaluate(() => window.__mjg.pair());
  if (!pr) throw new Error('no free pair');
  if (hover) {
    const s = await p.evaluate(() => window.__mjg.fill());
    await p.mouse.move(s.box.x + s.box.w * between(0.2, 0.8), s.box.y + s.box.h * between(0.2, 0.8), { steps: 14 });
    await p.waitForTimeout(between(350, 650));
  }
  await humanClick(p, ...pr[0]);
  await p.waitForTimeout(between(250, 550));
  await humanClick(p, ...pr[1]);
}

// ------------------------------------------------------------------ screenshots (active play only)
if (only.includes('shots')) {
  // [size, [board, pairs taken before the shot, a tile picked?]] — six boards over the four seasons
  const SHOTS = [
    [[1280, 720], [[12, 5, true], [27, 7, false], [44, 6, true]]],
    [[760, 570], [[22, 6, true], [38, 5, false], [57, 7, true]]],
  ];
  for (const [[w, h], boards] of SHOTS) {
    const dir = join(OUT, `screenshots-${w}x${h}`);
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    for (const [i, [n, pairs, pick]] of boards.entries()) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
      const p = await openBoard(ctx, n);
      for (let k = 0; k < pairs; k++) {
        await playPair(p);
        await p.waitForTimeout(between(500, 900));
      }
      // let the score / combo labels fade away
      await p.waitForTimeout(2600);
      if (pick) {
        const pr = await p.evaluate(() => window.__mjg.pair());
        await p.mouse.click(...pr[0]);
        await p.waitForTimeout(350);
      }
      await p.mouse.move(w - 2, h - 2);
      const s = await state(p);
      if (!activePlay(s)) throw new Error(`screenshot board ${n}: not active play ${JSON.stringify(s)}`);
      if (await p.locator('.float, .backdrop').count()) throw new Error(`screenshot board ${n}: a popup or label is showing`);
      const file = join(dir, `${i + 1}.png`);
      await p.screenshot({ path: file });
      await ctx.close();
      console.log(`wrote ${file} (board ${n}, ${s.remaining} tiles on the board, ${(statSync(file).size / 1024).toFixed(0)} KB)`);
    }
  }
}

// ------------------------------------------------------------------ promos (unchanged art)
if (only.includes('promos')) {
  for (const [w, h, file, limit] of [
    [1920, 1080, 'promo-landscape-1920x1080.jpg', 5 * MB],
    [1080, 1920, 'promo-portrait-1080x1920.jpg', 5 * MB],
    [760, 570, 'promo-card-760x570.jpg', 2 * MB],
  ]) {
    const dpr = w >= 1080 ? 1 : 2;
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
    const p = await ctx.newPage();
    await p.goto(`${url}?fresh&menu&shot=cover`);
    await p.waitForSelector('body[data-ready="1"]');
    await p.waitForTimeout(300);
    const png = `${OUT}/.tmp.png`;
    await p.screenshot({ path: png });
    await ctx.close();
    const out = `${OUT}/${file}`;
    execFileSync('convert', [png, '-filter', 'Lanczos', '-resize', `${w}x${h}!`, '-strip', '-sampling-factor', '4:2:0', '-quality', '90', '-interlace', 'JPEG', out]);
    rmSync(png);
    if (statSync(out).size >= limit) throw new Error(`${out} over ${limit} bytes`);
    console.log(`wrote ${out}`);
  }
}

// ------------------------------------------------------------------ gameplay video: one continuous take
if (only.includes('video')) {
  const BOARD = 41; // autumn, 100 tiles
  const W = 1280;
  const H = 720;
  const raw = resolve(OUT, '.raw');
  rmSync(raw, { recursive: true, force: true });
  mkdirSync(raw, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, recordVideo: { dir: raw, size: { width: W, height: H } } });
  // the video starts with the page
  const t0 = Date.now();
  const p = await openBoard(ctx, BOARD);
  const start = await state(p);
  // the take: from here on only active play, sampled every 200 ms
  const tStart = (Date.now() - t0) / 1000;
  const bad = [];
  let samples = 0;
  const watch = setInterval(async () => {
    try {
      const s = await state(p);
      samples++;
      if (!activePlay(s)) bad.push({ t: ((Date.now() - t0) / 1000 - tStart).toFixed(1), s });
      if (await p.locator('.backdrop').count()) bad.push({ t: ((Date.now() - t0) / 1000 - tStart).toFixed(1), s: 'dialog' });
    } catch {
      /* page closing */
    }
  }, 200);
  await p.waitForTimeout(800);
  let pairs = 0;
  const end = Date.now() + (CLIP + 1.5) * 1000;
  while (Date.now() < end) {
    const s = await state(p);
    // never near the end of the board, never a dead end (stop instead of a dialog)
    if ((s.remaining ?? 0) <= 20 || (s.matches ?? 0) === 0) throw new Error(`board would end: ${JSON.stringify(s)}`);
    const tPair = Date.now();
    await playPair(p, pairs % 5 === 3);
    pairs++;
    // about one pair every 1.5–2.5 s
    const rest = between(1500, 2500) - (Date.now() - tPair);
    if (rest > 0) await p.waitForTimeout(Math.min(rest, Math.max(0, end - Date.now())));
  }
  clearInterval(watch);
  const last = await state(p);
  const video = p.video();
  await ctx.close();
  const webm = await video.path();
  if (bad.length) throw new Error(`the take shows something other than active play: ${JSON.stringify(bad.slice(0, 3))}`);
  console.log(`take: board ${BOARD}, ${start.remaining} → ${last.remaining} tiles, ${pairs} pairs in ${CLIP + 1.5} s, ${samples} state samples all active play; gameplay from ${tStart.toFixed(2)} s of the raw video`);

  // the only processing: H.264 MP4, from the first gameplay frame, CLIP s, no cut inside
  const out = resolve(OUT, 'gameplay-1280x720.mp4');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', (tStart + 0.2).toFixed(2), '-i', webm, '-t', String(CLIP), '-c:v', 'libx264', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-crf', '17', '-preset', 'slow', '-vf', `scale=${W}:${H}`, '-movflags', '+faststart', '-an', out]);
  const size = statSync(out).size;
  if (size >= 50 * MB) throw new Error(`${out}: ${size} bytes (limit 50 MB)`);
  console.log(`wrote ${out} (${(size / MB).toFixed(1)} MB, ${CLIP} s)`);

  // review: one frame per second
  const review = resolve(OUT, '.review');
  rmSync(review, { recursive: true, force: true });
  mkdirSync(review, { recursive: true });
  execFileSync('ffmpeg', ['-loglevel', 'error', '-i', out, '-vf', 'fps=1', join(review, 'f%02d.png')]);
  execFileSync('montage', [...readdirSync(review).sort().map((f) => join(review, f)), '-tile', '6x', '-geometry', '320x180+4+4', join(review, 'contact-sheet.jpg')]);
  console.log(`review frames: ${readdirSync(review).length - 1} in ${review}/ (contact-sheet.jpg)`);
  rmSync(raw, { recursive: true, force: true });
}

// old 1.0 media that Y8 rejected (result screen, garden viewer, edited video)
for (const f of ['gameplay-960x720.mp4', ...[1, 2, 3, 4].flatMap((i) => [`screenshot-760x570-${i}.jpg`, `screenshot-1280x720-${i}.jpg`])]) if (existsSync(join(OUT, f))) rmSync(join(OUT, f));
await browser.close();
close();
