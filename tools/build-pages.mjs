// Prepares the "site" folder for GitHub Pages, where the site sits in a sub-folder and there is no server.
// Usage: node tools/build-pages.mjs /repo-name     (an empty path means the site is at the domain root)
import fs from 'node:fs';
import path from 'node:path';

const base = `${(process.argv[2] || '').replace(/\/+$/, '')}/`;
const site = 'site';
const read = (f) => fs.readFileSync(path.join(site, f), 'utf8');
const write = (f, s) => { const p = path.join(site, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); };
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Links that start with "/" point at the site's own folder.
const rebase = (html) => html.replace(/\b(href|src|content)="\/(?!\/)/g, `$1="${base}`);
for (const f of ['index.html', 'page.html', '404.html', 'admin/index.html']) write(f, rebase(read(f)));

// content.json is what the admin saves. Until the first save there is none, so publish an empty one.
if (!fs.existsSync(path.join(site, 'content.json'))) write('content.json', '{}');
const content = JSON.parse(read('content.json'));

// Title, description and share picture set in the admin: written into the page itself, so Google and Facebook see them.
const about = content.site || {};
let home = read('index.html');
const meta = (name, value) => { home = home.replace(new RegExp(`(<meta (?:name|property)="${name}" content=")[^"]*`), (_, a) => a + esc(value)); };
if (about.title) { home = home.replace(/<title>[^<]*<\/title>/, () => `<title>${esc(about.title)}</title>`); meta('og:title', about.title); meta('twitter:title', about.title); }
if (about.description) ['description', 'og:description', 'twitter:description'].forEach((n) => meta(n, about.description));
if (/^assets\//.test(about.image || '') && process.env.GITHUB_REPOSITORY_OWNER) ['og:image', 'twitter:image'].forEach((n) => meta(n, `https://${process.env.GITHUB_REPOSITORY_OWNER.toLowerCase()}.github.io${base}${about.image}`));
write('index.html', home);

// Pages created in the admin: one real file each, at /p/<slug>/
const page = read('page.html');
for (const p of content.pages || []) {
  const slug = String(p.slug || '');
  if (!/^[a-z0-9-]+$/.test(slug)) continue;
  let html = page.replace('<title>Page</title>', () => `<title>${esc(p.title || slug)}</title>`);
  if (p.description) html = html.replace(/<meta name="description" content="[^"]*">/, () => `<meta name="description" content="${esc(p.description)}">`);
  write(`p/${slug}/index.html`, html);
}
console.log(`Ready for ${base} with ${(content.pages || []).length} extra page(s).`);
