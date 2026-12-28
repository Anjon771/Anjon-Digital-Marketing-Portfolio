// Prepares the "site" folder for GitHub Pages, where the site sits in a sub-folder and there is no server.
// Usage: node tools/build-pages.mjs /repo-name     (an empty path means the site is at the domain root)
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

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
// The hundreds of projects are most of the page's weight and sit far below the first screen. They go into a file of
// their own that cms.js fetches right after the page has opened; the first few stay in the page itself.
const KEEP = 6;
const grid = home.match(/<div class="projects-grid">([\s\S]*?)\n      <\/div>/);
const cards = grid ? grid[1].split(/(?=\n        <div class="project-card)/).filter((c) => c.trim()) : [];
if (cards.length > KEEP) {
  const all = cards.join('');
  write('projects.html', all);
  const v = createHash('sha1').update(all).digest('hex').slice(0, 10);
  home = home.replace(grid[0], () => `<div class="projects-grid" data-from="projects.html?v=${v}">${cards.slice(0, KEEP).join('')}\n      </div>`);
}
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
console.log(`Ready for ${base} with ${(content.pages || []).length} extra page(s), ${cards.length} projects.`);
