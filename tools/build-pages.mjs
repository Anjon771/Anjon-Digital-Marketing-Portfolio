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
for (const f of ['index.html', 'page.html', 'admin/index.html']) write(f, rebase(read(f)));

// content.json is what the admin saves. Until the first save there is none, so publish an empty one.
if (!fs.existsSync(path.join(site, 'content.json'))) write('content.json', '{}');
const content = JSON.parse(read('content.json'));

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
