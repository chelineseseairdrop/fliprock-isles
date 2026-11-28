// The entry point for make.fun: gather game/ and screenshots/ into the output directory
// (MAKEFUN_OUTPUT_DIR, or /output by default) and write dossier.json with the vendored library, so the
// dossier is built from exactly the bytes that ship.
import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const output = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const gameDir = join(here, 'game');
const shotsDir = join(here, 'screenshots');
const outGame = join(output, 'game');
const outShots = join(output, 'screenshots');

// The gate caps: the dossier's text, the storefront shots and the game tree.
const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

if (!existsSync(join(gameDir, 'index.html'))) {
  console.error('main.ts: game/index.html is missing, so there is nothing to hand in.');
  process.exit(1);
}

// Copy first, then describe the copy: the dossier must agree with the shipped bytes, not the source.
mkdirSync(output, { recursive: true });
cpSync(gameDir, outGame, { recursive: true });

mkdirSync(outShots, { recursive: true });
if (existsSync(shotsDir)) {
  cpSync(shotsDir, outShots, { recursive: true });
} else {
  console.warn('main.ts: screenshots/ is missing; the entry will ship without its storefront shots.');
}

writeFileSync(join(output, 'dossier.json'), buildDossier(output, CAPS));

/** Every file under a directory, however deep. */
function walk(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...walk(path));
    else found.push(path);
  }
  return found;
}

const gameFiles = walk(outGame);
const shotFiles = existsSync(outShots)
  ? readdirSync(outShots).filter((name) => /\.(png|jpe?g)$/i.test(name))
  : [];
const dossierBytes = statSync(join(output, 'dossier.json')).size;

console.log(
  `wrote ${join(output, 'dossier.json')} (${dossierBytes} bytes, ` +
    `${gameFiles.length} game files, ${shotFiles.length} screenshots)`,
);

// A quiet nudge if the hand-in drifts past a cap, rather than a silent rejection later.
const oversized = shotFiles
  .map((name) => ({ name, bytes: statSync(join(outShots, name)).size }))
  .filter((shot) => shot.bytes > CAPS.screenshots.max_bytes);
if (shotFiles.length > CAPS.screenshots.max) {
  console.warn(`main.ts: ${shotFiles.length} screenshots, but only ${CAPS.screenshots.max} are allowed.`);
}
for (const shot of oversized) {
  console.warn(`main.ts: ${shot.name} is ${shot.bytes} bytes, over the ${CAPS.screenshots.max_bytes} cap.`);
}

// Authored in this session.
