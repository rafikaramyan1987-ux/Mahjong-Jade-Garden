// Y8 upload (Builds tab): zips dist-y8/ (run `npm run build:y8` first) with index.html at the zip root, relative paths
// only, then runs the static checks (scripts/y8/check.mjs). The game is a single-player HTML5 game, so it is uploaded
// to Y8 directly (docs.y8.com/studio/iframe-game-hosting: iframe hosting is only for complex multiplayer games).
// Also writes the media zip for Y8 (submission-y8/mahjong-jade-garden-y8-media-v1.0.1.zip): gameplay-1280x720.mp4,
// screenshots-760x570/*.png and screenshots-1280x720/*.png (made by scripts/y8/media.mjs), unless --no-media or an
// out.zip is given.
// Usage: node scripts/y8/zip.mjs [out.zip] [--no-media]   (default submission-y8/mahjong-jade-garden-y8-v1.0.1.zip)
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

/** the Y8 build version */
export const Y8_VERSION = '1.0.1';
const args = process.argv.slice(2);
const out = resolve(args[0] && !args[0].startsWith('--') ? args[0] : `submission-y8/mahjong-jade-garden-y8-v${Y8_VERSION}.zip`);
const dist = resolve('dist-y8');
if (!existsSync(`${dist}/index.html`)) throw new Error('dist-y8/index.html missing: run `npm run build:y8` first');
mkdirSync(dirname(out), { recursive: true });
rmSync(out, { force: true });
execFileSync('zip', ['-r', '-9', '-X', '-D', '-q', out, '.'], { cwd: dist, stdio: 'inherit' });
console.log(`${out} (${(statSync(out).size / 1024).toFixed(0)} KB)`);
execFileSync('node', ['scripts/y8/check.mjs', out, ...args.filter((a) => a.startsWith('--'))], { stdio: 'inherit' });

// the media zip goes beside the committed upload zip only (not for CI's own zips at another path)
if (!args.includes('--no-media') && !(args[0] && !args[0].startsWith('--'))) {
  const M = resolve('submission-y8/media');
  const media = resolve(`submission-y8/mahjong-jade-garden-y8-media-v${Y8_VERSION}.zip`);
  const files = ['gameplay-1280x720.mp4', ...['screenshots-760x570', 'screenshots-1280x720'].flatMap((d) => readdirSync(`${M}/${d}`).filter((f) => f.endsWith('.png')).sort().map((f) => `${d}/${f}`))];
  rmSync(media, { force: true });
  execFileSync('zip', ['-X', '-D', '-q', media, ...files], { cwd: M, stdio: 'inherit' });
  console.log(`${media} (${(statSync(media).size / 1024 / 1024).toFixed(1)} MB): ${files.join(', ')}`);
}
