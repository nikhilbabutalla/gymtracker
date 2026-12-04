const C = 'gym-tracker-v2';
const FILES = ['./', 'index.html', 'manifest.json', 'icon-192.png', 'icon-512.png', 'icon.svg', 'apple-touch-icon.png'];
// The page can be opened at "./" or "index.html"; both copies are kept in step.
const DOCS = ['./', 'index.html'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(C).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== C).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function say(type) {
  return self.clients.matchAll({ type: 'window' }).then(cs => cs.forEach(c => c.postMessage({ type })));
}

// Store a freshly downloaded page under both of its addresses.
async function storeDocs(res) {
  const c = await caches.open(C);
  await Promise.all(DOCS.map(u => c.put(u, res.clone())));
}

const isDoc = req => req.mode === 'navigate' || DOCS.some(u => new URL(u, self.location).href === req.url);

// Open instantly from cache. In the background, fetch the page again and, if it changed, tell the app so it can offer a reload.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const refresh = caches.match(e.request).then(hit => {
    const net = fetch(e.request).then(async res => {
      if (!res || !res.ok) return res;
      if (isDoc(e.request)) {
        const [old, now] = await Promise.all([hit ? hit.clone().text() : '', res.clone().text()]);
        await storeDocs(res);
        if (hit && old !== now) await say('update-ready');
      } else {
        const c = await caches.open(C);
        await c.put(e.request, res.clone());
      }
      return res;
    }).catch(() => hit);
    return { hit, net };
  });
  e.respondWith(refresh.then(({ hit, net }) => hit || net));
  e.waitUntil(refresh.then(({ net }) => net).catch(() => {}));
});

// "Check for updates" from the Settings page.
async function checkNow() {
  try {
    const c = await caches.open(C);
    const old = await c.match('index.html');
    const res = await fetch('index.html', { cache: 'no-store' });
    if (!res || !res.ok) return say('offline');
    const [a, b] = await Promise.all([old ? old.clone().text() : '', res.clone().text()]);
    if (a !== b) { await storeDocs(res); return say('update-ready'); }
    return say('up-to-date');
  } catch (err) {
    return say('offline');
  }
}
self.addEventListener('message', e => {
  if (e.data && e.data.type === 'check') e.waitUntil(checkNow());
});
