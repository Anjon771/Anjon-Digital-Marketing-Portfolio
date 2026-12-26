# Your website + password-protected admin panel

Only you can open `/admin`. You log in with a password that **you** choose and store in Netlify.
The password is never written in any file of this project.

## 1. Put the site on GitHub and Netlify (once)

```powershell
cd path\to\this\folder
git init
git add .
git commit -m "Site with admin panel"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/YOUR-REPO.git
git push -u origin main
```

In Netlify: **Add new site → Import an existing project → GitHub →** pick the repo.
Build settings are read from `netlify.toml` (publish folder `site`, functions folder `netlify/functions`). Click **Deploy**.

## 2. Set your admin password (required)

Netlify → your site → **Site configuration → Environment variables → Add a variable**

| Key | Value |
|---|---|
| `ADMIN_PASSWORD` | the password you want (10+ characters, not used anywhere else) |
| `SESSION_SECRET` (optional) | any long random text |

Then **Deploys → Trigger deploy → Deploy site**.
If `ADMIN_PASSWORD` is missing the admin stays locked and shows a setup message.

## 3. Use the admin

Open `https://YOUR-SITE/admin` and log in.

* **Edit** – click any text, button, link or image in the live preview and change it (text, link, colour, size, animation, hide/delete). Show, hide, move or add whole sections.
* **Design** – colours, fonts, button shape/colour/hover, scroll animations, card hover, custom CSS.
* **Projects** – add, edit, delete, re-order projects, upload screenshots.
* **Pages** – create new pages (`/p/your-page`) from blocks: heading, text, image, buttons (with colours and animation), cards, call-to-action, video, custom HTML.
* **Menu & more** – extra menu links, site title/description, uploaded images, earlier versions (last 20 saves are kept).

Press **Save & publish**. Changes appear on the live site within about 30 seconds.

## Test on your computer (optional)

```powershell
npm install
$env:ADMIN_PASSWORD="test-password-123"
node dev-server.mjs
```
Open http://127.0.0.1:8888/admin . Local data is kept in the `.data` folder.

## Security notes

* The password is checked on the server; the login is rate-limited (5 wrong tries = 15 minute lock) and the session cookie is HttpOnly, SameSite=Strict, valid 12 hours.
* All save/upload requests need the login cookie. Nobody else can change the site.
* "Custom HTML" blocks and "Custom CSS" run on your site, so only paste code you trust.
* On GitHub Pages the admin locks itself after 30 minutes without use, removes scripts from uploaded SVG files, and refuses to open inside another page.
* Every page carries a Content-Security-Policy: only this site's own scripts run. A new outside service (chat, analytics) must be added to that line in the page's head first.
* If the GitHub key may have leaked: GitHub → Settings → Developer settings → Fine-grained tokens → delete it, then set up the admin again with a new key.
* Change the password any time by editing `ADMIN_PASSWORD` in Netlify and redeploying (this logs everyone out).

## Good to know

* The admin works on **Netlify** (Functions and Blobs) and on **GitHub Pages**. On other hosts the site works, but `/admin` will not.
* On GitHub Pages the admin saves to `site/content.json` and `site/assets/uploads/` in this repository. The first visit asks for a fine-grained GitHub token (this repository only, Contents: read and write) and a new password. The token is encrypted with that password and kept only in your browser.
* Pages you create are drawn in the browser, so Google sees them a little later than the home page.
* Your 99 portfolio projects are pre-loaded from `site/content.default.json`; edit or delete them in the admin (Projects tab). Until you first press Save they come from that file.
* Images you upload are resized to max 1800 px and must be under 4 MB.
* The contact form still sends through FormSubmit (activate it once with the email it sends you).
