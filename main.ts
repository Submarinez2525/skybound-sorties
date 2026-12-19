// Skybound Sorties — entrypoint for the make.fun best-flight-game bounty.
// Copies the static game and its screenshots into the output directory and
// writes the judging dossier next to them. Node 22, no dependencies beyond
// the kit's vendored dossier builder.
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

mkdirSync(outDir, { recursive: true });
for (const part of ['game', 'screenshots']) {
  cpSync(join(here, part), join(outDir, part), { recursive: true });
}

const dossier = buildDossier(here, {
  text_max_bytes: 1_572_864,
  screenshots: { max: 4, max_bytes: 262_144 },
});
writeFileSync(join(outDir, 'dossier.json'), dossier);
console.log(`skybound-sorties: game, screenshots and dossier (${dossier.length} bytes) written to ${outDir}`);
