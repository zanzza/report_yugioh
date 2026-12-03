// Génère les icônes PWA depuis assets/images/icon.png (1024 px).
// Usage : node scripts/make-pwa-icons.mjs
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';

const require = createRequire(import.meta.url);
const Jimp = require('jimp-compact');

mkdirSync('public/icons', { recursive: true });

for (const [name, size] of [
  ['icon-192.png', 192],
  ['icon-512.png', 512],
  ['apple-touch-icon.png', 180],
]) {
  const image = await Jimp.read('assets/images/icon.png');
  await image.resize(size, size).writeAsync(`public/icons/${name}`);
  console.log(`public/icons/${name}`);
}

// Version « maskable » : l'icône tient dans la zone sûre (80 %) sur fond uni.
const base = await Jimp.read('assets/images/icon.png');
const canvas = new Jimp(512, 512, 0x208aefff);
await canvas.composite(base.resize(410, 410), 51, 51).writeAsync('public/icons/icon-maskable-512.png');
console.log('public/icons/icon-maskable-512.png');
