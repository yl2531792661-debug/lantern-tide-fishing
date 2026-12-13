// Lantern Tide — our entry for make.fun's "Make the best fishing game" bounty.
// One dusk on a lantern-lit dock: cast with a timing meter, sink the lure to
// the depth each species cruises, strike on the bite, then reel against a
// tension needle. Earn 500 coins or land the legendary Moon Koi before night.
// The game itself is the static site in game/ (no network, no dependencies);
// this entrypoint hands game/ and screenshots/ in as the judge's dossier.
//
// Run it locally:  node serve.ts   then open http://localhost:8080
// Build the dossier the way the grader does:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The fishing bounty's dossier caps: at most 4 screenshots of 256 KiB each,
// a game folder within the hosted site's file and byte limits.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log(`Lantern Tide dossier written (${dossier.length} bytes): game, screenshots and summary handed in.`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`Lantern Tide dossier refused: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
