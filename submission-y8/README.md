# Mahjong Jade Garden — Y8 submission

- **App ID:** `6af4b118ca1c6869a74e0363` · **Game ID:** `292543` (both already in the build; checked in CI)
- **Hosting:** direct upload of the zip. This is a single-player game, so per docs.y8.com/studio/iframe-game-hosting
  it is uploaded to Y8 rather than iframe-hosted.

## Version 1.0.1 (answers Y8's review)

- **Interstitials at most once every 180 s.** The Y8 adapter keeps the time of the last ad that interrupted play
  (interstitial or rewarded), starting at the game's start. An interstitial request (Play, Next / Journey / Menu after
  a board, Restart) is skipped, and the game goes on at once, during the first 180 s after the game starts and within
  180 s of the last ad. So there is never an interstitial after every board.
- **Every rewarded button says it is an ad:** an ad mark (▶ in a small yellow "AD" badge) plus a localized label,
  "Watch ad · +1 hint" (FR "Regarder une pub", DE "Werbung ansehen", IT "Guarda pubblicità", ES "Ver anuncio",
  PT "Ver anúncio", NL "Advertentie bekijken", PL "Obejrzyj reklamę", TR "Reklam izle", RU "Смотреть рекламу").
  The HUD's "+1" on a used-up Hint / Undo / Shuffle carries the same badge. When no rewarded ad can be shown (no SDK,
  the ad system not ready, another ad running, or the last request brought none), the button is disabled and says
  "Ad unavailable" ("Pub indisponible", "Werbung nicht verfügbar", "Pubblicità non disponibile", …). The reward is
  given only after the rewarded ad completes (`adViewed`).
- **New media, active play only:** see below. Nothing else in the game changed.

## Files to upload (which file goes in which Y8 slot)

| Y8 Studio tab → slot | File (in this folder) | Spec, checked by `scripts/y8/check.mjs` |
|---|---|---|
| **Builds** → upload | `mahjong-jade-garden-y8-v1.0.1.zip` | `index.html` at the zip root, one self-contained file, relative paths |
| **Media** (all of it in one zip) | `mahjong-jade-garden-y8-media-v1.0.1.zip` | the video and the six screenshots below |
| **Media** → Standard Screenshot (×3) | `media/screenshots-760x570/1.png` … `3.png` | 760x570 PNG, < 2 MB |
| **Media** → Widescreen Screenshot (×3) | `media/screenshots-1280x720/1.png` … `3.png` | 1280x720 PNG, < 5 MB |
| **Media** → Gameplay Video (16:9) | `media/gameplay-1280x720.mp4` | H.264 MP4 1280x720, 36 s, < 50 MB |
| **Media** → Landscape Promo | `media/promo-landscape-1920x1080.jpg` | 1920x1080 JPG, < 5 MB (unchanged) |
| **Media** → Portrait Promo | `media/promo-portrait-1080x1920.jpg` | 1080x1920 JPG, < 5 MB (unchanged) |
| **Media** → Game Card Promo | `media/promo-card-760x570.jpg` | 760x570 JPG, < 2 MB (unchanged) |

The media is made by `scripts/y8/media.mjs` on a recording build of the Y8 game with the ad adapter disabled
(`Y8_RECORDING=1`, dist-y8-recording/, never uploaded), so no ad can appear.

**Screenshots:** active play only: tiles on the board, the HUD visible, a few pairs already taken, no dialog, popup
or result screen. They are captured at their exact size (PNG, no resizing or editing), on six different journey boards
over all four seasons: 1280x720 = boards 12 (spring), 27 (summer), 44 (autumn); 760x570 = boards 22 (summer),
38 (autumn), 57 (winter).

**Gameplay video:** one continuous Playwright recording (`recordVideo`, 1280x720) of real tile-matching on journey
board 41 (100 tiles). The script finds a valid free pair and clicks it at a human pace (a pair every 1.5–2.5 s, with
mouse travel and the odd hover) and stops long before the board could be cleared, so no "Board cleared" popup ever
appears. There are no menus, transitions, ads, result screens or cuts. While recording, the game state was sampled
every 200 ms, and each sample was active play. The only processing was the conversion to H.264 MP4: it starts at the
first gameplay frame (the page load before the take is left out) and runs 36 s with no cut inside. One frame per
second was extracted and checked: every frame is the board in play.

## Basic info (ready to paste)

**Game name**
```
Mahjong Jade Garden
```

**Description**
```
A calm, classic Mahjong Solitaire in a sunny Chinese garden. Match pairs of identical free tiles - bright, glossy pictures of pandas, red pandas, koi, cranes, lotus flowers and red lanterns (the traditional Classic tiles are one tap away in Settings).

Journey: 64 hand-tuned boards from gentle to challenging. Every board you clear restores part of the Jade Garden - a stone lantern, a moon bridge, a koi pond, a pagoda - through spring, summer, autumn and winter. Replay any board to improve your stars and best time.

Daily Challenge: a new board every day, the same for everyone, with bronze, silver and gold medals and a day streak.

Quick matches chain into combos that win back time for your 3 stars. Every deal is guaranteed solvable, and Hint, Undo and Shuffle are there whenever you need them. Large, clear tiles, a colorblind-friendly option, soft music and no time limit make it a relaxing daily game. Progress is saved automatically. Plays in 10 languages.
```

**Instructions**
```
Click or tap two free tiles with the same picture to remove them. A tile is free when nothing lies on top of it and its left or right side is open (blocked tiles are shaded). Clear all the tiles to finish the board; finish faster for more stars.
Mouse: click tiles, mouse wheel to zoom. Keyboard: H hint, U undo, S shuffle, P pause.
Touch: tap tiles, pinch to zoom.
Hint, Undo and Shuffle buttons sit next to the board. If no moves are left, the game offers a shuffle.
```

**Supported platforms:** Desktop (mouse, keyboard) and mobile / tablet (touch). Portrait and landscape: the game fills
any frame. **Suggested size:** 1280x720.

**Languages:** English (default), French, German, Spanish, Italian, Portuguese, Dutch, Polish, Russian, Turkish.

**Multiplayer:** no. **Login:** not required (guests play everything). **In-app purchases:** none.

**Category:** Puzzle (Mahjong, if offered). **Tags:**
```
mahjong, mahjong solitaire, solitaire, tiles, matching, pairs, puzzle, classic, relaxing, casual, brain, logic, garden, daily challenge, html5, mobile
```

## Ads in this build (Y8 SDK)

- The SDK comes only from Y8's CDN (`<script src="https://cdn.y8.com/minimal-sdk/2-0/y8.min.js" async>` in `<head>`)
  and is never bundled. Initialization follows the portal snippet exactly:
  1. a `y8sdk.ready` listener (once) calls `y8.sdk()`;
  2. then `init({ appId, autoLogin: true }, { gameId, preloadAdBreaks: 'on', sound: 'on', onReady })`;
  3. then `onAuth`.
  
  `window.y8.emitReadyEvent()` covers an SDK that loaded first. Guests can always play. No ad is requested before init.
- Interstitials, only at natural breaks after a player click, never during a board:
  - `showAd({ type: 'start' })` on the player's first Play click;
  - `showAd({ type: 'next' })` on Next, Journey or Menu of a cleared board and on Restart (retry) in the pause menu.
  
  **At most one every 180 s:** none in the first 180 s after the game starts, none within 180 s of the last ad of any
  type (interstitial or rewarded). A skipped break, or one where no ad is shown, continues at once.
- `beforeAd` pauses the game and silences it. `afterAd` resumes it and restores the player's audio settings. Each
  request settles exactly once: on `adBreakDone`, on `.catch()`, or on a timeout (nothing started within 8 s).
- Rewarded (`type: 'reward'`) ads are optional, for +1 hint, undo or shuffle, or a rewarded shuffle at a dead end.
  Every such button shows the ▶ AD badge and "Watch ad" in the player's language; the panel explains the reward first.
  - `beforeReward` calls `showAdFn()`, and the reward is granted only in `adViewed`.
  - `adDismissed` gives nothing.
  - With no ad available, the button is disabled and says "Ad unavailable"; it comes back when an ad can be asked for.
  
  Nothing essential is behind ads.
- The game pauses and silences itself when the tab is hidden (`visibilitychange`) or the window loses focus (`blur`),
  and resumes when the player comes back.
- There are no other ad networks, external links or "More games" buttons. Saves stay in localStorage. With an ad
  blocker the game is fully playable (the rewarded buttons show "Ad unavailable").

## Rebuild

```sh
npm ci
npm run media:y8        # recording build (no ads) → screenshots + the gameplay video (--only promos: the promos)
npm run submission:y8   # vite --mode y8 → dist-y8/ → upload zip + media zip + checks
npm run test:e2e:y8     # Playwright tests of dist-y8 with a stubbed Y8 SDK (180 s rule, AD labels in 10 languages, …)
```
