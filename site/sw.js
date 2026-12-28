// Keeps what a visitor has already downloaded, so the next visit opens at once, also on a weak mobile connection.
// The page itself and content.json (the admin's edits) always come from the network first.
const STORE = 'site-1', WEEK = 7 * 864e5, MOST = 300;
const HOME = new URL(self.registration.scope).pathname;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((names) => Promise.all(names.filter((n) => n !== STORE).map((n) => caches.delete(n)))).then(() => self.clients.claim())
));

self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url), file = url.pathname.slice(HOME.length);
  if (req.method !== 'GET' || url.origin !== location.origin || !url.pathname.startsWith(HOME) || /^admin(\/|$)/.test(file) || url.searchParams.has('cmsedit') || req.headers.has('range')) return;
  if (req.mode === 'navigate') { if (file === '' || file === 'index.html') e.respondWith(page(e, req)); return; }
  const versioned = url.searchParams.has('v');
  if (versioned ? /\.(css|js|html)$/.test(file) : /^assets\/.+\.(webp|svg|woff2)$/.test(file)) e.respondWith(asset(e, req, url, versioned));
});

// The network has three seconds; after that the page of the last visit is shown.
async function page(e, req) {
  const store = await caches.open(STORE);
  // no-cache: a page changed a minute ago is shown changed (the server only answers "same as before" if it is)
  const fresh = fetch(req.url, { cache: 'no-cache' }).then((r) => { if (r.ok && !r.redirected) e.waitUntil(store.put(HOME, r.clone())); return r; });
  e.waitUntil(fresh.catch(() => {}));
  const old = await store.match(HOME);
  if (!old) return fresh;
  return Promise.race([fresh.catch(() => old), new Promise((done) => setTimeout(done, 3000, old))]);
}

// Files with ?v= never change under the same address. Pictures and fonts are looked at again after a week.
async function asset(e, req, url, versioned) {
  const store = await caches.open(STORE), old = await store.match(req);
  if (old && (versioned || Date.now() - Date.parse(old.headers.get('date') || 0) < WEEK)) return old;
  try {
    const r = await fetch(req);
    if (r.status === 200) { const copy = r.clone(); e.waitUntil(keep(store, req, copy, url, versioned)); }
    return r;
  } catch (err) { if (old) return old; throw err; }
}

async function keep(store, req, copy, url, versioned) {
  await store.put(req, copy);
  const all = await store.keys();
  if (versioned) await Promise.all(all.filter((k) => { const u = new URL(k.url); return u.pathname === url.pathname && u.search !== url.search; }).map((k) => store.delete(k)));
  else if (all.length > MOST) await store.delete(all.find((k) => /\/assets\/images\//.test(k.url)) || all[0]);
}
