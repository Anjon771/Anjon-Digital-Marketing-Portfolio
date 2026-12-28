(function () {
  'use strict';
  if (window.top !== window.self) { document.documentElement.hidden = true; return; } // never inside another page (hidden-click tricks)
  var $ = function (s) { return document.querySelector(s); };
  var state = { draft: {}, saved: '{}', tab: 'content', part: 'home', focus: null, open: {}, parts: {}, profile: {}, cats: [], cat: '', proj: null, undo: [], secSel: null, sections: [], origProjects: [], frameReady: false, framePath: '', openSec: null, openPage: null };

  var GH = window.CMS_GITHUB || null; // set when the site runs on GitHub Pages (see github.js)
  var HOME = GH ? GH.base : '/';
  function pagePath(slug) { return GH ? HOME + 'page.html?p=' + slug : '/p/' + slug; }
  function viewUrl(u) { return GH ? GH.view(u) : u; }

  /* ---------- tiny helpers ---------- */
  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    for (var k in (attrs || {})) {
      var v = attrs[k]; if (v == null || v === false) continue;
      if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v); else if (k === 'value') e.value = v; else e.setAttribute(k, v === true ? '' : v);
    }
    [].concat(kids || []).forEach(function (c) { if (c != null && c !== false) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  function toast(msg, bad) { var t = $('#toast'); t.textContent = msg; t.className = 'toast show' + (bad ? ' bad' : ''); clearTimeout(toast.t); toast.t = setTimeout(function () { t.className = 'toast'; }, 2600); }
  function api(path, opt) {
    opt = opt || {};
    if (GH) return GH.api(path, opt).catch(function (e) { if (e.data && e.data.error === 'bad_key' && path !== '/login') toast(e.message, true); throw e; });
    var o = { method: opt.method || 'GET', credentials: 'same-origin', headers: { 'x-cms': '1' } };
    if (opt.body !== undefined) { o.body = JSON.stringify(opt.body); o.headers['content-type'] = 'application/json'; }
    return fetch('/api' + path, o).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.status === 401 && path !== '/login') { showLogin(); }
        if (!r.ok) { var e = new Error(j.error || 'Error'); e.status = r.status; e.data = j; throw e; }
        return j;
      });
    });
  }
  function uid(p) { return (p || 'id') + Math.random().toString(36).slice(2, 7); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  var timer;
  function changed(immediate) { remember(immediate); clearTimeout(timer); timer = setTimeout(sendDraft, immediate ? 0 : 120); updateStatus(); }
  // Undo: one step per change; quick typing counts as one step.
  var last = null, lastAt = 0;
  function remember(step) {
    var now = JSON.stringify(state.draft); if (now === last) return;
    if (last !== null) { if (step || Date.now() - lastAt > 900) { state.undo.push(last); if (state.undo.length > 40) state.undo.shift(); } lastAt = Date.now(); }
    last = now;
  }
  function undo() { if (!state.undo.length) return; state.draft = JSON.parse(state.undo.pop()); last = JSON.stringify(state.draft); lastAt = 0; state.proj = null; state.again = true; changed(true); render(); }
  // Opening a tab can add empty {} or [] to the draft; those are not changes.
  function bare(o) {
    if (!o || typeof o !== 'object') return o;
    if (Array.isArray(o)) return o.map(bare);
    var out = {};
    Object.keys(o).forEach(function (k) { var v = bare(o[k]); if (v && typeof v === 'object' && !Object.keys(v).length && k !== 'formBoxes') return; out[k] = v; /* no boxes at all is a choice */ });
    return out;
  }
  function dirty() { return JSON.stringify(bare(state.draft)) !== JSON.stringify(bare(JSON.parse(state.saved))); }
  function updateStatus() { $('#status').textContent = dirty() ? 'সেভ করা হয়নি' : 'সব সেভ আছে'; $('#undo').disabled = !state.undo.length; $('#save').disabled = !dirty(); $('#discard').disabled = !dirty(); }
  function sendDraft(page) {
    var f = $('#frame'); if (!f.contentWindow || !state.frameReady) return;
    f.contentWindow.postMessage({ cms: true, type: 'content', content: GH ? GH.preview(state.draft) : state.draft }, location.origin);
  }
  function setFrame(path) {
    if (state.framePath === path && state.frameReady) return;
    state.framePath = path; state.frameReady = false;
    $('#frame').src = path + (path.indexOf('?') > -1 ? '&' : '?') + 'cmsedit=1';
  }

  /* ---------- login ---------- */
  function showLogin() { $('#app').hidden = true; $('#login').hidden = false; }
  $('#login-form').addEventListener('submit', function (e) {
    e.preventDefault(); $('#login-err').textContent = '';
    if (GH) return githubLogin();
    api('/login', { method: 'POST', body: { password: $('#pw').value } }).then(function (r) {
      $('#pw').value = ''; start(r.weak);
    }).catch(function (err) {
      var d = err.data || {};
      $('#login-err').textContent = d.error === 'locked' ? 'Too many tries. Wait ' + d.retryMinutes + ' min.' : d.error === 'not_configured' ? 'Password is not set up on the server yet.' : 'Wrong password.';
    });
  });
  $('#logout').addEventListener('click', function () { api('/logout', { method: 'POST' }).then(function () { location.reload(); }); });

  /* On GitHub Pages: first visit asks for a GitHub key and a new password, later visits only the password. */
  function githubForm() {
    var first = !GH.hasKey();
    $('#login').hidden = false;
    $('#gh-setup').hidden = !first; $('#gh-reset').hidden = first; $('#login-note').hidden = first;
    $('#login-note').textContent = 'আপনার অ্যাডমিন পাসওয়ার্ড দিন।';
    $('#gh-link').href = GH.keyUrl; $('#gh-repo').textContent = GH.repo;
    $('#gh-key').required = first;
    $('#pw').placeholder = first ? 'নতুন পাসওয়ার্ড (কমপক্ষে ১২ অক্ষর)' : 'পাসওয়ার্ড';
    $('#pw').minLength = first ? 12 : 0; $('#pw').autocomplete = first ? 'new-password' : 'current-password';
    if (!first) $('#pw').focus();
  }
  function githubLogin() {
    var b = $('#login-form .primary'); b.disabled = true;
    (GH.hasKey() ? api('/login', { method: 'POST', body: { password: $('#pw').value } }) : GH.connect($('#gh-key').value.trim(), $('#pw').value)).then(function () {
      $('#pw').value = ''; $('#gh-key').value = ''; if (!state.locked) return start(); state.locked = false; $('#login').hidden = true; $('#app').hidden = false;
    }).catch(function (e) { showLogin(); $('#login-err').textContent = e.message; }).then(function () { b.disabled = false; });
  }
  $('#gh-reset').addEventListener('click', function () {
    if (!confirm('এই ব্রাউজারে রাখা পুরনো key মুছে নতুন করে সেটআপ করবেন?')) return;
    GH.forget(); $('#login-err').textContent = ''; githubForm();
  });

  // Left alone for 30 minutes: lock. The key leaves the memory; the unsaved work stays and is back after the password.
  var used = Date.now();
  ['pointerdown', 'keydown', 'scroll'].forEach(function (t) { document.addEventListener(t, function () { used = Date.now(); }, true); });
  if (GH) setInterval(function () {
    if ($('#app').hidden || Date.now() - used < (window.CMS_IDLE_MS || 30 * 60000)) return;
    GH.api('/logout', { method: 'POST' }); state.locked = true; showLogin(); githubForm(); $('#login-note').textContent = '৩০ মিনিট ব্যবহার না হওয়ায় লক হয়েছে। পাসওয়ার্ড দিলে আগের জায়গায় ফিরবেন।';
  }, window.CMS_IDLE_MS ? 200 : 15000);

  function boot() {
    if (GH) return githubForm();
    api('/session').then(function (s) {
      if (!s.configured) { $('#login').hidden = false; $('#setup').hidden = false; $('#login-note').textContent = 'The admin is locked.'; $('#pw').disabled = true; return; }
      if (s.authed) start(); else { $('#login').hidden = false; $('#pw').focus(); }
    }).catch(function () { $('#login').hidden = false; $('#login-err').textContent = 'Cannot reach the server. The admin only works on the deployed Netlify site (or the local dev server).'; });
  }
  function start(weak) {
    if (GH) return api('/content').then(function (c) {
      $('#login').hidden = true; $('#app').hidden = false;
      state.draft = c; state.saved = JSON.stringify(c); last = state.saved; renderTabs(); render(); setFrame(HOME); updateStatus();
    });
    $('#login').hidden = true; $('#app').hidden = false;
    api('/content').catch(function () { return {}; }).then(function (c) {
      c = c && typeof c === 'object' ? c : {};
      var seed = Object.keys(c).length ? Promise.resolve(c) : fetch('/content.default.json').then(function (r) { return r.ok ? r.json() : c; }).catch(function () { return c; });
      return seed.then(function (cc) { state.draft = cc; state.saved = Object.keys(c).length ? JSON.stringify(cc) : '{}'; last = JSON.stringify(cc); renderTabs(); render(); setFrame(HOME); updateStatus(); });
    }).then(function () {
      if (weak) toast('পাসওয়ার্ড ১০ অক্ষরের বেশি হলে ভালো।', true);
    });
  }

  /* ---------- preview bridge ---------- */
  window.addEventListener('message', function (ev) {
    if (ev.origin !== location.origin || !ev.data || !ev.data.cms) return;
    var m = ev.data;
    if (m.type === 'ready') { state.frameReady = true; if (m.projects && m.projects.length) state.origProjects = m.projects; take(m); state.again = true; sendDraft(); }
    if (m.type === 'state') { take(m); if (state.again || !document.activeElement.closest('#panel')) { state.again = false; render(); } }
    if (m.type === 'info') { state.info = m.info; if (state.onInfo) state.onInfo(m.info); }
    if (m.type === 'select') { state.info = m.info; state.focus = m.info.key; state.part = m.info.region === 'mobile-menu' ? 'header' : m.info.region; state.find = ''; openTab('content'); }
    if (m.type === 'select-section') { if (m.gen) { state.openSec = m.id; state.secSel = m.id; openTab('sections'); } else { state.part = m.id; state.focus = null; openTab('content'); $('#panel').scrollTop = 0; } }
    if (m.type === 'select-box') { state.openBox = m.id; openTab('contact'); var fb = $('#form-boxes'); if (fb) ((fb.querySelector('details[open]')) || fb).scrollIntoView({ block: 'center' }); see(false); }
    if (m.type === 'select-project') { var list = state.draft.projects || state.origProjects; state.proj = list[m.i] || null; state.cat = ''; state.find = ''; openTab('projects'); showOpen(); }
  });
  function take(m) {
    if (m.sections && m.sections.length) state.sections = m.sections;
    if (m.parts) Object.keys(m.parts).forEach(function (k) { state.parts[k] = m.parts[k]; });
    if (m.profile && !m.cv) state.profile = m.profile;
    if (m.cats) state.cats = m.cats;
    if (m.boxes) state.boxes = m.boxes;
  }
  function frameMsg(m) { m.cms = true; $('#frame').contentWindow.postMessage(m, location.origin); }

  /* ---------- tabs ---------- */
  var TABS = [['content', 'লেখা ও ছবি'], ['projects', 'প্রজেক্ট'], ['contact', 'যোগাযোগ'], ['sections', 'সেকশন'], ['design', 'ডিজাইন'], ['pages', 'নতুন পেজ'], ['settings', 'সেটিংস']];
  function openTab(id) {
    state.tab = id;
    if (id === 'content' && state.part === 'cv') setFrame(HOME + 'cv.html'); else if (id !== 'pages' || state.openPage == null) setFrame(HOME);
    renderTabs(); render();
    if (id !== 'content' || !state.focus) return;
    var el = document.querySelector('[data-f="' + CSS.escape(state.focus) + '"]');
    if (el) { for (var d = el.parentNode; d; d = d.parentNode) if (d.tagName === 'DETAILS') d.open = true; el.scrollIntoView({ block: 'center' }); }
    see(false);
  }
  function renderTabs() {
    var t = $('#tabs'); t.innerHTML = '';
    TABS.forEach(function (x) { t.appendChild(h('button', { class: state.tab === x[0] ? 'on' : '', text: x[1], onclick: function () { state.focus = null; openTab(x[0]); $('#panel').scrollTop = 0; var at = { projects: 'portfolio', contact: 'contact' }[x[0]]; if (at && state.frameReady) frameMsg({ type: 'scroll', id: at }); } })); });
  }
  function render() {
    var p = $('#panel'), top = p.scrollTop; p.innerHTML = ''; state.onInfo = null;
    ({ content: tabContent, projects: tabProjects, contact: tabContact, sections: tabSections, design: tabDesign, pages: tabPages, settings: tabSettings })[state.tab](p);
    p.querySelectorAll('textarea.auto').forEach(grow);
    p.scrollTop = top; updateStatus();
  }
  function grow(t) { t.style.height = 'auto'; t.style.height = Math.min(320, t.scrollHeight + 2) + 'px'; }

  /* ---------- form fields ---------- */
  function F(label, input, hint) { return h('div', { class: 'f' }, [h('label', { text: label }), input, hint ? h('span', { class: 'muted', text: hint }) : null]); }
  function txt(obj, key, o) {
    o = o || {};
    var el = h(o.area ? 'textarea' : 'input', { type: o.area ? null : (o.type || 'text'), value: obj[key] == null ? '' : obj[key], placeholder: o.ph || '' });
    el.addEventListener('input', function () { var v = el.value; if (o.num) v = v === '' ? '' : Number(v); if (v === '' || v == null) delete obj[key]; else obj[key] = v; if (o.after) o.after(); changed(); });
    return el;
  }
  function sel(obj, key, opts, o) {
    o = o || {};
    var s = h('select', null, opts.map(function (x) { var v = Array.isArray(x) ? x[0] : x, l = Array.isArray(x) ? x[1] : x; return h('option', { value: v, text: l || 'আগেরটা' }); }));
    s.value = obj[key] == null ? '' : String(obj[key]);
    s.addEventListener('change', function () { if (s.value === '') delete obj[key]; else obj[key] = s.value; if (o.after) o.after(); changed(true); });
    return s;
  }
  function chk(obj, key, label, o) {
    o = o || {};
    var c = h('input', { type: 'checkbox' }); c.checked = !!obj[key];
    c.addEventListener('change', function () { if (c.checked) obj[key] = true; else delete obj[key]; if (o.after) o.after(); changed(true); });
    return h('label', { class: 'row', style: 'gap:.4rem;margin-bottom:.6rem' }, [h('span', { class: 'fixed' }, [c]), h('span', { text: label })]);
  }
  function color(obj, key, fallback, o) {
    o = o || {};
    var c = h('input', { type: 'color', value: obj[key] || fallback || '#7c5cfc' });
    var on = !!obj[key];
    var clear = h('button', { class: 'btn sm fixed', text: on ? '↺' : '–', onclick: function () { delete obj[key]; changed(true); render(); } });
    c.addEventListener('input', function () { obj[key] = c.value; clear.textContent = '↺'; changed(); });
    return h('div', { class: 'row' }, [h('span', { class: 'fixed' }, [c]), h('span', { class: 'muted', text: obj[key] || 'আগের রং' }), clear]);
  }
  function imageField(obj, key, label, after) {
    var inp = txt(obj, key, { ph: 'https://… বা আপলোড', after: function () { th.src = viewUrl(obj[key] || ''); th.hidden = !obj[key]; if (after) after(); } });
    var th = h('img', { class: 'thumb', loading: 'lazy', src: viewUrl(obj[key] || ''), hidden: !obj[key], alt: '' });
    var file = h('input', { type: 'file', accept: 'image/*', hidden: true });
    file.addEventListener('change', function () {
      if (!file.files[0]) return;
      upload(file.files[0]).then(function (url) { obj[key] = url; inp.value = url; th.src = viewUrl(url); th.hidden = false; if (after) after(); changed(true); toast('ছবি যোগ হয়েছে'); }).catch(function (e) { toast(e.message, true); });
      file.value = '';
    });
    return F(label, h('div', { class: 'img-row' }, [th, inp, h('button', { class: 'btn sm', type: 'button', text: 'আপলোড', onclick: function () { file.click(); } }), file]));
  }
  var MAX_VIDEO_MB = 20, MAX_FILE_MB = 25, FILE_TYPES = '.psd,.ai,.eps,.zip,.rar,.7z,.pdf,.docx,.pptx,.xlsx';
  function videoFrame(f) {
    return new Promise(function (resolve, reject) {
      var v = document.createElement('video'), u = URL.createObjectURL(f);
      setTimeout(reject, 8000);
      v.muted = true; v.playsInline = true; v.preload = 'auto'; v.onerror = reject;
      v.onloadeddata = function () { v.currentTime = Math.min(1, (v.duration || 2) / 2); };
      v.onseeked = function () {
        var s = Math.min(1, 900 / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement('canvas');
        c.width = Math.round(v.videoWidth * s); c.height = Math.round(v.videoHeight * s);
        c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
        c.toBlob(function (b) { URL.revokeObjectURL(u); if (b) resolve(b); else reject(); }, 'image/webp', 0.84);
      };
      v.src = u;
    });
  }
  function sendFile(blob, name, type, file) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onerror = function () { reject(new Error('ফাইলটা পড়া যায়নি')); };
      r.onload = function () { api('/upload', { method: 'POST', body: { name: name, type: type, file: !!file, data: String(r.result).split(',')[1] } }).then(function (j) { resolve(j.url); }, reject); };
      r.readAsDataURL(blob);
    });
  }
  // One picture gives both: the big one that opens, and a small one for the strip.
  function projectPicture(f) {
    return new Promise(function (resolve, reject) {
      var img = new Image(), u = URL.createObjectURL(f);
      function draw(w, hgt, sh, q) { return new Promise(function (ok, no) { var c = document.createElement('canvas'); c.width = w; c.height = hgt; c.getContext('2d').drawImage(img, 0, 0, img.width, sh, 0, 0, w, hgt); c.toBlob(function (b) { if (b) ok(b); else no(new Error('ছবিটা পড়া যায়নি')); }, 'image/webp', q); }); }
      img.onerror = function () { reject(new Error('এটা ঠিক ছবি নয়')); };
      img.onload = function () {
        var s = Math.min(1, 1400 / img.width, 15000 / img.height), w = Math.round(img.width * s), t = Math.min(1, 800 / img.width), part = Math.min(img.height, img.width * 1.25);
        Promise.all([draw(w, Math.round(img.height * s), img.height, 0.84), draw(Math.round(img.width * t), Math.round(part * t), part, 0.82)]).then(function (b) {
          URL.revokeObjectURL(u);
          return sendFile(b[0], f.name, 'image/webp').then(function (full) { return sendFile(b[1], 'small-' + f.name, 'image/webp').then(function (small) { resolve({ full: full, image: small }); }); });
        }).catch(reject);
      };
      img.src = u;
    });
  }
  // An SVG is a small web page: scripts and outside links in it are taken out before it goes on the site.
  function cleanSvg(text) {
    var doc = new DOMParser().parseFromString(text, 'image/svg+xml'), root = doc.documentElement;
    if (root.nodeName !== 'svg' || doc.querySelector('parsererror')) throw new Error('এটা ঠিক SVG নয়');
    root.querySelectorAll('*').forEach(function (e) { if (/^(script|foreignobject|iframe|object|embed|handler|set|animate\w*|a)$/i.test(e.localName)) e.remove(); });
    [root].concat(Array.prototype.slice.call(root.querySelectorAll('*'))).forEach(function (e) {
      Array.prototype.slice.call(e.attributes).forEach(function (a) { if (/^on/i.test(a.localName) || (a.localName === 'href' && !/^(#|data:image\/(png|jpe?g|webp|gif);)/i.test(a.value.trim()))) e.removeAttributeNode(a); });
    });
    return new XMLSerializer().serializeToString(root);
  }
  function upload(f) {
    return new Promise(function (resolve, reject) {
      var type = f.type;
      function send(blob, name, t) { sendFile(blob, name, t).then(resolve, reject); }
      if (type === 'image/svg+xml' || type === 'image/gif') { if (f.size > 3.5e6) return reject(new Error('ছবি ৩.৫ MB-এর কম হতে হবে')); if (type === 'image/gif') return send(f, f.name, type); return f.text().then(cleanSvg).then(function (s) { send(new Blob([s], { type: type }), f.name, type); }).catch(reject); }
      var img = new Image(), u = URL.createObjectURL(f);
      img.onload = function () {
        var max = 1800, s = Math.min(1, max / Math.max(img.width, img.height));
        var c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        c.toBlob(function (b) { URL.revokeObjectURL(u); if (!b) return reject(new Error('ছবিটা পড়া যায়নি')); send(b, f.name, 'image/webp'); }, 'image/webp', 0.86);
      };
      img.onerror = function () { reject(new Error('এটা ঠিক ছবি নয়')); };
      img.src = u;
    });
  }
  var ANIMS = [['', 'নেই'], ['float', 'ভাসা'], ['pulse', 'ছোট-বড় হওয়া'], ['bounce', 'লাফানো'], ['shake', 'কাঁপা'], ['glow', 'আলো জ্বলা'], ['spin', 'ধীরে ঘোরা'], ['shimmer', 'লেখায় চকচকে আলো']];

  /* ---------- CONTENT tab: every text, picture, link and list of the page as a form ---------- */
  var PARTS = [['header', 'মেনু'], ['home', 'শুরু (Hero)'], ['about', 'About'], ['services', 'Services'], ['skills', 'Skills'], ['resume', 'Resume'], ['portfolio', 'Portfolio'], ['testimonials', 'Testimonials'], ['contact', 'Contact'], ['footer', 'Footer'], ['cv', 'CV']];
  var LIST = { menu: 'মেনুর লিংক', tools: 'টুলের লোগো', stats: 'সংখ্যা', services: 'সার্ভিস', points: 'সার্ভিসের পয়েন্ট', skills: 'স্কিল', facts: 'বাঁ পাশের তথ্য', work: 'কাজের অভিজ্ঞতা', logos: 'লোগো', reviews: 'রিভিউ', ways: 'যোগাযোগের বাটন', socials: 'সোশ্যাল লিংক', topics: 'ফর্মের বিষয়', budgets: 'বাজেট', footmenu: 'ফুটারের লিংক', footsocials: 'সোশ্যাল আইকন', cvcontact: 'যোগাযোগের তথ্য', cvtags: 'স্কিল', cvpoints: 'পয়েন্ট', cvservices: 'সার্ভিস' };
  var ICONS = 'analytics chatbot chatgpt claude content crm css databases facebook figma gemini github gmail google-ads google-calendar google html instagram javascript linkedin make meta n8n nextjs php react shopify telegram video-editing whatsapp wix woocommerce wordpress x youtube'.split(' ');
  function listName(id) { return LIST[id.split('|').pop().replace(/-\d+$/, '')] || 'লাইন'; }
  function edit(k) { var all = (state.draft.edits = state.draft.edits || {}); return (all[k] = all[k] || {}); }
  function peek(k) { return (state.draft.edits || {})[k] || {}; }
  function now(f, i) { var v = peek(f.k)[i ? 't' + (i + 1) : 't']; return v == null ? f.t[i] : v; }
  function nameOf(f) {
    if (f.kind === 'img') return f.src && /assets\/icons/.test(f.src) ? 'আইকন' : 'ছবি';
    if (f.kind === 'tech') return 'টুলের নাম'; if (f.kind === 'num') return 'সংখ্যা'; if (f.kind === 'field') return 'ফর্মের ঘরের নমুনা লেখা'; if (f.kind === 'avatar') return 'নামের অক্ষর'; if (f.kind === 'icon') return 'আইকনের লিংক';
    if (/eyebrow/.test(f.cls)) return 'উপরের ছোট লেখা';
    if (/form-error/.test(f.cls)) return 'ভুল হলে যে লেখা আসে';
    if (/stat-label/.test(f.cls)) return 'সংখ্যার নিচের লেখা';
    if (f.btn) return 'বাটন';
    if (f.tag === 'a') return 'লিংক';
    if (/^h\d$/.test(f.tag)) return 'শিরোনাম';
    if (f.tag === 'p') return 'বর্ণনা';
    return 'লেখা';
  }
  function set(f, prop, v, base) { var e = edit(f.k); if (v === base) delete e[prop]; else e[prop] = v; changed(); }
  function aim(f) { return function () { if (state.shown !== f.k) { state.shown = f.k; frameMsg({ type: 'select-key', key: f.k, scroll: true }); } }; }
  function iconPicker(done) {
    var box = h('div', { class: 'icons', hidden: true }, ICONS.map(function (n) { var u = 'assets/icons/' + n + '.svg'; return h('button', { type: 'button', title: n, 'aria-label': n, onclick: function () { box.hidden = true; done(u); } }, [h('img', { src: viewUrl(u), alt: '', loading: 'lazy' })]); }));
    return [h('button', { class: 'btn sm', type: 'button', text: 'আইকন বাছুন', onclick: function () { box.hidden = !box.hidden; } }), box];
  }
  function picture(f, label) {
    var th = h('img', { class: 'thumb', alt: '', src: viewUrl(peek(f.k).src || f.src || ''), hidden: !(peek(f.k).src || f.src) });
    function use(u) { edit(f.k).src = u; th.src = viewUrl(u); th.hidden = false; changed(true); aim(f)(); }
    var file = h('input', { type: 'file', accept: 'image/*', hidden: true });
    file.addEventListener('change', function () { var x = file.files[0]; file.value = ''; if (x) upload(x).then(function (u) { use(u); toast('ছবি যোগ হয়েছে'); }).catch(function (e) { toast(e.message, true); }); });
    var pick = f.kind !== 'avatar' && (f.kind !== 'img' || /assets\/icons/.test(f.src || '')) ? iconPicker(use) : [];
    return h('div', { class: 'pic' }, [h('div', { class: 'img-row' }, [th, h('button', { class: 'btn sm', type: 'button', text: label || 'ছবি বদলান', onclick: function () { file.click(); } }), pick[0], file]), pick[1]]);
  }
  function fieldBox(f, plain) {
    var box = h('div', { class: 'fld' + (state.focus === f.k ? ' on' : '') + (peek(f.k).hide ? ' gone' : ''), 'data-f': f.k });
    var more = h('button', { class: 'gear', type: 'button', title: 'রং, সাইজ, লুকানো', 'aria-label': 'আরও অপশন', text: '⋯', onclick: function () { opts.hidden = !opts.hidden; if (!opts.hidden) fill(); } });
    var opts = h('div', { class: 'opts', hidden: true });
    if (!plain) box.appendChild(h('div', { class: 'fld-h' }, [h('span', { class: 'lbl', text: nameOf(f) }), more]));
    if (f.kind === 'img') box.appendChild(picture(f));
    f.t.forEach(function (base, i) {
      var v = now(f, i), long = base.length > 46 || String(v).length > 46;
      var inp = h(long ? 'textarea' : 'input', { class: long ? 'auto' : null, rows: long ? 1 : null, value: v, 'aria-label': nameOf(f) });
      inp.addEventListener('input', function () { set(f, i ? 't' + (i + 1) : 't', inp.value.replace(/\s*\n\s*/g, ' '), base); if (long) grow(inp); });
      inp.addEventListener('focus', aim(f));
      box.appendChild(plain && !i ? h('div', { class: 'row' }, [inp, h('span', { class: 'fixed' }, [more])]) : inp);
    });
    if (f.kind === 'tech' || f.kind === 'avatar') box.appendChild(picture(f, f.kind === 'avatar' ? 'ক্লায়েন্টের ছবি দিন' : 'লোগো আপলোড'));
    if (f.href != null) {
      if (f.net && peek(f.k).href == null && f.k.indexOf('|') < 0) box.appendChild(h('button', { class: 'link', type: 'button', text: 'লিংক বদলাতে “যোগাযোগ” ট্যাবে যান →', onclick: function () { openTab('contact'); } }));
      else {
        var u = h('input', { value: peek(f.k).href == null ? f.href : peek(f.k).href, 'aria-label': 'লিংক', placeholder: 'https://… বা #contact' });
        u.addEventListener('input', function () { set(f, 'href', u.value.trim(), f.href); }); u.addEventListener('focus', aim(f));
        box.appendChild(h('div', { class: 'row url' }, [h('span', { class: 'fixed muted', text: 'লিংক' }), u]));
      }
    }
    if (f.kind === 'icon') box.appendChild(picture(f, 'আইকন আপলোড'));
    box.appendChild(opts);
    function fill() {
      var e = edit(f.k), at = state.info && state.info.key === f.k ? state.info : null; opts.innerHTML = '';
      aim(f)();
      if (f.kind === 'text' || f.kind === 'num') {
        opts.appendChild(F('লেখার রং', color(e, 'color', at && at.colorNow)));
        if (f.btn || /btn/.test(f.cls)) opts.appendChild(F('বাটনের রং', color(e, 'bg', at && at.bgNow)));
        opts.appendChild(F('লেখার সাইজ (১ = সাধারণ)', txt(e, 'size', { num: true, type: 'number', ph: at ? String(at.sizeNow) : '1' })));
      }
      if (f.kind === 'img' || f.kind === 'icon') { var al = h('input', { value: e.alt == null ? f.alt : e.alt }); al.addEventListener('input', function () { set(f, 'alt', al.value, f.alt); }); opts.appendChild(F('ছবিতে কী আছে (Google-এর জন্য)', al)); }
      if (f.href != null) opts.appendChild(chk(e, 'newTab', 'নতুন ট্যাবে খুলবে'));
      if (f.kind !== 'field' && f.kind !== 'tech') { opts.appendChild(F('অ্যানিমেশন', sel(e, 'anim', ANIMS))); }
      if (f.kind !== 'field') opts.appendChild(chk(e, 'hide', 'সাইট থেকে লুকান', { after: function () { box.classList.toggle('gone', !!e.hide); } }));
      opts.appendChild(h('button', { class: 'btn sm', type: 'button', text: '↺ আগের মতো করুন', onclick: function () { delete state.draft.edits[f.k]; changed(true); render(); } }));
    }
    return box;
  }
  /* lists */
  function firstText(nodes) {
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i]; if (n.list || n.deco) continue;
      if (n.t.length && n.kind !== 'avatar') return n.t.map(function (x, j) { return now(n, j); }).join(' ');
    }
    for (i = 0; i < nodes.length; i++) if (!nodes[i].list) { var a = nodes[i], u = a.href || ''; return a.alt || u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 30) || (peek(a.k).src || a.src || '').split('/').pop().replace(/\.\w+$/, ''); }
    return '';
  }
  function saveList(id, items, gone) {
    var all = (state.draft.lists = state.draft.lists || {}), d = ((all[id] || {}).d || []).concat(gone || []);
    all[id] = { o: items.map(function (it) { return it.of ? { id: it.id, of: it.of } : it.id; }), d: d };
    state.again = true; changed(true);
  }
  // The names used by a copy: "copy id | name in the original".
  function renamer(id, it, cid) {
    var pre = id.split('|').slice(0, -1).map(function (x) { return x + '|'; }).join('');
    return function (key) {
      var end = key.split('|').pop(), base = (it.of ? it.id + '|' : '') + pre + end;
      return key.slice(-base.length) === base ? key.slice(0, key.length - base.length) + cid + '|' + pre + end : null;
    };
  }
  function eachKey(nodes, onKey, onList) { nodes.forEach(function (n) { if (n.list) { onList(n.list); n.items.forEach(function (x) { eachKey(x.f, onKey, onList); }); } else onKey(n.k); }); }
  function listBox(L) {
    var name = listName(L.list), items = L.items, box = h('div', { class: 'list' }), many = items.some(function (it) { return it.f.length !== 1 || it.f[0].t.length !== 1 || it.f[0].href != null || it.f[0].kind !== 'text'; });
    function shift(i, d) { var a = items.slice(); a.splice(i + d, 0, a.splice(i, 1)[0]); saveList(L.list, a); }
    function copy(it, i) {
      var cid = 'c' + Math.random().toString(36).slice(2, 8), to = renamer(L.list, it, cid), E = state.draft.edits = state.draft.edits || {}, C = state.draft.lists = state.draft.lists || {};
      eachKey(it.f, function (k) { var n = to(k); if (n && E[k]) E[n] = clone(E[k]); }, function (l) { var n = to(l); if (n && C[l]) C[n] = clone(C[l]); });
      var a = items.slice(); a.splice(i + 1, 0, { id: cid, of: it.of || it.id });
      state.open[L.list + cid] = true; saveList(L.list, a);
      toast('একটা কপি যোগ হয়েছে। এখন লেখা বদলান।');
    }
    function remove(it, i) {
      if (items.length === 1) return toast('অন্তত একটা রাখতে হবে। পুরোটা বাদ দিতে সেকশনটা লুকান।', true);
      if (it.of) eachKey(it.f, function (k) { if (state.draft.edits) delete state.draft.edits[k]; }, function (l) { if (state.draft.lists) delete state.draft.lists[l]; });
      saveList(L.list, items.filter(function (x) { return x !== it; }), it.of ? [] : [it.id]);
    }
    items.forEach(function (it, i) {
      var tools = [h('button', { class: 'btn sm', type: 'button', title: 'উপরে', 'aria-label': 'উপরে', text: '↑', disabled: !i, onclick: function (e) { e.preventDefault(); shift(i, -1); } }),
        h('button', { class: 'btn sm', type: 'button', title: 'নিচে', 'aria-label': 'নিচে', text: '↓', disabled: i === items.length - 1, onclick: function (e) { e.preventDefault(); shift(i, 1); } }),
        h('button', { class: 'btn sm', type: 'button', title: 'কপি করে নতুন একটা', 'aria-label': 'কপি', text: '⧉', onclick: function (e) { e.preventDefault(); copy(it, i); } }),
        h('button', { class: 'btn sm danger', type: 'button', title: 'মুছুন', 'aria-label': 'মুছুন', text: '✕', onclick: function (e) { e.preventDefault(); remove(it, i); } })];
      if (!many) { box.appendChild(h('div', { class: 'li' }, [fieldBox(it.f[0], true)].concat(tools))); return; }
      var id = L.list + it.id, pic = it.f.filter(function (n) { return !n.list && !n.deco && (n.src || peek(n.k).src); })[0];
      var d = h('details', { class: 'item', open: !!state.open[id] }, [h('summary', null, [pic ? h('img', { class: 'mini', alt: '', src: viewUrl(peek(pic.k).src || pic.src) }) : null, h('span', { class: 'name', text: firstText(it.f) || name + ' ' + (i + 1) })].concat(tools))]);
      var full = false;
      function fillIn() { if (full) return; full = true; nodes(it.f, d); d.querySelectorAll('textarea.auto').forEach(grow); }
      d.addEventListener('toggle', function () { if (d.open) state.open[id] = true; else delete state.open[id]; if (d.open) fillIn(); });
      if (state.focus && has(it.f, state.focus)) { d.open = true; } if (d.open) fillIn();
      box.appendChild(d);
    });
    var foot = h('div', { class: 'row', style: 'margin-top:.4rem' }, [h('button', { class: 'btn sm primary fixed', type: 'button', text: '+ নতুন ' + name, onclick: function () { copy(items[items.length - 1], items.length - 1); } })]);
    if ((state.draft.lists || {})[L.list]) foot.appendChild(h('button', { class: 'btn sm fixed', type: 'button', text: '↺ আগের লিস্ট', onclick: function () { if (!confirm('এই লিস্ট আগের মতো করবেন? যোগ করা জিনিস মুছে যাবে।')) return; delete state.draft.lists[L.list]; state.again = true; changed(true); } }));
    box.appendChild(foot);
    return h('div', { class: 'group' }, [h('h4', { text: name + ' (' + items.length + ')' }), box]);
  }
  function has(list, k) { return list.some(function (n) { return n.list ? n.items.some(function (i) { return has(i.f, k); }) : n.k === k; }); }
  function nodes(list, p) {
    var extra = list.filter(function (n) { return n.deco; });
    list.forEach(function (n) { if (!n.deco) p.appendChild(n.list ? listBox(n) : fieldBox(n)); });
    if (extra.length) p.appendChild(h('details', { class: 'deco', open: extra.some(function (n) { return n.k === state.focus; }) }, [h('summary', { text: 'অ্যানিমেশনের ভেতরের ছোট লেখা ও ছবি (' + extra.length + ')' })].concat(extra.map(function (n) { return fieldBox(n); }))));
  }
  function tabContent(p) {
    var find = h('input', { type: 'search', placeholder: 'সাইটের যেকোনো লেখা খুঁজুন…', 'aria-label': 'লেখা খুঁজুন', value: state.find || '' }), body = h('div');
    p.appendChild(h('div', { class: 'hint', text: 'ডান পাশের প্রিভিউতে যেকোনো লেখা বা ছবিতে চাপুন, এখানে তার ঘর খুলে যাবে। অথবা নিচ থেকে অংশ বাছুন।' }));
    p.appendChild(find);
    p.appendChild(h('div', { class: 'chips' }, PARTS.map(function (x) { return h('button', { type: 'button', class: state.part === x[0] && !state.find ? 'on' : '', text: x[1], onclick: function () { state.part = x[0]; state.focus = null; state.find = ''; openTab('content'); $('#panel').scrollTop = 0; if (x[0] !== 'cv') frameMsg({ type: 'scroll', id: x[0] }); } }); })));
    p.appendChild(body);
    find.addEventListener('input', function () { state.find = find.value; draw(); });
    function draw() {
      body.innerHTML = '';
      var q = (state.find || '').trim().toLowerCase();
      if (q) {
        var n = 0;
        PARTS.forEach(function (x) { (function go(list) { list.forEach(function (f) { if (f.list) return f.items.forEach(function (i) { go(i.f); }); if (n < 60 && f.t.some(function (t, i) { return String(now(f, i)).toLowerCase().indexOf(q) > -1; })) { n++; body.appendChild(h('div', { class: 'muted small', text: x[1] })); body.appendChild(fieldBox(f)); } }); })(state.parts[x[0]] || []); });
        if (!n) body.appendChild(h('p', { class: 'muted', text: 'এই লেখা পাওয়া যায়নি। প্রজেক্ট হলে “প্রজেক্ট” ট্যাবে খুঁজুন।' }));
      } else {
        if (state.part === 'portfolio') body.appendChild(h('button', { class: 'btn primary', style: 'margin-bottom:.8rem', text: 'প্রজেক্ট যোগ বা এডিট করুন →', onclick: function () { openTab('projects'); } }));
        if (state.part === 'cv') body.appendChild(h('p', { class: 'muted', text: 'এখানে CV বদলালে “Download PDF” বাটন নতুন CV-টাই PDF করে দেবে। নিজের বানানো PDF থাকলে “যোগাযোগ” ট্যাবে আপলোড করুন।' }));
        if (state.part === 'contact') body.appendChild(formBoxes());
        if (state.parts[state.part]) nodes(state.parts[state.part], body); else body.appendChild(h('p', { class: 'muted', text: 'লোড হচ্ছে…' }));
      }
      body.querySelectorAll('textarea.auto').forEach(grow);
    }
    draw(); setTimeout(function () { body.querySelectorAll('textarea.auto').forEach(grow); });
  }

  /* ---------- the contact form's own boxes: add, change, move, remove ---------- */
  function formBoxes() {
    var list = clone(state.draft.formBoxes || state.boxes || []), box = h('div', { class: 'group', id: 'form-boxes' });
    function keep() { state.draft.formBoxes = list; }
    function redo() { keep(); changed(true); draw(); setTimeout(function () { frameMsg({ type: 'scroll', id: 'contact-form' }); }, 150); }
    function draw() {
      box.innerHTML = '';
      box.appendChild(h('h4', { text: 'ফর্মের ঘর (' + list.length + ')' }));
      list.forEach(function (it, i) {
        function b(text, title, off, fn, cls) { return h('button', { class: 'btn sm' + (cls || ''), type: 'button', text: text, title: title, 'aria-label': title, disabled: off, onclick: function (e) { e.preventDefault(); fn(); redo(); } }); }
        var name = h('span', { class: 'name', text: it.label || 'নাম ছাড়া ঘর' });
        var d = h('details', { class: 'item', open: state.openBox === it.id }, [h('summary', null, [name,
          b('↑', 'উপরে', !i, function () { list.splice(i - 1, 0, list.splice(i, 1)[0]); }),
          b('↓', 'নিচে', i === list.length - 1, function () { list.splice(i + 1, 0, list.splice(i, 1)[0]); }),
          b('✕', 'মুছুন', false, function () { list.splice(i, 1); }, ' danger')]),
          F('ঘরের নাম', txt(it, 'label', { after: function () { name.textContent = it.label || 'নাম ছাড়া ঘর'; keep(); } }), 'নাম খালি থাকলে ঘরটা সাইটে দেখাবে না।'),
          F('ভেতরের হালকা লেখা (উদাহরণ)', txt(it, 'ph', { after: keep })),
          chk(it, 'req', 'এটা ভরতেই হবে', { after: keep }),
          chk(it, 'big', 'বড় ঘর (বেশি লেখার জন্য)', { after: keep })]);
        d.addEventListener('toggle', function () { if (d.open) state.openBox = it.id; else if (state.openBox === it.id) state.openBox = null; });
        box.appendChild(d);
      });
      box.appendChild(h('div', { class: 'row', style: 'margin-top:.4rem' }, [
        h('button', { class: 'btn sm primary fixed', type: 'button', text: '+ নতুন ঘর', disabled: list.length >= 12, onclick: function () {
          var it = { id: uid('b'), label: 'New box' }; list.push(it); state.openBox = it.id; redo();
          var el = box.querySelector('details[open] input'); if (el) { el.focus(); el.select(); }
        } }),
        state.draft.formBoxes ? h('button', { class: 'btn sm fixed', type: 'button', text: '↺ শুরুর ঘরগুলো', onclick: function () { if (!confirm('ফর্মের ঘরগুলো শুরুতে যেমন ছিল তেমন করবেন?')) return; delete state.draft.formBoxes; list = clone(state.boxes || []); changed(true); draw(); } }) : null]));
      box.appendChild(h('span', { class: 'muted', text: 'নাম, ইমেইল আর মেসেজের ঘর সব সময় থাকবে, ওগুলো ছাড়া মেসেজ যাবে না।' }));
    }
    draw();
    return box;
  }

  /* ---------- CONTACT tab: one box per address, used everywhere on the site ---------- */
  var NETS = [['email', 'ইমেইল', 'you@mail.com'], ['whatsapp', 'WhatsApp (নম্বর বা লিংক)', '+8801…'], ['telegram', 'Telegram', '@username'], ['facebook', 'Facebook', 'https://facebook.com/…'], ['instagram', 'Instagram', 'https://instagram.com/…'], ['linkedin', 'LinkedIn', 'https://linkedin.com/in/…'], ['x', 'X (Twitter)', 'https://x.com/…'], ['github', 'GitHub', 'https://github.com/…']];
  function tabContact(p) {
    var pr = (state.draft.profile = state.draft.profile || {});
    p.appendChild(h('div', { class: 'hint', text: 'এখানে একবার বদলালে Contact, Footer আর CV, সব জায়গায় বদলে যাবে।' }));
    NETS.forEach(function (n) {
      var cur = state.profile[n[0]] || { value: '', keys: [] };
      var el = h('input', { value: pr[n[0]] || cur.value, placeholder: n[2] });
      el.addEventListener('input', function () {
        var v = el.value.trim();
        cur.keys.forEach(function (k) { var e = (state.draft.edits || {})[k]; if (e) { delete e.href; delete e.t; } }); // one address everywhere
        if (v) pr[n[0]] = v; else delete pr[n[0]];
        changed();
      });
      p.appendChild(F(n[1], el));
    });
    p.appendChild(h('h3', { style: 'margin-top:1.2rem', text: 'Contact ফর্ম' }));
    p.appendChild(formBoxes());
    p.appendChild(F('ফর্মের মেসেজ কোন ইমেইলে আসবে', txt(pr, 'formEmail', { type: 'email', ph: (state.profile.email || {}).value || '' }), 'ইমেইল বদলালে প্রথম মেসেজের পর নতুন ঠিকানায় একটা মেইল আসবে। সেখানে একবার “Activate Form” চাপতে হবে।'));
    p.appendChild(F('Telegram-এ মেসেজ আনার Google Script লিংক', txt(pr, 'formHook', { ph: 'https://script.google.com/macros/s/…/exec' }), 'লিংক দেওয়া থাকলে ফর্মের মেসেজ আপনার Telegram আর Gmail-এ যায়।'));
    p.appendChild(h('h3', { style: 'margin-top:1.2rem', text: 'CV' }));
    var file = h('input', { type: 'file', accept: 'application/pdf', hidden: true }), note = h('span', { class: 'muted', text: pr.cv ? pr.cv.split('/').pop() : 'এখন সাইটের আগের PDF আছে' });
    file.addEventListener('change', function () { var f = file.files[0]; file.value = ''; if (!f) return; if (f.size > 10 * 1048576) return toast('PDF ১০ MB-এর কম হতে হবে', true); sendFile(f, f.name, 'application/pdf').then(function (u) { pr.cv = u; changed(true); render(); toast('CV যোগ হয়েছে'); }).catch(function (e) { toast(e.message, true); }); });
    p.appendChild(h('div', { class: 'row' }, [h('button', { class: 'btn fixed', type: 'button', text: 'নতুন CV (PDF) আপলোড', onclick: function () { file.click(); } }), note, file, pr.cv ? h('button', { class: 'btn sm fixed', text: '↺ আগেরটা', onclick: function () { delete pr.cv; changed(true); render(); } }) : null]));
    p.appendChild(h('button', { class: 'btn', style: 'margin-top:.6rem', text: 'CV পেজের লেখা এডিট করুন →', onclick: function () { state.part = 'cv'; state.focus = null; openTab('content'); } }));
  }

  /* ---------- SECTIONS tab ---------- */
  function tabSections(p) {
    p.appendChild(h('div', { class: 'hint', text: 'হোম পেজের কোন অংশ আগে বা পরে থাকবে, কোনটা লুকানো থাকবে, আর নতুন অংশ যোগ করা।' }));
    var order = state.sections.map(function (x) { return x.id; });
    state.sections.forEach(function (sc, i) {
      var hidden = !!(state.draft.hide || {})[sc.id];
      p.appendChild(h('div', { class: 'sec-row' + (hidden ? ' off' : '') + (state.secSel === sc.id ? ' on' : '') }, [
        h('span', { class: 'name', text: sc.label, title: 'ওই অংশে যান', onclick: function () { state.secSel = sc.id; frameMsg({ type: 'scroll', id: sc.id }); render(); } }),
        sc.gen ? h('span', { class: 'chip', text: 'নিজের' }) : null,
        h('button', { class: 'btn sm', title: 'উপরে', text: '↑', disabled: i === 0, onclick: function () { move(order, i, -1); } }),
        h('button', { class: 'btn sm', title: 'নিচে', text: '↓', disabled: i === order.length - 1, onclick: function () { move(order, i, 1); } }),
        h('button', { class: 'btn sm', text: hidden ? 'দেখান' : 'লুকান', onclick: function () { state.draft.hide = state.draft.hide || {}; if (hidden) delete state.draft.hide[sc.id]; else state.draft.hide[sc.id] = true; changed(true); render(); } }),
        sc.gen ? h('button', { class: 'btn sm', text: 'এডিট', onclick: function () { state.openSec = state.openSec === sc.id ? null : sc.id; render(); } }) : null,
        sc.gen ? h('button', { class: 'btn sm danger', text: 'মুছুন', onclick: function () { if (!confirm('এই অংশটা মুছে ফেলবেন?')) return; state.draft.extra = (state.draft.extra || []).filter(function (x) { return x.id !== sc.id; }); state.draft.order = (state.draft.order || []).filter(function (x) { return x !== sc.id; }); changed(true); refreshSections(); } }) : null
      ]));
      if (sc.gen && state.openSec === sc.id) {
        var ex = (state.draft.extra || []).filter(function (x) { return x.id === sc.id; })[0];
        if (ex) p.appendChild(h('div', { class: 'card' }, [F('নাম (শুধু আপনার জন্য)', txt(ex, 'title', { after: function () { } })), F('ব্যাকগ্রাউন্ড', sel(ex, 'bg', [['', 'সাধারণ'], ['alt', 'একটু আলাদা'], ['accent', 'রঙিন']])), blocksEditor(ex.blocks = ex.blocks || [])]));
      }
    });
    p.appendChild(h('button', { class: 'btn primary', style: 'margin-top:.6rem', text: '+ নতুন অংশ যোগ করুন', onclick: function () {
      var id = uid('sec-'); state.draft.extra = state.draft.extra || [];
      var after = state.secSel && state.sections.some(function (x) { return x.id === state.secSel; }) ? state.secSel : 'portfolio';
      state.draft.extra.push({ id: id, title: 'New section', after: after, blocks: [{ type: 'heading', eyebrow: 'New', text: 'Your heading', sub: 'A short line under the heading.', align: 'center' }, { type: 'buttons', align: 'center', items: [{ label: 'Click me', href: '#contact', style: 'primary' }] }] });
      state.openSec = id; changed(true); refreshSections(id);
    } }));
    p.appendChild(h('p', { class: 'muted', text: '“লুকান” চাপলে অংশটা সাইটে দেখা যাবে না, মুছে যাবে না। “দেখান” চাপলে ফিরে আসবে।' }));
  }
  function move(order, i, d) { var j = i + d; var t = order[i]; order[i] = order[j]; order[j] = t; state.draft.order = order.slice(); changed(true); refreshSections(); }
  function refreshSections(scrollTo) {
    state.again = true; sendDraft();
    setTimeout(function () { if (scrollTo) frameMsg({ type: 'scroll', id: scrollTo }); }, 350);
    // sections list updates when the preview answers with 'state'
  }

  /* ---------- BLOCK editor (used by pages and custom sections) ---------- */
  var BLOCKS = [['heading', 'শিরোনাম'], ['text', 'লেখা'], ['image', 'ছবি'], ['buttons', 'বাটন'], ['cards', 'কার্ড'], ['cta', 'বড় বাটনের বক্স'], ['video', 'ভিডিও'], ['html', 'নিজের HTML'], ['spacer', 'ফাঁকা জায়গা']];
  var BLOCK_DEFAULT = {
    heading: { text: 'Heading', sub: '', eyebrow: '', align: 'center' }, text: { text: 'Write your text here.', align: 'left' }, image: { src: '', alt: '', align: 'center' },
    buttons: { align: 'center', items: [{ label: 'Click me', href: '#contact', style: 'primary' }] },
    cards: { items: [{ title: 'Card one', text: 'Short description', image: '', btnLabel: '', btnHref: '' }, { title: 'Card two', text: 'Short description', image: '', btnLabel: '', btnHref: '' }] },
    cta: { title: 'Ready to start?', text: 'Tell me about your project.', btnLabel: 'Contact me', btnHref: '#contact', align: 'center' }, video: { url: '', align: 'center' }, html: { code: '<p>Custom HTML</p>' }, spacer: { height: 40 }
  };
  function blocksEditor(blocks) {
    var box = h('div');
    function redraw() { var n = blocksEditor(blocks); box.replaceWith(n); box = n; }
    box.appendChild(h('h4', { text: 'পেজের অংশগুলো' }));
    blocks.forEach(function (b, i) {
      var name = (BLOCKS.filter(function (x) { return x[0] === b.type; })[0] || [0, b.type])[1];
      var body = h('div');
      fillBlock(b, body, redraw);
      box.appendChild(h('div', { class: 'card' }, [
        h('div', { class: 'card-h' }, [h('strong', { text: name }),
          h('button', { class: 'btn sm', text: '↑', disabled: i === 0, onclick: function () { blocks.splice(i - 1, 0, blocks.splice(i, 1)[0]); changed(true); redraw(); } }),
          h('button', { class: 'btn sm', text: '↓', disabled: i === blocks.length - 1, onclick: function () { blocks.splice(i + 1, 0, blocks.splice(i, 1)[0]); changed(true); redraw(); } }),
          h('button', { class: 'btn sm danger', text: 'মুছুন', onclick: function () { blocks.splice(i, 1); changed(true); redraw(); } })]), body]));
    });
    var add = h('select', null, [h('option', { value: '', text: '+ অংশ যোগ করুন…' })].concat(BLOCKS.map(function (x) { return h('option', { value: x[0], text: x[1] }); })));
    add.addEventListener('change', function () { if (!add.value) return; blocks.push(Object.assign({ type: add.value }, clone(BLOCK_DEFAULT[add.value]))); changed(true); redraw(); });
    box.appendChild(add);
    return box;
  }
  function itemList(items, fields, label, mk) {
    var box = h('div');
    function redraw() { var n = itemList(items, fields, label, mk); box.replaceWith(n); box = n; }
    items.forEach(function (it, i) {
      var c = h('div', { class: 'card', style: 'background:#12172a' }, [h('div', { class: 'card-h' }, [h('strong', { text: label + ' ' + (i + 1) }), h('button', { class: 'btn sm danger', text: 'মুছুন', onclick: function () { items.splice(i, 1); changed(true); redraw(); } })])]);
      fields(it, c); box.appendChild(c);
    });
    box.appendChild(h('button', { class: 'btn sm', text: '+ ' + label + ' যোগ', onclick: function () { items.push(mk()); changed(true); redraw(); } }));
    return box;
  }
  var ALIGN = [['', 'আগেরটা'], ['left', 'বাঁয়ে'], ['center', 'মাঝে'], ['right', 'ডানে']];
  function fillBlock(b, body, redraw) {
    var t = b.type;
    if (t !== 'spacer' && t !== 'html') body.appendChild(F('অবস্থান', sel(b, 'align', ALIGN.slice(1))));
    if (t === 'heading') { body.appendChild(F('উপরের ছোট লেখা', txt(b, 'eyebrow'))); body.appendChild(F('শিরোনাম', txt(b, 'text'))); body.appendChild(F('নিচের লাইন', txt(b, 'sub', { area: true }))); body.appendChild(F('শিরোনামের সাইজ', sel(b, 'level', [['', 'Section (H2)'], ['h1', 'Page title (H1)']]))); body.appendChild(F('অ্যানিমেশন', sel(b, 'anim', ANIMS))); }
    if (t === 'text') body.appendChild(F('লেখা (খালি লাইন দিলে নতুন প্যারা)', txt(b, 'text', { area: true })));
    if (t === 'image') { body.appendChild(imageField(b, 'src', 'ছবি')); body.appendChild(F('ছবিতে কী আছে', txt(b, 'alt'))); body.appendChild(F('সর্বোচ্চ চওড়া (px)', txt(b, 'width', { num: true, type: 'number' }))); body.appendChild(F('লিংক (না দিলেও চলে)', txt(b, 'href'))); body.appendChild(F('অ্যানিমেশন', sel(b, 'anim', ANIMS))); }
    if (t === 'buttons') body.appendChild(itemList(b.items = b.items || [], function (it, c) {
      c.appendChild(F('লেখা', txt(it, 'label'))); c.appendChild(F('লিংক', txt(it, 'href'), '#contact, /p/page, https://…, tel:+880…'));
      c.appendChild(F('স্টাইল', sel(it, 'style', [['primary', 'Filled'], ['secondary', 'Outline']])));
      c.appendChild(F('বাটনের রং', color(it, 'bg', '#7c5cfc'))); c.appendChild(F('লেখার রং', color(it, 'color', '#ffffff')));
      c.appendChild(F('অ্যানিমেশন', sel(it, 'anim', ANIMS))); c.appendChild(chk(it, 'newTab', 'নতুন ট্যাবে খুলবে'));
    }, 'বাটন', function () { return { label: 'Button', href: '#contact', style: 'primary' }; }));
    if (t === 'cards') body.appendChild(itemList(b.items = b.items || [], function (it, c) {
      c.appendChild(F('শিরোনাম', txt(it, 'title'))); c.appendChild(F('লেখা', txt(it, 'text', { area: true }))); c.appendChild(imageField(it, 'image', 'ছবি'));
      c.appendChild(F('বাটনের লেখা (না দিলেও চলে)', txt(it, 'btnLabel'))); c.appendChild(F('বাটনের লিংক', txt(it, 'btnHref')));
    }, 'কার্ড', function () { return { title: 'New card', text: '' }; }));
    if (t === 'cta') { ['title', 'text'].forEach(function (k) { body.appendChild(F(k === 'title' ? 'শিরোনাম' : 'লেখা', txt(b, k, { area: k === 'text' }))); }); body.appendChild(F('বাটনের লেখা', txt(b, 'btnLabel'))); body.appendChild(F('বাটনের লিংক', txt(b, 'btnHref'))); body.appendChild(F('বাটনের রং', color(b, 'btnBg', '#7c5cfc'))); body.appendChild(F('বাটনের লেখার রং', color(b, 'btnColor', '#ffffff'))); }
    if (t === 'video') body.appendChild(F('YouTube বা Vimeo লিংক', txt(b, 'url')));
    if (t === 'html') body.appendChild(F('HTML', txt(b, 'code', { area: true })));
    if (t === 'spacer') body.appendChild(F('উচ্চতা (px)', txt(b, 'height', { num: true, type: 'number' })));
  }

  /* ---------- DESIGN tab ---------- */
  function tabDesign(p) {
    var t = (state.draft.theme = state.draft.theme || {});
    var FONTS = [''].concat(CMS_theme.FONTS);
    p.appendChild(h('h3', { text: 'রং' }));
    [['accent', 'প্রধান রং', '#7c5cfc'], ['accent2', 'দ্বিতীয় রং (গ্রেডিয়েন্ট)', '#4c6fff'], ['bg', 'পেজের ব্যাকগ্রাউন্ড (ডার্ক)', '#0b0f19'], ['bg2', 'দ্বিতীয় ব্যাকগ্রাউন্ড', '#111827'], ['text', 'প্রধান লেখার রং', '#ffffff'], ['muted', 'হালকা লেখার রং', '#9ca3af']].forEach(function (c) { p.appendChild(F(c[1], color(t, c[0], c[2]))); });
    p.appendChild(h('h4', { text: 'ফন্ট ও আকার' }));
    p.appendChild(F('শিরোনামের ফন্ট', sel(t, 'headingFont', FONTS))); p.appendChild(F('লেখার ফন্ট', sel(t, 'bodyFont', FONTS)));
    p.appendChild(F('কার্ডের কোনা', sel(t, 'radius', [['', 'আগেরটা'], ['sharp', 'Sharp'], ['round', 'Very round']])));
    p.appendChild(h('h4', { text: 'সাইটের সব বাটন' }));
    p.appendChild(F('আকার', sel(t, 'btnShape', [['', 'Pill (এখন যা আছে)'], ['rounded', 'Rounded'], ['square', 'Square']])));
    p.appendChild(F('প্রধান বাটনের স্টাইল', sel(t, 'btnStyle', [['', 'Gradient (এখন যা আছে)'], ['solid', 'Solid colour'], ['outline', 'Outline']])));
    p.appendChild(F('প্রধান বাটনের রং', color(t, 'btnColor', '#7c5cfc'))); p.appendChild(F('প্রধান বাটনের লেখার রং', color(t, 'btnText', '#ffffff')));
    p.appendChild(F('বাটনে মাউস নিলে', sel(t, 'btnHover', [['', 'Lift (এখন যা আছে)'], ['grow', 'Grow'], ['glow', 'Glow'], ['none', 'None']])));
    p.appendChild(h('h4', { text: 'অ্যানিমেশন' }));
    p.appendChild(F('স্ক্রল করলে যেভাবে আসে', sel(t, 'reveal', [['', 'Fade up (এখন যা আছে)'], ['fade', 'Fade'], ['zoom', 'Zoom'], ['slide-left', 'Slide from left'], ['slide-right', 'Slide from right'], ['flip', 'Flip'], ['none', 'No animation']])));
    p.appendChild(F('অ্যানিমেশনের সময় (মিলিসেকেন্ড, ২০০–২৫০০)', txt(t, 'speed', { num: true, type: 'number', ph: '700' })));
    p.appendChild(F('কার্ডে মাউস নিলে', sel(t, 'cardHover', [['', 'Lift (এখন যা আছে)'], ['zoom', 'Zoom'], ['glow', 'Glow'], ['none', 'None']])));
    var fc = h('input', { type: 'checkbox' }); fc.checked = t.floatCard !== false; fc.addEventListener('change', function () { if (fc.checked) delete t.floatCard; else t.floatCard = false; changed(true); });
    p.appendChild(h('label', { class: 'row', style: 'gap:.4rem;margin-bottom:.6rem' }, [h('span', { class: 'fixed' }, [fc]), h('span', { text: 'শুরুর ছবির পাশে ভাসার অ্যানিমেশন' })]));
    p.appendChild(h('h4', { text: 'যারা CSS জানেন' }));
    p.appendChild(F('নিজের CSS', txt(state.draft, 'customCss', { area: true, ph: '.hero h1 { letter-spacing: -1px; }' }), 'সব পেজে কাজ করবে।'));
    p.appendChild(h('button', { class: 'btn danger sm', text: '↺ সব ডিজাইন আগের মতো করুন', onclick: function () { if (confirm('রং, ফন্ট, বাটন আর অ্যানিমেশন আগের মতো করবেন?')) { delete state.draft.theme; delete state.draft.customCss; changed(true); render(); } } }));
  }

  /* ---------- PROJECTS tab ---------- */
  function slug(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x'; }
  function showOpen() { var el = $('#panel .proj.on'); if (el) el.scrollIntoView({ block: 'start' }); see(false); }
  function tabProjects(p) {
    var list = state.draft.projects || (state.shownProjects = state.shownProjects || clone(state.origProjects));
    function ensure() { if (state.draft.projects == null) state.draft.projects = list; }
    var names = []; state.cats.forEach(function (x) { if (list.some(function (q) { return slug(q.category) === x.key; })) names.push(x.name); });
    list.forEach(function (q) { if (q.category && !names.some(function (n) { return slug(n) === slug(q.category); })) names.push(q.category); });
    function count(n) { return list.filter(function (q) { return slug(q.category) === slug(n); }).length; }
    function show(pr) { state.proj = pr; render(); showOpen(); if (pr) frameMsg({ type: 'show-project', i: list.indexOf(pr), scroll: true }); }
    function blank(o) { return Object.assign({ title: 'New project', desc: '', category: state.cat || names[0] || 'Landing Pages', image: '', linkLabel: '', href: '', service: 'Project Inquiry' }, o); }
    // new projects open their category
    function add(items) { ensure(); var at = list.findIndex(function (q) { return slug(q.category) === slug(items[0].category); }); list.splice.apply(list, [at < 0 ? 0 : at, 0].concat(items)); state.find = ''; state.proj = items[0]; changed(true); render(); showOpen(); setTimeout(function () { frameMsg({ type: 'show-project', i: list.indexOf(items[0]), scroll: true }); }, 300); }
    var many = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true });
    many.addEventListener('change', function () {
      var files = Array.prototype.slice.call(many.files), out = [], chain = Promise.resolve(); many.value = '';
      files.forEach(function (f, i) { chain = chain.then(function () { toast('ছবি ' + (i + 1) + ' / ' + files.length + '…'); return projectPicture(f).then(function (x) { out.push(blank(Object.assign({ title: f.name.replace(/\.\w+$/, '').replace(/[-_]+/g, ' ').trim() }, x))); }, function () { toast(f.name + ' পড়া যায়নি', true); }); }); });
      chain.then(function () { if (out.length) { add(out); toast(out.length + 'টা প্রজেক্ট যোগ হয়েছে। নাম আর বর্ণনা দেখে নিন।'); } });
    });
    p.appendChild(h('div', { class: 'row wrap' }, [h('button', { class: 'btn primary', text: '+ নতুন প্রজেক্ট', onclick: function () { add([blank()]); } }), h('button', { class: 'btn', text: '+ একসাথে অনেক ছবি', onclick: function () { many.click(); } }), many]));
    var pick = h('select', { 'aria-label': 'ক্যাটাগরি' }, [h('option', { value: '', text: 'সব ক্যাটাগরি (' + list.length + ')' })].concat(names.map(function (n) { return h('option', { value: n, text: n + ' (' + count(n) + ')' }); })));
    pick.value = state.cat || ''; pick.addEventListener('change', function () { state.cat = pick.value; state.proj = null; render(); var f = list.filter(function (q) { return slug(q.category) === slug(state.cat); })[0]; if (state.cat && f) frameMsg({ type: 'show-project', i: list.indexOf(f), scroll: true }); });
    var find = h('input', { type: 'search', placeholder: 'নাম দিয়ে খুঁজুন', 'aria-label': 'প্রজেক্ট খুঁজুন', value: state.find || '' });
    p.appendChild(h('div', { class: 'row', style: 'margin:.7rem 0' }, [pick, find]));
    p.appendChild(catBox(list, names, count, ensure));
    var rows = [], box = h('div'); p.appendChild(box);
    find.addEventListener('input', function () { state.find = find.value; filter(); });
    function filter() { var q = (state.find || '').trim().toLowerCase(); rows.forEach(function (x) { x.el.hidden = !!(q && (x.pr.title + ' ' + x.pr.category).toLowerCase().indexOf(q) < 0); }); }
    names.forEach(function (n) {
      if (state.cat && slug(state.cat) !== slug(n)) return;
      var own = list.filter(function (q) { return slug(q.category) === slug(n); });
      if (!state.cat) box.appendChild(h('h4', { text: n + ' (' + own.length + ')' }));
      own.forEach(function (pr, i) {
        function swap(o) { ensure(); var a = list.indexOf(pr), b = list.indexOf(o); list[a] = o; list[b] = pr; changed(true); render(); }
        var on = state.proj === pr;
        var el = h('div', { class: 'proj' + (on ? ' on' : '') }, [h('div', { class: 'proj-h', onclick: function (e) { if (!e.target.closest('.btn')) show(on ? null : pr); } }, [
          pr.image || pr.full ? h('img', { class: 'thumb', alt: '', loading: 'lazy', src: viewUrl(pr.image || pr.full) }) : h('span', { class: 'thumb' }),
          h('button', { class: 'name', type: 'button', 'aria-expanded': String(on), text: pr.title || 'নাম নেই' }),
          h('button', { class: 'btn sm', title: 'আগে আনুন', 'aria-label': 'আগে আনুন', text: '↑', disabled: !i, onclick: function () { swap(own[i - 1]); } }),
          h('button', { class: 'btn sm', title: 'পরে নিন', 'aria-label': 'পরে নিন', text: '↓', disabled: i === own.length - 1, onclick: function () { swap(own[i + 1]); } }),
          h('button', { class: 'btn sm danger', title: 'মুছুন', 'aria-label': 'মুছুন', text: '✕', onclick: function () { if (!confirm('“' + pr.title + '” মুছে ফেলবেন?')) return; ensure(); list.splice(list.indexOf(pr), 1); if (on) state.proj = null; changed(true); render(); } })])]);
        if (on) el.appendChild(projForm(pr, names, ensure));
        box.appendChild(el); rows.push({ el: el, pr: pr });
      });
    });
    filter();
  }
  // the file a visitor can download from this project: uploaded here, or a link
  function fileRow(pr, ensure) {
    var pick = h('input', { type: 'file', accept: FILE_TYPES, hidden: true });
    pick.addEventListener('change', function () {
      var f = pick.files[0]; pick.value = ''; if (!f) return;
      if (FILE_TYPES.split(',').indexOf((/\.\w+$/.exec(f.name) || [''])[0].toLowerCase()) < 0) return toast('এই ধরনের ফাইল দেওয়া যাবে না', true);
      if (f.size > MAX_FILE_MB * 1048576) return toast('ফাইলটা ' + Math.ceil(f.size / 1048576) + ' MB। ' + MAX_FILE_MB + ' MB-এর বেশি হলে Google Drive-এ রেখে লিংক দিন।', true);
      toast('ফাইল পড়া হচ্ছে…');
      sendFile(f, f.name, f.type, true).then(function (u) { ensure(); pr.file = u; changed(true); render(); toast('ফাইল যোগ হয়েছে। লাইভে নিতে সেভ করুন।'); }).catch(function (e) { toast(e.message, true); });
    });
    return h('div', { class: 'img-row' }, [txt(pr, 'file', { ph: 'https://…', after: ensure }), GH ? h('button', { class: 'btn sm', type: 'button', text: 'ফাইল আপলোড', onclick: function () { pick.click(); } }) : null,
      pr.file ? h('button', { class: 'btn sm danger', type: 'button', text: 'বাদ দিন', onclick: function () { ensure(); delete pr.file; changed(true); render(); } }) : null, pick]);
  }
  function projForm(pr, names, ensure) {
    var c = h('div', { class: 'proj-b' }), film = /\.(mp4|webm)(\?|$)/i.test(pr.full || ''), file = h('input', { type: 'file', accept: 'image/*', hidden: true }), vid = h('input', { type: 'file', accept: 'video/mp4,video/webm', hidden: true });
    file.addEventListener('change', function () { var f = file.files[0]; file.value = ''; if (!f) return; toast('ছবি তৈরি হচ্ছে…'); projectPicture(f).then(function (x) { ensure(); pr.image = x.image; if (!film) pr.full = x.full; changed(true); render(); toast('ছবি যোগ হয়েছে'); }).catch(function (e) { toast(e.message, true); }); });
    vid.addEventListener('change', function () {
      var f = vid.files[0]; vid.value = ''; if (!f) return;
      if (f.size > MAX_VIDEO_MB * 1048576) return toast('ভিডিও ' + MAX_VIDEO_MB + ' MB-এর কম হতে হবে', true);
      toast('ভিডিও পড়া হচ্ছে…');
      videoFrame(f).then(function (b) { return sendFile(b, f.name, 'image/webp'); }).catch(function () { return null; }).then(function (img) { return sendFile(f, f.name, f.type).then(function (u) { ensure(); if (img) pr.image = img; pr.full = u; changed(true); render(); toast('ভিডিও যোগ হয়েছে'); }); }).catch(function (e) { toast(e.message, true); });
    });
    c.appendChild(h('div', { class: 'row wrap', style: 'margin-bottom:.7rem' }, [h('button', { class: 'btn', type: 'button', text: film ? 'কভার ছবি বদলান' : pr.image ? 'ছবি বদলান' : 'ছবি দিন', onclick: function () { file.click(); } }), GH ? h('button', { class: 'btn', type: 'button', text: film ? 'ভিডিও বদলান' : 'ভিডিও দিন', onclick: function () { vid.click(); } }) : null,
      film ? h('button', { class: 'btn danger', type: 'button', text: 'ভিডিও বাদ দিন', onclick: function () { ensure(); delete pr.full; changed(true); render(); } }) : null, file, vid]));
    c.appendChild(F('নাম', txt(pr, 'title', { after: ensure })));
    c.appendChild(F('বর্ণনা', txt(pr, 'desc', { area: true, after: ensure })));
    var s = h('select', null, names.map(function (n) { return h('option', { value: n, text: n }); }).concat(h('option', { value: '+', text: '+ নতুন ক্যাটাগরি…' })));
    s.value = names.filter(function (n) { return slug(n) === slug(pr.category); })[0] || '';
    s.addEventListener('change', function () {
      var v = s.value; if (v === '+') { v = (prompt('নতুন ক্যাটাগরির নাম (ইংরেজিতে)') || '').trim(); if (!v || !/[a-z0-9]/i.test(v)) { if (v) toast('নাম ইংরেজি অক্ষরে দিন', true); return render(); } }
      ensure(); pr.category = v; if (state.cat) state.cat = v; state.again = true; changed(true); render(); showOpen();
    });
    c.appendChild(F('ক্যাটাগরি', s));
    c.appendChild(F('লাইভ ওয়েবসাইটের লিংক (না থাকলে খালি রাখুন)', txt(pr, 'href', { ph: 'https://…', after: ensure })));
    c.appendChild(F('বাটনের লেখা', txt(pr, 'linkLabel', { ph: 'View Live', after: ensure })));
    c.appendChild(F('ডাউনলোড ফাইল: PSD, ZIP, PDF… (' + MAX_FILE_MB + ' MB পর্যন্ত, বড় হলে Google Drive লিংক)', fileRow(pr, ensure)));
    return c;
  }
  function catBox(list, names, count, ensure) {
    var d = h('details', { class: 'group cats', open: !!state.open.cats }, [h('summary', { text: 'ক্যাটাগরির ক্রম, নাম, রং ও আইকন' })]);
    d.addEventListener('toggle', function () { if (d.open) state.open.cats = true; else delete state.open.cats; });
    function cats() { // the full list, in the order of the site
      return names.map(function (n) { var x = state.cats.filter(function (q) { return q.key === slug(n); })[0] || {}, own = (state.draft.cats || []).filter(function (q) { return slug(q.name) === slug(n); })[0] || {}; return { name: n, color: own.color || x.color || '#5b3fd6', icon: own.icon || '', from: own.from || x.from || slug(n), pic: own.icon || x.icon }; });
    }
    var all = cats();
    function save(redraw) { state.draft.cats = all.map(function (x) { var o = { name: x.name, color: x.color, from: x.from }; if (x.icon) o.icon = x.icon; return o; }); state.again = !!redraw; changed(true); }
    all.forEach(function (x, i) {
      var name = h('input', { value: x.name, 'aria-label': 'ক্যাটাগরির নাম' }), hue = h('input', { type: 'color', value: x.color, 'aria-label': 'রং' });
      name.addEventListener('change', function () {
        var v = name.value.trim(); if (!v || !/[a-z0-9]/i.test(v) || names.some(function (n) { return n !== x.name && slug(n) === slug(v); })) { toast('নাম খালি, আগে থেকেই আছে, অথবা ইংরেজি নয়', true); name.value = x.name; return; }
        ensure(); list.forEach(function (q) { if (slug(q.category) === slug(x.name)) q.category = v; }); if (state.cat === x.name) state.cat = v; x.name = v; save(true);
      });
      hue.addEventListener('input', function () { x.color = hue.value; save(); });
      function shift(k) { all.splice(i + k, 0, all.splice(i, 1)[0]); save(true); }
      function use(u) { x.icon = u; save(true); }
      var up = h('input', { type: 'file', accept: 'image/*', hidden: true }); up.addEventListener('change', function () { var f = up.files[0]; up.value = ''; if (f) upload(f).then(use).catch(function (e) { toast(e.message, true); }); });
      var ic = iconPicker(use); ic[1].appendChild(h('button', { class: 'btn sm', type: 'button', text: 'আপলোড', onclick: function () { up.click(); } }));
      d.appendChild(h('div', { class: 'cat' }, [h('div', { class: 'row' }, [h('span', { class: 'fixed' }, [hue]), name, h('span', { class: 'chip fixed', text: String(count(x.name)) }),
        h('button', { class: 'btn sm fixed', type: 'button', 'aria-label': 'উপরে', text: '↑', disabled: !i, onclick: function () { shift(-1); } }), h('button', { class: 'btn sm fixed', type: 'button', 'aria-label': 'নিচে', text: '↓', disabled: i === all.length - 1, onclick: function () { shift(1); } })]), h('div', { class: 'row' }, [x.pic ? h('img', { class: 'mini fixed', alt: '', src: viewUrl(/\//.test(x.pic) ? x.pic : 'assets/icons/' + x.pic) }) : null, h('span', { class: 'fixed' }, [ic[0]]), up]), ic[1]]));
    });
    d.appendChild(h('p', { class: 'muted', text: 'সবার উপরের ক্যাটাগরি দিয়ে বইটা খোলে। নতুন ক্যাটাগরি যোগ করতে কোনো প্রজেক্টের “ক্যাটাগরি” ঘরে “নতুন ক্যাটাগরি” বাছুন।' }));
    return d;
  }

  /* ---------- PAGES tab ---------- */
  function tabPages(p) {
    var pages = (state.draft.pages = state.draft.pages || []);
    p.appendChild(h('div', { class: 'hint', text: 'নতুন পেজ বানান, যেমন Pricing বা একটা সার্ভিসের পেজ। চাইলে মেনুতেও দেখাবে।' }));
    if (state.openPage == null) {
      pages.forEach(function (pg) {
        p.appendChild(h('div', { class: 'card' }, [h('div', { class: 'card-h' }, [h('strong', { text: pg.title || pg.slug }), h('span', { class: 'chip', text: '/p/' + pg.slug }),
          h('button', { class: 'btn sm', text: 'এডিট', onclick: function () { state.openPage = pg.slug; setFrame(pagePath(pg.slug)); render(); } }),
          h('button', { class: 'btn sm danger', text: 'মুছুন', onclick: function () { if (!confirm('Delete page “' + (pg.title || pg.slug) + '”?')) return; state.draft.pages = pages.filter(function (x) { return x !== pg; }); changed(true); render(); } })])]));
      });
      p.appendChild(h('button', { class: 'btn primary', text: '+ নতুন পেজ', onclick: function () {
        var n = 1, slug; do { slug = 'new-page' + (n > 1 ? '-' + n : ''); n++; } while (pages.some(function (x) { return x.slug === slug; }));
        pages.push({ slug: slug, title: 'New page', description: '', nav: true, blocks: [{ type: 'heading', level: 'h1', text: 'New page', sub: 'Write something here.', align: 'center' }, { type: 'text', text: 'Your content goes here.', align: 'center' }, { type: 'buttons', align: 'center', items: [{ label: 'Contact me', href: '/#contact', style: 'primary' }] }] });
        state.openPage = slug; setFrame(pagePath(slug)); changed(true); render();
      } }));
      return;
    }
    var pg = pages.filter(function (x) { return x.slug === state.openPage; })[0];
    if (!pg) { state.openPage = null; return render(); }
    p.appendChild(h('button', { class: 'btn sm', text: '← সব পেজ', onclick: function () { state.openPage = null; setFrame(HOME); render(); } }));
    p.appendChild(h('h3', { style: 'margin-top:.8rem', text: 'পেজের তথ্য' }));
    p.appendChild(F('শিরোনাম', txt(pg, 'title')));
    var slugIn = h('input', { value: pg.slug }); slugIn.addEventListener('change', function () {
      var v = slugIn.value.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '');
      if (!v || pages.some(function (x) { return x !== pg && x.slug === v; })) { toast('এই ঠিকানা খালি বা আগে থেকেই আছে', true); slugIn.value = pg.slug; return; }
      pg.slug = v; state.openPage = v; setFrame(pagePath(v)); changed(true); render();
    });
    p.appendChild(F('ঠিকানা (/p/…)', slugIn)); p.appendChild(F('Google-এর জন্য বর্ণনা', txt(pg, 'description', { area: true }))); p.appendChild(chk(pg, 'nav', 'মেনুতে দেখান'));
    p.appendChild(F('Background', sel(pg, 'bg', [['', 'Normal'], ['alt', 'Slightly different'], ['accent', 'Accent colour']])));
    p.appendChild(a4(pg));
    function a4(pg) { return blocksEditor(pg.blocks = pg.blocks || []); }
    p.appendChild(h('p', { class: 'muted', style: 'margin-top:.8rem', text: 'যেকোনো বাটন বা মেনু থেকে এই পেজে আনতে লিংক দিন: /p/' + pg.slug }));
  }

  /* ---------- SETTINGS tab ---------- */
  function tabSettings(p) {
    var nav = (state.draft.nav = state.draft.nav || {}); var links = (nav.links = nav.links || []);
    p.appendChild(h('h3', { text: 'মেনুতে বাড়তি লিংক' }));
    p.appendChild(h('p', { class: 'muted', text: 'মেনুর আসল লিংকগুলো “লেখা ও ছবি → মেনু” থেকে বদলান। নতুন পেজ নিজে থেকেই মেনুতে আসে।' }));
    p.appendChild(itemList(links, function (it, c) { c.appendChild(F('লেখা', txt(it, 'label'))); c.appendChild(F('লিংক', txt(it, 'href'), '/p/pricing, https://…, #contact')); c.appendChild(chk(it, 'newTab', 'নতুন ট্যাবে খুলবে')); }, 'লিংক', function () { return { label: 'New link', href: '/' }; }));
    p.appendChild(h('h3', { style: 'margin-top:1.4rem', text: 'Google ও শেয়ার' }));
    var site = (state.draft.site = state.draft.site || {});
    p.appendChild(F('সাইটের শিরোনাম (ব্রাউজার ও Google-এ)', txt(site, 'title'))); p.appendChild(F('Google-এ যে বর্ণনা দেখাবে', txt(site, 'description', { area: true }))); p.appendChild(F('সাইটের নাম (নতুন পেজের শিরোনামে)', txt(site, 'name'))); p.appendChild(imageField(site, 'image', 'Facebook বা WhatsApp-এ শেয়ার করলে যে ছবি দেখাবে'));
    p.appendChild(h('h3', { style: 'margin-top:1.4rem', text: 'আপলোড করা ফাইল' }));
    var media = h('div', { class: 'media' }); p.appendChild(media);
    api('/media').then(function (j) {
      if (!j.items.length) media.replaceWith(h('p', { class: 'muted', text: 'এখনো কিছু আপলোড হয়নি।' }));
      j.items.forEach(function (m) { media.appendChild(h('figure', null, [/\.(mp4|webm)$/.test(m.url) ? h('video', { src: viewUrl(m.url), muted: true, preload: 'metadata' }) : /\.(psd|ai|eps|zip|rar|7z|pdf|docx|pptx|xlsx)$/.test(m.url) ? h('p', { class: 'muted', text: m.url.split('.').pop().toUpperCase() }) : h('img', { src: viewUrl(m.url), alt: '', loading: 'lazy' }), h('figcaption', null, [h('button', { class: 'btn sm', text: 'লিংক কপি', onclick: function () { navigator.clipboard && navigator.clipboard.writeText(GH ? m.url : location.origin + m.url); toast('লিংক কপি হয়েছে'); } }), h('button', { class: 'btn sm danger', text: '✕', title: 'Delete', onclick: function () { if (confirm('এই ফাইল মুছবেন? সাইটে ব্যবহার হলে সেখানে আর দেখা যাবে না।')) api('/media/' + m.id, { method: 'DELETE' }).then(render); } })])])); });
    });
    p.appendChild(h('h3', { style: 'margin-top:1.4rem', text: 'আগের সেভগুলো' }));
    var hist = h('div'); p.appendChild(hist);
    api('/history').then(function (j) {
      if (!j.items.length) hist.appendChild(h('p', { class: 'muted', text: 'প্রতিবার সেভ করলে আগেরটা এখানে থাকবে।' }));
      j.items.slice(0, 10).forEach(function (it) { hist.appendChild(h('div', { class: 'sec-row' }, [h('span', { class: 'name', text: new Date(it.at).toLocaleString() }), h('button', { class: 'btn sm', text: 'ফিরিয়ে আনুন', onclick: function () { if (!confirm('এই পুরনো ভার্সন ফিরিয়ে আনবেন? সাইটে দিতে পরে “সেভ করুন” চাপতে হবে।')) return; api('/history/' + it.id).then(function (c) { state.draft = c; changed(true); render(); toast('এসেছে। সাইটে দিতে “সেভ করুন” চাপুন।'); }); } })])); });
    });
    p.appendChild(h('h3', { style: 'margin-top:1.4rem', text: 'পাসওয়ার্ড' }));
    if (GH) p.appendChild(h('p', { class: 'muted', text: 'পাসওয়ার্ড আর GitHub key শুধু এই ব্রাউজারে থাকে। বদলাতে লগ আউট করে লগইন ঘরের নিচের বাটন চাপুন।' }));
    else p.appendChild(h('p', { class: 'muted', text: 'The password is the ADMIN_PASSWORD value in Netlify (Site configuration → Environment variables). To change it, edit that value and redeploy.' }));
  }

  /* ---------- top bar ---------- */
  $('#save').addEventListener('click', function () {
    var b = $('#save'); b.disabled = true; b.textContent = 'সেভ হচ্ছে…';
    var E = state.draft.edits || {}; Object.keys(E).forEach(function (k) { if (!Object.keys(E[k]).length) delete E[k]; });
    api('/content', { method: 'PUT', body: state.draft }).then(function () { state.saved = JSON.stringify(state.draft); toast(GH ? 'সেভ হয়েছে। ১-২ মিনিটে সাইটে দেখা যাবে।' : 'Saved. Live in about 30 seconds.'); }).catch(function (e) { toast(e.message || 'Save failed', true); }).then(function () { b.textContent = 'সেভ করুন'; updateStatus(); });
  });
  $('#discard').addEventListener('click', function () { if (!confirm('সেভ না করা সব বদল বাদ দেবেন?')) return; state.draft = JSON.parse(state.saved); state.proj = null; state.again = true; changed(true); render(); });
  $('#device').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; [].forEach.call(this.children, function (x) { x.classList.toggle('on', x === b); }); $('#frame').style.width = b.dataset.w; });
  $('#undo').addEventListener('click', undo);
  $('#see').addEventListener('click', function () { see(!document.body.classList.contains('see')); });
  function see(on) { document.body.classList.toggle('see', on); $('#see').textContent = on ? 'এডিটে ফিরুন' : 'প্রিভিউ দেখুন'; } // phones show the form or the preview
  window.addEventListener('beforeunload', function (e) { if (dirty()) { e.preventDefault(); e.returnValue = ''; } });
  boot();
})();
