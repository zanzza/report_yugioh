// Build de la PWA : export web statique + service worker avec précache complet.
// Usage : npm run build:web   →   dist/
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const OUT = 'dist';

rmSync(OUT, { recursive: true, force: true });
execSync(`npx expo export --platform web --output-dir ${OUT}`, { stdio: 'inherit' });

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

const files = walk(OUT)
  .map((f) => '/' + relative(OUT, f).split('\\').join('/'))
  .filter((f) => f !== '/sw.js' && !f.endsWith('.map') && f !== '/_headers');

// La version change dès qu'un fichier change : l'ancien cache est purgé à l'activation.
const hash = createHash('sha256');
for (const f of files) hash.update(f).update(readFileSync(join(OUT, f)));
const version = hash.digest('hex').slice(0, 12);

const sw = `// Généré par scripts/build-web.mjs — ne pas éditer.
const CACHE = 'report-yugioh-${version}';
const PRECACHE = ${JSON.stringify(['/', ...files], null, 2)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Cache d'abord (tout est précaché), repli réseau. Une navigation inconnue
// retombe sur index.html : l'app est une SPA. Les réponses mises en cache
// gardent leurs en-têtes COOP/COEP, nécessaires à SQLite.
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(request, { ignoreSearch: true });
      if (hit) return hit;
      try {
        return await fetch(request);
      } catch (error) {
        if (request.mode === 'navigate') {
          const shell = await cache.match('/index.html');
          if (shell) return shell;
        }
        throw error;
      }
    })
  );
});
`;

writeFileSync(join(OUT, 'sw.js'), sw);
console.log(`\nPWA prête dans ${OUT}/ (${files.length} fichiers précachés, version ${version}).`);
