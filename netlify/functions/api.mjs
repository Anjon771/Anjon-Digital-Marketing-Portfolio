// Netlify Function (v2) — password-protected admin API + public content API.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import theme from '../../site/js/theme.js';

export const config = { path: '/api/*' };

/* ---------------- storage: Netlify Blobs in production, ./.data locally ---------------- */
let _store;
async function store() {
  if (_store) return _store;
  if (process.env.CMS_LOCAL) {
    const dir = path.resolve(process.env.CMS_DATA_DIR || '.data');
    const file = (k) => path.join(dir, encodeURIComponent(k));
    _store = {
      async get(k) { try { return await fs.readFile(file(k)); } catch { return null; } },
      async set(k, buf) { await fs.mkdir(dir, { recursive: true }); await fs.writeFile(file(k), buf); },
      async del(k) { try { await fs.unlink(file(k)); } catch { /* ignore */ } },
      async list(prefix) { try { return (await fs.readdir(dir)).map(decodeURIComponent).filter((k) => k.startsWith(prefix)); } catch { return []; } },
    };
  } else {
    const { getStore } = await import('@netlify/blobs');
    const s = getStore({ name: 'portfolio-cms', consistency: 'strong' });
    _store = {
      async get(k) { const r = await s.get(k, { type: 'arrayBuffer' }); return r ? Buffer.from(r) : null; },
      async set(k, buf) { await s.set(k, new Blob([buf])); },
      async del(k) { await s.delete(k); },
      async list(prefix) { const r = await s.list({ prefix }); return r.blobs.map((b) => b.key); },
    };
  }
  return _store;
}
const getJSON = async (k, d) => { const b = await (await store()).get(k); if (!b) return d; try { return JSON.parse(b.toString('utf8')); } catch { return d; } };
const setJSON = async (k, v) => (await store()).set(k, Buffer.from(JSON.stringify(v)));

/* ---------------- helpers ---------------- */
const json = (obj, status = 200, extra = {}) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...extra } });
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest();
const safeEq = (a, b) => crypto.timingSafeEqual(sha(a), sha(b));
const password = () => process.env.ADMIN_PASSWORD || '';
const secret = () => process.env.SESSION_SECRET || `cms-session:${password()}`;
const sign = (v) => crypto.createHmac('sha256', secret()).update(v).digest('base64url');
const SESSION_MS = 12 * 3600 * 1000;

function makeToken() { const exp = String(Date.now() + SESSION_MS); return `${exp}.${sign(exp)}`; }
function readCookie(req, name) {
  const c = req.headers.get('cookie') || '';
  for (const part of c.split(';')) { const [k, ...v] = part.trim().split('='); if (k === name) return v.join('='); }
  return '';
}
function authed(req) {
  if (!password()) return false;
  const t = readCookie(req, 'admin_session');
  const [exp, mac] = t.split('.');
  if (!exp || !mac || Number(exp) < Date.now()) return false;
  const good = sign(exp);
  return mac.length === good.length && crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(good));
}
function cookie(req, value, maxAge) {
  const secure = new URL(req.url).protocol === 'https:' ? '; Secure' : '';
  return `admin_session=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure}`;
}
function csrfOk(req) {
  if (req.headers.get('x-cms') !== '1') return false;
  const o = req.headers.get('origin');
  return !o || o === new URL(req.url).origin;
}
const clientIp = (req, ctx) => (ctx && ctx.ip) || req.headers.get('x-nf-client-connection-ip') || (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'local';

async function rateCheck(ip) {
  const rec = await getJSON(`rl:${sha(ip).toString('hex').slice(0, 24)}`, { n: 0, until: 0 });
  return rec;
}
async function rateFail(ip) {
  const key = `rl:${sha(ip).toString('hex').slice(0, 24)}`;
  const rec = await getJSON(key, { n: 0, until: 0 });
  rec.n += 1;
  if (rec.n >= 5) { rec.until = Date.now() + 15 * 60 * 1000; rec.n = 0; }
  await setJSON(key, rec);
}
async function rateClear(ip) { await (await store()).del(`rl:${sha(ip).toString('hex').slice(0, 24)}`); }

/* ---------------- content validation ---------------- */
const MAX_BYTES = 900 * 1024;
function cleanContent(c) {
  if (!c || typeof c !== 'object' || Array.isArray(c)) throw new Error('Invalid content');
  const raw = JSON.stringify(c);
  if (raw.length > MAX_BYTES) throw new Error('Content too large');
  const out = JSON.parse(raw);
  out.v = 1;
  for (const p of out.pages || []) p.slug = String(p.slug || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
  out.pages = (out.pages || []).filter((p) => p.slug);
  return out;
}

const IMG_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'image/avif': 'avif' };

/* ---------------- handler ---------------- */
export default async (req, ctx) => {
  const url = new URL(req.url);
  const route = url.pathname.replace(/^\/api/, '').replace(/\/+$/, '') || '/';
  const method = req.method;

  try {
    /* ---- public ---- */
    if (method === 'GET' && route === '/content') {
      const c = await getJSON('content', {});
      return json(c, 200, { 'cache-control': 'public, max-age=0, s-maxage=20, stale-while-revalidate=120' });
    }
    if (method === 'GET' && route === '/theme.css') {
      const c = await getJSON('content', {});
      return new Response(theme.themeCss(c.theme, c.customCss), { headers: { 'content-type': 'text/css; charset=utf-8', 'cache-control': 'public, max-age=0, s-maxage=20, stale-while-revalidate=120' } });
    }
    if (method === 'GET' && route.startsWith('/media/')) {
      const id = route.slice(7);
      if (!/^[\w.-]+$/.test(id)) return json({ error: 'bad id' }, 400);
      const buf = await (await store()).get(`media:${id}`);
      if (!buf) return json({ error: 'not found' }, 404);
      const ext = id.split('.').pop();
      const type = Object.keys(IMG_TYPES).find((k) => IMG_TYPES[k] === ext) || 'application/octet-stream';
      return new Response(buf, { headers: { 'content-type': type, 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" } });
    }

    /* ---- session ---- */
    if (route === '/session' && method === 'GET') return json({ configured: !!password(), authed: authed(req) });

    if (route === '/login' && method === 'POST') {
      if (!password()) return json({ error: 'not_configured' }, 503);
      if (!csrfOk(req)) return json({ error: 'bad request' }, 403);
      const ip = clientIp(req, ctx);
      const rl = await rateCheck(ip);
      if (rl.until > Date.now()) return json({ error: 'locked', retryMinutes: Math.ceil((rl.until - Date.now()) / 60000) }, 429);
      let body = {}; try { body = await req.json(); } catch { /* */ }
      if (typeof body.password === 'string' && safeEq(body.password, password())) {
        await rateClear(ip);
        return json({ ok: true, weak: password().length < 10 }, 200, { 'set-cookie': cookie(req, makeToken(), SESSION_MS / 1000) });
      }
      await rateFail(ip);
      await new Promise((r) => setTimeout(r, 700));
      return json({ error: 'wrong_password' }, 401);
    }
    if (route === '/logout' && method === 'POST') return json({ ok: true }, 200, { 'set-cookie': cookie(req, '', 0) });

    /* ---- everything below needs the owner ---- */
    if (!password()) return json({ error: 'not_configured' }, 503);
    if (!authed(req)) return json({ error: 'unauthorized' }, 401);
    if (method !== 'GET' && !csrfOk(req)) return json({ error: 'bad request' }, 403);

    if (route === '/draft' && method === 'GET') return json(await getJSON('draft', null) || await getJSON('content', {}));
    if (route === '/content' && method === 'PUT') {
      const body = await req.json();
      const c = cleanContent(body);
      const prev = await getJSON('content', null);
      if (prev) {
        const id = String(Date.now());
        await setJSON(`hist:${id}`, prev);
        const all = (await (await store()).list('hist:')).sort();
        for (const k of all.slice(0, Math.max(0, all.length - 20))) await (await store()).del(k);
      }
      await setJSON('content', c);
      return json({ ok: true, savedAt: Date.now() });
    }
    if (route === '/history' && method === 'GET') {
      const ids = (await (await store()).list('hist:')).sort().reverse().map((k) => k.slice(5));
      return json({ items: ids.map((id) => ({ id, at: Number(id) })) });
    }
    if (route.startsWith('/history/') && method === 'GET') {
      const c = await getJSON(`hist:${route.slice(9).replace(/[^\d]/g, '')}`, null);
      return c ? json(c) : json({ error: 'not found' }, 404);
    }
    if (route === '/upload' && method === 'POST') {
      const body = await req.json();
      const ext = IMG_TYPES[body.type];
      if (!ext) return json({ error: 'Only png, jpg, webp, gif, svg or avif images.' }, 400);
      const buf = Buffer.from(String(body.data || ''), 'base64');
      if (!buf.length || buf.length > 4 * 1024 * 1024) return json({ error: 'Image must be under 4 MB.' }, 400);
      const base = String(body.name || 'image').toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'image';
      const id = `${Date.now().toString(36)}-${base}.${ext}`;
      await (await store()).set(`media:${id}`, buf);
      return json({ ok: true, url: `/api/media/${id}`, id });
    }
    if (route === '/media' && method === 'GET') {
      const ids = (await (await store()).list('media:')).sort().reverse().map((k) => k.slice(6));
      return json({ items: ids.map((id) => ({ id, url: `/api/media/${id}` })) });
    }
    if (route.startsWith('/media/') && method === 'DELETE') {
      const id = route.slice(7);
      if (!/^[\w.-]+$/.test(id)) return json({ error: 'bad id' }, 400);
      await (await store()).del(`media:${id}`);
      return json({ ok: true });
    }
    return json({ error: 'not found' }, 404);
  } catch (err) {
    console.error('api error', err);
    return json({ error: err.message === 'Invalid content' || err.message === 'Content too large' ? err.message : 'Server error' }, err.message === 'Content too large' ? 413 : 500);
  }
};
