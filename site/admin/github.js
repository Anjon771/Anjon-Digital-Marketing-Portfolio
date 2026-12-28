/* GitHub storage for the admin, used when the site is hosted on GitHub Pages.
   There is no server there, so the admin saves straight to the repository with the owner's own
   GitHub access key. The key is never part of the site: it is typed in once by the owner, encrypted
   with their admin password and kept only in that browser. Every save is one commit, which the
   "Publish to GitHub Pages" workflow then puts live. */
(function () {
  'use strict';
  if (!/\.github\.io$/.test(location.hostname)) return;

  var OWNER = location.hostname.split('.')[0];
  var BASE = new URL('../', document.currentScript.src).pathname;
  var REPO = BASE.replace(/\//g, '') || location.hostname;
  var ROOT = 'https://api.github.com/repos/' + OWNER + '/' + REPO;
  var BRANCH = 'main', CONTENT = 'site/content.json', UPLOADS = 'site/assets/uploads';
  var VAULT = 'cms-admin-key';
  var SKIP = ' [skip netlify]';
  var EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'image/avif': 'avif', 'video/mp4': 'mp4', 'video/webm': 'webm', 'application/pdf': 'pdf' };
  var FILES = /\.(psd|ai|eps|zip|rar|7z|pdf|docx|pptx|xlsx)$/i; // files a visitor can download; their browser type is often empty
  var token = '', loadedSha = null, defaults = {}, pending = {};

  function fail(msg, status, code) { var e = new Error(msg); e.status = status || 0; e.data = { error: code || msg }; return e; }

  /* ---------- GitHub calls ---------- */
  function gh(path, opt) {
    opt = opt || {};
    return fetch(ROOT + path, {
      method: opt.method || 'GET', cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + (opt.token || token) },
      body: opt.body ? JSON.stringify(opt.body) : undefined
    }).catch(function () { throw fail('ইন্টারনেট বা GitHub-এ সমস্যা। আবার চেষ্টা করুন।'); }).then(function (r) {
      if (r.ok) return r.json();
      if (r.status === 401) throw fail('GitHub key-টা কাজ করছে না বা মেয়াদ শেষ। নতুন key দিন।', 401, 'bad_key');
      if (r.status === 403) throw fail('এই key দিয়ে সেভ করার অনুমতি নেই (Contents: Read and write লাগবে)।', 403, 'no_access');
      if (r.status === 413 || (r.status === 422 && path === '/git/blobs')) throw fail('ফাইলটা GitHub-এর জন্য বেশি বড়। Google Drive লিংক দিন।', r.status);
      throw fail('GitHub error ' + r.status, r.status);
    });
  }

  /* ---------- base64 and encryption ---------- */
  function toB64(bytes) { var s = ''; for (var i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); return btoa(s); }
  function fromB64(b) { return Uint8Array.from(atob(b.replace(/\s/g, '')), function (c) { return c.charCodeAt(0); }); }
  function utf8(s) { return new TextEncoder().encode(s); }
  function deriveKey(password, salt) {
    return crypto.subtle.importKey('raw', utf8(password), 'PBKDF2', false, ['deriveKey']).then(function (k) {
      return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salt, iterations: 600000 }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    });
  }
  function lock(password, value) {
    var salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    return deriveKey(password, salt).then(function (k) { return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, k, utf8(value)); }).then(function (d) {
      localStorage.setItem(VAULT, JSON.stringify({ salt: toB64(salt), iv: toB64(iv), data: toB64(new Uint8Array(d)) }));
    });
  }
  function unlock(password) {
    var v = JSON.parse(localStorage.getItem(VAULT));
    return deriveKey(password, fromB64(v.salt)).then(function (k) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(v.iv) }, k, fromB64(v.data)); })
      .then(function (d) { return new TextDecoder().decode(d); }, function () { throw fail('পাসওয়ার্ড ভুল।', 401, 'wrong_password'); });
  }

  /* ---------- content ---------- */
  function readContent(ref) {
    return gh('/contents/' + CONTENT + '?ref=' + (ref || BRANCH)).then(function (f) {
      return { sha: f.sha, content: JSON.parse(new TextDecoder().decode(fromB64(f.content))) };
    }, function (e) { if (e.status === 404) return { sha: null, content: {} }; throw e; });
  }
  // Untouched projects are not stored, so later changes to the original list still show.
  function withDefaults(c) { return c.projects ? c : Object.assign({}, c, { projects: JSON.parse(JSON.stringify(defaults.projects || [])) }); }
  function withoutDefaults(c) {
    c = JSON.parse(JSON.stringify(c)); c.v = 1;
    if (JSON.stringify(c.projects) === JSON.stringify(defaults.projects)) delete c.projects;
    return c;
  }
  function loadContent() {
    return fetch(BASE + 'content.default.json', { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw fail('সাইটের তথ্য লোড হয়নি। পেজটা আবার খুলুন।'); return r.json();
    }).then(function (d) {
      defaults = d;
      return readContent();
    }).then(function (r) { loadedSha = r.sha; return withDefaults(r.content); });
  }
  function commit(content) {
    var text = JSON.stringify(content, null, 1), head, entries = [{ path: CONTENT, mode: '100644', type: 'blob', content: text }], sent = [];
    return readContent().then(function (now) {
      if (now.sha !== loadedSha) throw fail('অন্য জায়গা থেকে সাইট বদলানো হয়েছে। পেজটা রিলোড করে আবার বদলান।', 409);
      return gh('/git/ref/heads/' + BRANCH);
    }).then(function (ref) { head = ref.object.sha; return gh('/git/commits/' + head); }).then(function (c) {
      var chain = Promise.resolve();
      Object.keys(pending).filter(function (url) { return text.indexOf(url) > -1; }).forEach(function (url) {
        chain = chain.then(function () { return gh('/git/blobs', { method: 'POST', body: { content: pending[url].data, encoding: 'base64' } }); })
          .then(function (b) { sent.push(url); entries.push({ path: 'site/' + url, mode: '100644', type: 'blob', sha: b.sha }); });
      });
      return chain.then(function () { return gh('/git/trees', { method: 'POST', body: { base_tree: c.tree.sha, tree: entries } }); });
    }).then(function (t) { return gh('/git/commits', { method: 'POST', body: { message: 'Update site content from the admin' + SKIP, tree: t.sha, parents: [head] } }); })
      .then(function (c) { return gh('/git/refs/heads/' + BRANCH, { method: 'PATCH', body: { sha: c.sha } }); })
      .then(function () { sent.forEach(function (u) { pending[u].saved = true; }); return readContent(); })
      .then(function (r) { loadedSha = r.sha; return { ok: true }; });
  }

  /* ---------- the same routes the Netlify API has ---------- */
  function api(path, opt) {
    var method = (opt && opt.method) || 'GET', body = opt && opt.body;
    if (path === '/session') return Promise.resolve({ configured: true, authed: false });
    if (path === '/login') return unlock(body.password).then(function (t) {
      token = t; return gh('');
    }).then(function () { return { ok: true }; }).catch(function (e) { token = ''; throw e; });
    if (path === '/logout') { token = ''; return Promise.resolve({ ok: true }); }
    if (!token) return Promise.reject(fail('আবার লগইন করুন।', 401));
    if (path === '/content' && method === 'GET') return loadContent();
    if (path === '/content') return commit(withoutDefaults(body));
    if (path === '/upload') {
      var own = body.file && FILES.exec(body.name || ''), ext = own ? own[1].toLowerCase() : EXT[body.type];
      if (!ext) return Promise.reject(fail('শুধু ছবি (png, jpg, webp, gif, svg) ভিডিও (mp4, webm) বা PDF দেওয়া যাবে।'));
      var base = String(body.name || '').toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'file';
      var url = 'assets/uploads/' + Date.now().toString(36) + '-' + base + '.' + ext;
      pending[url] = { data: body.data, view: URL.createObjectURL(new Blob([fromB64(body.data)], { type: body.type || 'application/octet-stream' })) };
      return Promise.resolve({ ok: true, url: url });
    }
    if (path === '/media') return gh('/contents/' + UPLOADS + '?ref=' + BRANCH).then(function (l) {
      return { items: l.reverse().map(function (f) { return { id: f.name, sha: f.sha, url: 'assets/uploads/' + f.name }; }) };
    }, function (e) { if (e.status === 404) return { items: [] }; throw e; });
    if (path.indexOf('/media/') === 0) {
      var file = '/contents/' + UPLOADS + '/' + encodeURIComponent(path.slice(7));
      return gh(file + '?ref=' + BRANCH).then(function (f) { return gh(file, { method: 'DELETE', body: { message: 'Delete an uploaded file from the admin' + SKIP, sha: f.sha, branch: BRANCH } }); });
    }
    if (path === '/history') return gh('/commits?sha=' + BRANCH + '&per_page=20&path=' + CONTENT).then(function (l) {
      return { items: l.map(function (c) { return { id: c.sha, at: Date.parse(c.commit.committer.date) }; }) };
    });
    if (path.indexOf('/history/') === 0) return readContent(path.slice(9)).then(function (r) { return withDefaults(r.content); });
    return Promise.reject(fail('Not available', 404));
  }

  window.CMS_GITHUB = {
    base: BASE,
    api: api,
    hasKey: function () { return !!localStorage.getItem(VAULT); },
    forget: function () { localStorage.removeItem(VAULT); token = ''; },
    keyUrl: 'https://github.com/settings/personal-access-tokens/new?name=Portfolio+admin&description=Lets+the+portfolio+admin+panel+save+changes&target_name=' + encodeURIComponent(OWNER) + '&expires_in=365&contents=write',
    repo: REPO,
    // Writing an unused blob proves the key can save; it changes nothing on the site.
    connect: function (key, password) {
      return gh('/git/blobs', { method: 'POST', token: key, body: { content: 'ok', encoding: 'utf-8' } }).catch(function (e) {
        if (e.status === 404) throw fail('এই key-তে "' + REPO + '" repository বাছাই করা নেই।', 404); throw e;
      }).then(function () { return lock(password, key); }).then(function () { token = key; });
    },
    view: function (url) { return pending[url] ? pending[url].view : url && !/^(https?:|blob:|data:|\/)/.test(url) ? BASE + url : url; },
    preview: function (content) {
      var s = JSON.stringify(content);
      Object.keys(pending).forEach(function (u) { s = s.split(u).join(pending[u].view); });
      return JSON.parse(s);
    }
  };
})();
