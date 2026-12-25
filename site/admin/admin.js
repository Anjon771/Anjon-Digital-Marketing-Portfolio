(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var state = { draft: {}, saved: '{}', tab: 'edit', sel: null, secSel: null, sections: [], origProjects: [], frameReady: false, framePath: '', openSec: null, openPage: null };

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
  function changed(immediate) { clearTimeout(timer); timer = setTimeout(sendDraft, immediate ? 0 : 120); updateStatus(); }
  // Opening a tab can add empty {} or [] to the draft; those are not changes.
  function bare(o) {
    if (!o || typeof o !== 'object') return o;
    if (Array.isArray(o)) return o.map(bare);
    var out = {};
    Object.keys(o).forEach(function (k) { var v = bare(o[k]); if (v && typeof v === 'object' && !Object.keys(v).length) return; out[k] = v; });
    return out;
  }
  function dirty() { return JSON.stringify(bare(state.draft)) !== JSON.stringify(bare(JSON.parse(state.saved))); }
  function updateStatus() { $('#status').textContent = dirty() ? 'Unsaved changes' : 'All changes saved'; $('#save').disabled = !dirty(); $('#discard').disabled = !dirty(); }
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
    $('#pw').placeholder = first ? 'নতুন পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)' : 'পাসওয়ার্ড';
    $('#pw').minLength = first ? 8 : 0; $('#pw').autocomplete = first ? 'new-password' : 'current-password';
    if (!first) $('#pw').focus();
  }
  function githubLogin() {
    var b = $('#login-form .primary'); b.disabled = true;
    (GH.hasKey() ? api('/login', { method: 'POST', body: { password: $('#pw').value } }) : GH.connect($('#gh-key').value.trim(), $('#pw').value)).then(function () {
      $('#pw').value = ''; $('#gh-key').value = ''; return start();
    }).catch(function (e) { showLogin(); $('#login-err').textContent = e.message; }).then(function () { b.disabled = false; });
  }
  $('#gh-reset').addEventListener('click', function () {
    if (!confirm('এই ব্রাউজারে রাখা পুরনো key মুছে নতুন করে সেটআপ করবেন?')) return;
    GH.forget(); $('#login-err').textContent = ''; githubForm();
  });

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
      state.draft = c; state.saved = JSON.stringify(c); renderTabs(); render(); setFrame(HOME); updateStatus();
    });
    $('#login').hidden = true; $('#app').hidden = false;
    api('/content').catch(function () { return {}; }).then(function (c) {
      c = c && typeof c === 'object' ? c : {};
      var seed = Object.keys(c).length ? Promise.resolve(c) : fetch('/content.default.json').then(function (r) { return r.ok ? r.json() : c; }).catch(function () { return c; });
      return seed.then(function (cc) { state.draft = cc; state.saved = Object.keys(c).length ? JSON.stringify(cc) : '{}'; renderTabs(); render(); setFrame(HOME); updateStatus(); });
    }).then(function () {
      if (weak) toast('Tip: use a longer password (10+ characters).', true);
    });
  }

  /* ---------- preview bridge ---------- */
  window.addEventListener('message', function (ev) {
    if (ev.origin !== location.origin || !ev.data || !ev.data.cms) return;
    var m = ev.data;
    if (m.type === 'ready') { state.frameReady = true; if (m.projects && m.projects.length) state.origProjects = m.projects; state.sections = m.sections || []; sendDraft(); }
    if (m.type === 'state') { state.sections = m.sections || []; if (m.info) state.sel = m.info; if (state.tab === 'edit' && !document.activeElement.closest('#panel')) render(); }
    if (m.type === 'select') { state.sel = m.info; state.secSel = null; state.tab = 'edit'; renderTabs(); render(); }
    if (m.type === 'select-section') { state.sel = null; state.secSel = m.id; state.tab = 'edit'; renderTabs(); render(); }
  });
  function frameMsg(m) { m.cms = true; $('#frame').contentWindow.postMessage(m, location.origin); }

  /* ---------- tabs ---------- */
  var TABS = [['edit', 'Edit'], ['design', 'Design'], ['projects', 'Projects'], ['pages', 'Pages'], ['settings', 'Menu & more']];
  function renderTabs() {
    var t = $('#tabs'); t.innerHTML = '';
    TABS.forEach(function (x) { t.appendChild(h('button', { class: state.tab === x[0] ? 'on' : '', text: x[1], onclick: function () { state.tab = x[0]; if (x[0] !== 'pages') setFrame(HOME); renderTabs(); render(); } })); });
  }
  function render() {
    var p = $('#panel'); var top = p.scrollTop; p.innerHTML = '';
    ({ edit: tabEdit, design: tabDesign, projects: tabProjects, pages: tabPages, settings: tabSettings })[state.tab](p);
    p.scrollTop = top; updateStatus();
  }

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
    var s = h('select', null, opts.map(function (x) { var v = Array.isArray(x) ? x[0] : x, l = Array.isArray(x) ? x[1] : x; return h('option', { value: v, text: l || '(default)' }); }));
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
    var clear = h('button', { class: 'btn sm fixed', text: on ? 'Reset' : 'Default', onclick: function () { delete obj[key]; changed(true); render(); } });
    c.addEventListener('input', function () { obj[key] = c.value; clear.textContent = 'Reset'; changed(); });
    return h('div', { class: 'row' }, [h('span', { class: 'fixed' }, [c]), h('span', { class: 'muted', text: obj[key] || 'default' }), clear]);
  }
  function imageField(obj, key, label, after) {
    var inp = txt(obj, key, { ph: 'https://… or upload', after: function () { th.src = viewUrl(obj[key] || ''); th.hidden = !obj[key]; if (after) after(); } });
    var th = h('img', { class: 'thumb', loading: 'lazy', src: viewUrl(obj[key] || ''), hidden: !obj[key], alt: '' });
    var file = h('input', { type: 'file', accept: 'image/*', hidden: true });
    file.addEventListener('change', function () {
      if (!file.files[0]) return;
      upload(file.files[0]).then(function (url) { obj[key] = url; inp.value = url; th.src = viewUrl(url); th.hidden = false; if (after) after(); changed(true); toast('Image uploaded'); }).catch(function (e) { toast(e.message, true); });
      file.value = '';
    });
    return F(label, h('div', { class: 'img-row' }, [th, inp, h('button', { class: 'btn sm', type: 'button', text: 'Upload', onclick: function () { file.click(); } }), file]));
  }
  /* A video, or a full-size image, that opens when the project is clicked. Videos can be uploaded on GitHub Pages only. */
  var MAX_VIDEO_MB = 20;
  function videoField(pr, after) {
    var inp = txt(pr, 'full', { ph: 'assets/… or https://…', after: after });
    var file = h('input', { type: 'file', accept: 'video/mp4,video/webm', hidden: true });
    file.addEventListener('change', function () {
      var f = file.files[0]; file.value = '';
      if (!f) return;
      if (f.size > MAX_VIDEO_MB * 1048576) return toast('Video too big (max ' + MAX_VIDEO_MB + ' MB)', true);
      toast('Reading video…');
      var poster = pr.image ? Promise.resolve(null) : videoFrame(f).then(function (b) { return sendFile(b, f.name, 'image/webp'); }).catch(function () { return null; });
      poster.then(function (img) { return sendFile(f, f.name, f.type).then(function (url) { if (img) pr.image = img; pr.full = url; after(); changed(true); render(); toast('Video added'); }); })
        .catch(function (e) { toast(e.message, true); });
    });
    return F('Video or full-size image (opens on click)', h('div', { class: 'img-row' }, [inp, GH ? h('button', { class: 'btn sm', type: 'button', text: 'Upload video', onclick: function () { file.click(); } }) : null, file]));
  }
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
  function sendFile(blob, name, type) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onerror = function () { reject(new Error('Could not read file')); };
      r.onload = function () { api('/upload', { method: 'POST', body: { name: name, type: type, data: String(r.result).split(',')[1] } }).then(function (j) { resolve(j.url); }, reject); };
      r.readAsDataURL(blob);
    });
  }
  function upload(f) {
    return new Promise(function (resolve, reject) {
      var type = f.type;
      function send(blob, name, t) { sendFile(blob, name, t).then(resolve, reject); }
      if (type === 'image/svg+xml' || type === 'image/gif') { if (f.size > 3.5e6) return reject(new Error('Image too big (max ~3.5 MB)')); return send(f, f.name, type); }
      var img = new Image(), u = URL.createObjectURL(f);
      img.onload = function () {
        var max = 1800, s = Math.min(1, max / Math.max(img.width, img.height));
        var c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        c.toBlob(function (b) { URL.revokeObjectURL(u); if (!b) return reject(new Error('Could not read image')); send(b, f.name, 'image/webp'); }, 'image/webp', 0.86);
      };
      img.onerror = function () { reject(new Error('Not a valid image')); };
      img.src = u;
    });
  }
  var ANIMS = [['', 'None'], ['float', 'Float'], ['pulse', 'Pulse'], ['bounce', 'Bounce'], ['shake', 'Shake'], ['glow', 'Glow'], ['spin', 'Spin slowly'], ['shimmer', 'Shimmer (text)']];

  /* ---------- EDIT tab ---------- */
  function ed() { state.draft.edits = state.draft.edits || {}; return state.draft.edits; }
  function tabEdit(p) {
    p.appendChild(h('div', { class: 'hint', text: 'Click any text, button, link or image in the preview on the right to edit it. Use the list below to show, hide, move or add whole sections.' }));
    var s = state.sel;
    if (s) {
      var e = (ed()[s.key] = ed()[s.key] || {});
      var card = h('div', { class: 'card' });
      card.appendChild(h('div', { class: 'card-h' }, [h('strong', { text: 'Selected: ' + (s.isBtn ? 'button' : s.isImg ? 'image' : s.tag) }), h('span', { class: 'chip', text: s.region || '' }),
        h('button', { class: 'btn sm', text: 'Close', onclick: function () { cleanEdit(s.key); state.sel = null; render(); } })]));
      if (!s.isImg) card.appendChild(F('Text', (function () { var t = txt(e, 't', { area: true, ph: s.text }); return t; })(), 'Leave empty to keep the original text.'));
      if (s.isLink) { card.appendChild(F('Link', txt(e, 'href', { ph: s.href }), 'e.g. #contact, /p/about, https://…, mailto:you@mail.com')); card.appendChild(chk(e, 'newTab', 'Open in a new tab')); }
      if (s.isImg) { card.appendChild(imageField(e, 'src', 'Image')); card.appendChild(F('Alt text', txt(e, 'alt', { ph: s.alt }))); }
      if (!s.isImg) {
        card.appendChild(F('Text colour', color(e, 'color', s.colorNow)));
        if (s.isBtn || s.isLink) card.appendChild(F('Background colour (buttons)', color(e, 'bg', s.bgNow)));
        card.appendChild(F('Font size (rem, 1 = normal)', txt(e, 'size', { num: true, type: 'number', ph: String(s.sizeNow) })));
      }
      card.appendChild(F('Animation', sel(e, 'anim', ANIMS)));
      card.appendChild(chk(e, 'hide', 'Hide / delete this element'));
      card.appendChild(h('button', { class: 'btn sm', text: 'Reset this element', onclick: function () { delete ed()[s.key]; changed(true); render(); } }));
      p.appendChild(card);
    } else if (state.secSel && state.secSel !== 'header' && state.secSel !== 'footer') {
      p.appendChild(h('div', { class: 'hint', text: 'Section selected: ' + state.secSel }));
    }

    // sections
    p.appendChild(h('h4', { text: 'Sections of the home page' }));
    var order = state.sections.map(function (x) { return x.id; });
    state.sections.forEach(function (sc, i) {
      var hidden = !!(state.draft.hide || {})[sc.id];
      p.appendChild(h('div', { class: 'sec-row' + (hidden ? ' off' : '') + (state.secSel === sc.id ? ' on' : '') }, [
        h('span', { class: 'name', text: sc.label, title: 'Scroll to it', onclick: function () { state.secSel = sc.id; frameMsg({ type: 'scroll', id: sc.id }); render(); } }),
        sc.gen ? h('span', { class: 'chip', text: 'custom' }) : null,
        h('button', { class: 'btn sm', title: 'Move up', text: '↑', disabled: i === 0, onclick: function () { move(order, i, -1); } }),
        h('button', { class: 'btn sm', title: 'Move down', text: '↓', disabled: i === order.length - 1, onclick: function () { move(order, i, 1); } }),
        h('button', { class: 'btn sm', title: hidden ? 'Show' : 'Hide', text: hidden ? 'Show' : 'Hide', onclick: function () { state.draft.hide = state.draft.hide || {}; if (hidden) delete state.draft.hide[sc.id]; else state.draft.hide[sc.id] = true; changed(true); render(); } }),
        sc.gen ? h('button', { class: 'btn sm', text: 'Edit', onclick: function () { state.openSec = state.openSec === sc.id ? null : sc.id; render(); } }) : null,
        sc.gen ? h('button', { class: 'btn sm danger', text: 'Delete', onclick: function () { if (!confirm('Delete this section?')) return; state.draft.extra = (state.draft.extra || []).filter(function (x) { return x.id !== sc.id; }); state.draft.order = (state.draft.order || []).filter(function (x) { return x !== sc.id; }); changed(true); refreshSections(); } }) : null
      ]));
      if (sc.gen && state.openSec === sc.id) {
        var ex = (state.draft.extra || []).filter(function (x) { return x.id === sc.id; })[0];
        if (ex) p.appendChild(h('div', { class: 'card' }, [F('Name (only for you)', txt(ex, 'title', { after: function () { } })), F('Background', sel(ex, 'bg', [['', 'Normal'], ['alt', 'Slightly different'], ['accent', 'Accent colour']])), blocksEditor(ex.blocks = ex.blocks || [])]));
      }
    });
    p.appendChild(h('button', { class: 'btn primary', style: 'margin-top:.6rem', text: '+ Add new section', onclick: function () {
      var id = uid('sec-'); state.draft.extra = state.draft.extra || [];
      var after = state.secSel && state.sections.some(function (x) { return x.id === state.secSel; }) ? state.secSel : 'portfolio';
      state.draft.extra.push({ id: id, title: 'New section', after: after, blocks: [{ type: 'heading', eyebrow: 'New', text: 'Your heading', sub: 'A short line under the heading.', align: 'center' }, { type: 'buttons', align: 'center', items: [{ label: 'Click me', href: '#contact', style: 'primary' }] }] });
      state.openSec = id; changed(true); refreshSections(id);
    } }));
    p.appendChild(h('p', { class: 'muted', text: '“Hide” removes a built-in section from the site (you can bring it back with “Show”).' }));
  }
  function cleanEdit(k) { var e = ed()[k]; if (e && !Object.keys(e).length) delete ed()[k]; }
  function move(order, i, d) { var j = i + d; var t = order[i]; order[i] = order[j]; order[j] = t; state.draft.order = order.slice(); changed(true); refreshSections(); }
  function refreshSections(scrollTo) {
    sendDraft();
    setTimeout(function () { if (scrollTo) frameMsg({ type: 'scroll', id: scrollTo }); }, 350);
    // sections list updates when the preview answers with 'state'
  }

  /* ---------- BLOCK editor (used by pages and custom sections) ---------- */
  var BLOCKS = [['heading', 'Heading'], ['text', 'Text'], ['image', 'Image'], ['buttons', 'Buttons'], ['cards', 'Cards'], ['cta', 'Call-to-action box'], ['video', 'Video'], ['html', 'Custom HTML'], ['spacer', 'Space']];
  var BLOCK_DEFAULT = {
    heading: { text: 'Heading', sub: '', eyebrow: '', align: 'center' }, text: { text: 'Write your text here.', align: 'left' }, image: { src: '', alt: '', align: 'center' },
    buttons: { align: 'center', items: [{ label: 'Click me', href: '#contact', style: 'primary' }] },
    cards: { items: [{ title: 'Card one', text: 'Short description', image: '', btnLabel: '', btnHref: '' }, { title: 'Card two', text: 'Short description', image: '', btnLabel: '', btnHref: '' }] },
    cta: { title: 'Ready to start?', text: 'Tell me about your project.', btnLabel: 'Contact me', btnHref: '#contact', align: 'center' }, video: { url: '', align: 'center' }, html: { code: '<p>Custom HTML</p>' }, spacer: { height: 40 }
  };
  function blocksEditor(blocks) {
    var box = h('div');
    function redraw() { var n = blocksEditor(blocks); box.replaceWith(n); box = n; }
    box.appendChild(h('h4', { text: 'Content blocks' }));
    blocks.forEach(function (b, i) {
      var name = (BLOCKS.filter(function (x) { return x[0] === b.type; })[0] || [0, b.type])[1];
      var body = h('div');
      fillBlock(b, body, redraw);
      box.appendChild(h('div', { class: 'card' }, [
        h('div', { class: 'card-h' }, [h('strong', { text: name }),
          h('button', { class: 'btn sm', text: '↑', disabled: i === 0, onclick: function () { blocks.splice(i - 1, 0, blocks.splice(i, 1)[0]); changed(true); redraw(); } }),
          h('button', { class: 'btn sm', text: '↓', disabled: i === blocks.length - 1, onclick: function () { blocks.splice(i + 1, 0, blocks.splice(i, 1)[0]); changed(true); redraw(); } }),
          h('button', { class: 'btn sm danger', text: 'Delete', onclick: function () { blocks.splice(i, 1); changed(true); redraw(); } })]), body]));
    });
    var add = h('select', null, [h('option', { value: '', text: '+ Add a block…' })].concat(BLOCKS.map(function (x) { return h('option', { value: x[0], text: x[1] }); })));
    add.addEventListener('change', function () { if (!add.value) return; blocks.push(Object.assign({ type: add.value }, clone(BLOCK_DEFAULT[add.value]))); changed(true); redraw(); });
    box.appendChild(add);
    return box;
  }
  function itemList(items, fields, label, mk) {
    var box = h('div');
    function redraw() { var n = itemList(items, fields, label, mk); box.replaceWith(n); box = n; }
    items.forEach(function (it, i) {
      var c = h('div', { class: 'card', style: 'background:#12172a' }, [h('div', { class: 'card-h' }, [h('strong', { text: label + ' ' + (i + 1) }), h('button', { class: 'btn sm danger', text: 'Delete', onclick: function () { items.splice(i, 1); changed(true); redraw(); } })])]);
      fields(it, c); box.appendChild(c);
    });
    box.appendChild(h('button', { class: 'btn sm', text: '+ Add ' + label.toLowerCase(), onclick: function () { items.push(mk()); changed(true); redraw(); } }));
    return box;
  }
  var ALIGN = [['', 'Default'], ['left', 'Left'], ['center', 'Centre'], ['right', 'Right']];
  function fillBlock(b, body, redraw) {
    var t = b.type;
    if (t !== 'spacer' && t !== 'html') body.appendChild(F('Alignment', sel(b, 'align', ALIGN.slice(1))));
    if (t === 'heading') { body.appendChild(F('Small label above', txt(b, 'eyebrow'))); body.appendChild(F('Heading', txt(b, 'text'))); body.appendChild(F('Line under heading', txt(b, 'sub', { area: true }))); body.appendChild(F('Heading size', sel(b, 'level', [['', 'Section (H2)'], ['h1', 'Page title (H1)']]))); body.appendChild(F('Animation', sel(b, 'anim', ANIMS))); }
    if (t === 'text') body.appendChild(F('Text (blank line = new paragraph)', txt(b, 'text', { area: true })));
    if (t === 'image') { body.appendChild(imageField(b, 'src', 'Image')); body.appendChild(F('Alt text', txt(b, 'alt'))); body.appendChild(F('Max width (px)', txt(b, 'width', { num: true, type: 'number' }))); body.appendChild(F('Link (optional)', txt(b, 'href'))); body.appendChild(F('Animation', sel(b, 'anim', ANIMS))); }
    if (t === 'buttons') body.appendChild(itemList(b.items = b.items || [], function (it, c) {
      c.appendChild(F('Label', txt(it, 'label'))); c.appendChild(F('Link', txt(it, 'href'), '#contact, /p/page, https://…, tel:+880…'));
      c.appendChild(F('Style', sel(it, 'style', [['primary', 'Filled'], ['secondary', 'Outline']])));
      c.appendChild(F('Button colour', color(it, 'bg', '#7c5cfc'))); c.appendChild(F('Text colour', color(it, 'color', '#ffffff')));
      c.appendChild(F('Animation', sel(it, 'anim', ANIMS))); c.appendChild(chk(it, 'newTab', 'Open in new tab'));
    }, 'Button', function () { return { label: 'Button', href: '#contact', style: 'primary' }; }));
    if (t === 'cards') body.appendChild(itemList(b.items = b.items || [], function (it, c) {
      c.appendChild(F('Title', txt(it, 'title'))); c.appendChild(F('Text', txt(it, 'text', { area: true }))); c.appendChild(imageField(it, 'image', 'Image'));
      c.appendChild(F('Button label (optional)', txt(it, 'btnLabel'))); c.appendChild(F('Button link', txt(it, 'btnHref')));
    }, 'Card', function () { return { title: 'New card', text: '' }; }));
    if (t === 'cta') { ['title', 'text'].forEach(function (k) { body.appendChild(F(k === 'title' ? 'Title' : 'Text', txt(b, k, { area: k === 'text' }))); }); body.appendChild(F('Button label', txt(b, 'btnLabel'))); body.appendChild(F('Button link', txt(b, 'btnHref'))); body.appendChild(F('Button colour', color(b, 'btnBg', '#7c5cfc'))); body.appendChild(F('Button text colour', color(b, 'btnColor', '#ffffff'))); }
    if (t === 'video') body.appendChild(F('YouTube / Vimeo link or video file URL', txt(b, 'url')));
    if (t === 'html') body.appendChild(F('HTML (only you can add this)', txt(b, 'code', { area: true })));
    if (t === 'spacer') body.appendChild(F('Height (px)', txt(b, 'height', { num: true, type: 'number' })));
  }

  /* ---------- DESIGN tab ---------- */
  function tabDesign(p) {
    var t = (state.draft.theme = state.draft.theme || {});
    var FONTS = [''].concat(CMS_theme.FONTS);
    p.appendChild(h('h3', { text: 'Colours' }));
    [['accent', 'Main accent colour', '#7c5cfc'], ['accent2', 'Second accent (gradient end)', '#4c6fff'], ['bg', 'Page background (dark mode)', '#0b0f19'], ['bg2', 'Alternate background', '#111827'], ['text', 'Main text colour', '#ffffff'], ['muted', 'Secondary text colour', '#9ca3af']].forEach(function (c) { p.appendChild(F(c[1], color(t, c[0], c[2]))); });
    p.appendChild(h('h4', { text: 'Fonts & shape' }));
    p.appendChild(F('Heading font', sel(t, 'headingFont', FONTS))); p.appendChild(F('Body font', sel(t, 'bodyFont', FONTS)));
    p.appendChild(F('Corner style of cards', sel(t, 'radius', [['', 'Default'], ['sharp', 'Sharp'], ['round', 'Very round']])));
    p.appendChild(h('h4', { text: 'Buttons (all buttons on the site)' }));
    p.appendChild(F('Shape', sel(t, 'btnShape', [['', 'Pill (default)'], ['rounded', 'Rounded'], ['square', 'Square']])));
    p.appendChild(F('Style of main buttons', sel(t, 'btnStyle', [['', 'Gradient (default)'], ['solid', 'Solid colour'], ['outline', 'Outline']])));
    p.appendChild(F('Main button colour (solid / outline)', color(t, 'btnColor', '#7c5cfc'))); p.appendChild(F('Main button text colour', color(t, 'btnText', '#ffffff')));
    p.appendChild(F('Button hover effect', sel(t, 'btnHover', [['', 'Lift (default)'], ['grow', 'Grow'], ['glow', 'Glow'], ['none', 'None']])));
    p.appendChild(h('h4', { text: 'Animations' }));
    p.appendChild(F('Scroll-in animation', sel(t, 'reveal', [['', 'Fade up (default)'], ['fade', 'Fade'], ['zoom', 'Zoom'], ['slide-left', 'Slide from left'], ['slide-right', 'Slide from right'], ['flip', 'Flip'], ['none', 'No animation']])));
    p.appendChild(F('Animation speed (ms, 200–2500)', txt(t, 'speed', { num: true, type: 'number', ph: '700' })));
    p.appendChild(F('Card hover effect', sel(t, 'cardHover', [['', 'Lift (default)'], ['zoom', 'Zoom'], ['glow', 'Glow'], ['none', 'None']])));
    var fc = h('input', { type: 'checkbox' }); fc.checked = t.floatCard !== false; fc.addEventListener('change', function () { if (fc.checked) delete t.floatCard; else t.floatCard = false; changed(true); });
    p.appendChild(h('label', { class: 'row', style: 'gap:.4rem;margin-bottom:.6rem' }, [h('span', { class: 'fixed' }, [fc]), h('span', { text: 'Floating hero card & photo blob animation' })]));
    p.appendChild(h('h4', { text: 'Advanced' }));
    p.appendChild(F('Custom CSS', txt(state.draft, 'customCss', { area: true, ph: '.hero h1 { letter-spacing: -1px; }' }), 'For people who know CSS. Applied on every page.'));
    p.appendChild(h('button', { class: 'btn danger sm', text: 'Reset all design settings', onclick: function () { if (confirm('Reset colours, fonts, buttons and animations to the original?')) { delete state.draft.theme; delete state.draft.customCss; changed(true); render(); } } }));
  }

  /* ---------- PROJECTS tab ---------- */
  function tabProjects(p) {
    var fromSite = state.draft.projects == null;
    var list = state.draft.projects || clone(state.origProjects);
    p.appendChild(h('div', { class: 'hint', text: 'Add, edit, delete and re-order your portfolio projects. Projects with the same category get a filter tab automatically.' }));
    if (fromSite && list.length) p.appendChild(h('div', { class: 'warn', text: 'These are your current projects. Make any change below and they become editable and saved.' }));
    function ensure() { if (state.draft.projects == null) state.draft.projects = list; }
    function add() {
      ensure(); state.find = '';
      list.unshift({ title: 'New project', desc: 'Describe the project.', category: (list[0] && list[0].category) || 'Web Dev', image: '', linkLabel: '', href: '#contact', service: 'Project Inquiry' });
      changed(true); render(); $('#panel').scrollTop = 0;
    }
    p.appendChild(h('button', { class: 'btn primary', text: '+ Add project', onclick: add }));
    var find = h('input', { type: 'search', placeholder: 'Search ' + list.length + ' projects by title or category', 'aria-label': 'Search projects', value: state.find || '', style: 'margin:.7rem 0' });
    find.addEventListener('input', function () { state.find = find.value; filter(); });
    p.appendChild(find);
    var cards = [];
    function filter() { var q = (state.find || '').trim().toLowerCase(); cards.forEach(function (x) { x.el.hidden = q && (x.pr.title + ' ' + x.pr.category).toLowerCase().indexOf(q) < 0; }); }
    list.forEach(function (pr, i) {
      var c = h('div', { class: 'card' }, [h('div', { class: 'card-h' }, [h('strong', { text: (i + 1) + '. ' + (pr.title || 'Untitled') }),
        h('button', { class: 'btn sm', text: '↑', disabled: i === 0, onclick: function () { ensure(); list.splice(i - 1, 0, list.splice(i, 1)[0]); changed(true); render(); } }),
        h('button', { class: 'btn sm', text: '↓', disabled: i === list.length - 1, onclick: function () { ensure(); list.splice(i + 1, 0, list.splice(i, 1)[0]); changed(true); render(); } }),
        h('button', { class: 'btn sm danger', text: 'Delete', onclick: function () { if (!confirm('Delete this project?')) return; ensure(); list.splice(i, 1); changed(true); render(); } })])]);
      function bind(k, o) { var el = txt(pr, k, Object.assign({}, o, { after: ensure })); return el; }
      c.appendChild(F('Title', bind('title'))); c.appendChild(F('Description', bind('desc', { area: true }))); c.appendChild(F('Category (e.g. Web Dev, Marketing)', bind('category')));
      c.appendChild(imageField(pr, 'image', 'Screenshot / image', function () { ensure(); if (!/\.(mp4|webm)$/i.test(pr.full || '')) delete pr.full; }));
      c.appendChild(videoField(pr, ensure));
      c.appendChild(F('Link button text (empty = no button)', bind('linkLabel'))); c.appendChild(F('Link (#contact, https://…)', bind('href')));
      p.appendChild(c); cards.push({ el: c, pr: pr });
    });
    filter();
    var all = h('div', { style: 'margin-top:1rem' }); all.appendChild(chk(state.draft, 'projectsFilterOff', 'Hide the category filter tabs', { after: function () { if (state.draft.projectsFilterOff) state.draft.projectsFilter = false; else delete state.draft.projectsFilter; } })); p.appendChild(all);
    if (!fromSite && !GH) p.appendChild(h('button', { class: 'btn sm', text: 'Back to the original projects', onclick: function () { if (confirm('Remove your project changes and go back to the original list?')) { delete state.draft.projects; changed(true); render(); } } }));
  }

  /* ---------- PAGES tab ---------- */
  function tabPages(p) {
    var pages = (state.draft.pages = state.draft.pages || []);
    p.appendChild(h('div', { class: 'hint', text: 'Create extra pages (like About, Pricing, a service page). They appear at /p/your-page and can be added to the menu.' }));
    if (state.openPage == null) {
      pages.forEach(function (pg) {
        p.appendChild(h('div', { class: 'card' }, [h('div', { class: 'card-h' }, [h('strong', { text: pg.title || pg.slug }), h('span', { class: 'chip', text: '/p/' + pg.slug }),
          h('button', { class: 'btn sm', text: 'Edit', onclick: function () { state.openPage = pg.slug; setFrame(pagePath(pg.slug)); render(); } }),
          h('button', { class: 'btn sm danger', text: 'Delete', onclick: function () { if (!confirm('Delete page “' + (pg.title || pg.slug) + '”?')) return; state.draft.pages = pages.filter(function (x) { return x !== pg; }); changed(true); render(); } })])]));
      });
      p.appendChild(h('button', { class: 'btn primary', text: '+ New page', onclick: function () {
        var n = 1, slug; do { slug = 'new-page' + (n > 1 ? '-' + n : ''); n++; } while (pages.some(function (x) { return x.slug === slug; }));
        pages.push({ slug: slug, title: 'New page', description: '', nav: true, blocks: [{ type: 'heading', level: 'h1', text: 'New page', sub: 'Write something here.', align: 'center' }, { type: 'text', text: 'Your content goes here.', align: 'center' }, { type: 'buttons', align: 'center', items: [{ label: 'Contact me', href: '/#contact', style: 'primary' }] }] });
        state.openPage = slug; setFrame(pagePath(slug)); changed(true); render();
      } }));
      return;
    }
    var pg = pages.filter(function (x) { return x.slug === state.openPage; })[0];
    if (!pg) { state.openPage = null; return render(); }
    p.appendChild(h('button', { class: 'btn sm', text: '← All pages', onclick: function () { state.openPage = null; setFrame(HOME); render(); } }));
    p.appendChild(h('h3', { style: 'margin-top:.8rem', text: 'Page settings' }));
    p.appendChild(F('Title', txt(pg, 'title')));
    var slugIn = h('input', { value: pg.slug }); slugIn.addEventListener('change', function () {
      var v = slugIn.value.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '');
      if (!v || pages.some(function (x) { return x !== pg && x.slug === v; })) { toast('Address already used or empty', true); slugIn.value = pg.slug; return; }
      pg.slug = v; state.openPage = v; setFrame(pagePath(v)); changed(true); render();
    });
    p.appendChild(F('Address (/p/…)', slugIn)); p.appendChild(F('Description for Google', txt(pg, 'description', { area: true }))); p.appendChild(chk(pg, 'nav', 'Show in the top menu'));
    p.appendChild(F('Background', sel(pg, 'bg', [['', 'Normal'], ['alt', 'Slightly different'], ['accent', 'Accent colour']])));
    p.appendChild(a4(pg));
    function a4(pg) { return blocksEditor(pg.blocks = pg.blocks || []); }
    p.appendChild(h('p', { class: 'muted', style: 'margin-top:.8rem', text: 'Link to this page with /p/' + pg.slug + ' from any button or menu.' }));
  }

  /* ---------- SETTINGS tab ---------- */
  function tabSettings(p) {
    var nav = (state.draft.nav = state.draft.nav || {}); var links = (nav.links = nav.links || []);
    p.appendChild(h('h3', { text: 'Extra menu links' }));
    p.appendChild(h('p', { class: 'muted', text: 'Pages marked “Show in the top menu” are added automatically. To remove a built-in menu item, click it in the preview (Edit tab) and tick “Hide”.' }));
    p.appendChild(itemList(links, function (it, c) { c.appendChild(F('Label', txt(it, 'label'))); c.appendChild(F('Link', txt(it, 'href'), '/p/pricing, https://…, #contact')); c.appendChild(chk(it, 'newTab', 'Open in new tab')); }, 'Link', function () { return { label: 'New link', href: '/' }; }));
    p.appendChild(h('h3', { style: 'margin-top:1.4rem', text: 'Site info' }));
    var site = (state.draft.site = state.draft.site || {});
    p.appendChild(F('Browser title (home page)', txt(site, 'title'))); p.appendChild(F('Description for Google (home page)', txt(site, 'description', { area: true }))); p.appendChild(F('Site name (added to page titles)', txt(site, 'name')));
    p.appendChild(h('h3', { style: 'margin-top:1.4rem', text: 'Images you uploaded' }));
    var media = h('div', { class: 'media' }); p.appendChild(media);
    api('/media').then(function (j) {
      if (!j.items.length) media.replaceWith(h('p', { class: 'muted', text: 'No uploads yet.' }));
      j.items.forEach(function (m) { media.appendChild(h('figure', null, [/\.(mp4|webm)$/.test(m.url) ? h('video', { src: viewUrl(m.url), muted: true, preload: 'metadata' }) : h('img', { src: viewUrl(m.url), alt: '', loading: 'lazy' }), h('figcaption', null, [h('button', { class: 'btn sm', text: 'Copy link', onclick: function () { navigator.clipboard && navigator.clipboard.writeText(GH ? m.url : location.origin + m.url); toast('Link copied'); } }), h('button', { class: 'btn sm danger', text: '✕', title: 'Delete', onclick: function () { if (confirm('Delete this image? Pages using it will break.')) api('/media/' + m.id, { method: 'DELETE' }).then(render); } })])])); });
    });
    p.appendChild(h('h3', { style: 'margin-top:1.4rem', text: 'Earlier versions' }));
    var hist = h('div'); p.appendChild(hist);
    api('/history').then(function (j) {
      if (!j.items.length) hist.appendChild(h('p', { class: 'muted', text: 'Every time you save, the previous version is kept (last 20).' }));
      j.items.slice(0, 10).forEach(function (it) { hist.appendChild(h('div', { class: 'sec-row' }, [h('span', { class: 'name', text: new Date(it.at).toLocaleString() }), h('button', { class: 'btn sm', text: 'Load', onclick: function () { if (!confirm('Load this older version into the editor? You still need to press Save to publish it.')) return; api('/history/' + it.id).then(function (c) { state.draft = c; changed(true); render(); toast('Loaded. Press Save to publish.'); }); } })])); });
    });
    p.appendChild(h('h3', { style: 'margin-top:1.4rem', text: 'Password' }));
    if (GH) p.appendChild(h('p', { class: 'muted', text: 'Your password and GitHub key are kept only in this browser. To change them, log out and use the button under the login form.' }));
    else p.appendChild(h('p', { class: 'muted', text: 'The password is the ADMIN_PASSWORD value in Netlify (Site configuration → Environment variables). To change it, edit that value and redeploy.' }));
  }

  /* ---------- top bar ---------- */
  $('#save').addEventListener('click', function () {
    var b = $('#save'); b.disabled = true; b.textContent = 'Saving…';
    api('/content', { method: 'PUT', body: state.draft }).then(function () { state.saved = JSON.stringify(state.draft); toast(GH ? 'সেভ হয়েছে। ১-২ মিনিটে সাইটে দেখা যাবে।' : 'Saved. Live in about 30 seconds.'); }).catch(function (e) { toast(e.message || 'Save failed', true); }).then(function () { b.textContent = 'Save & publish'; updateStatus(); });
  });
  $('#discard').addEventListener('click', function () { if (!confirm('Throw away all unsaved changes?')) return; state.draft = JSON.parse(state.saved); state.sel = null; changed(true); render(); });
  $('#device').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; [].forEach.call(this.children, function (x) { x.classList.toggle('on', x === b); }); $('#frame').style.width = b.dataset.w; });
  window.addEventListener('beforeunload', function (e) { if (dirty()) { e.preventDefault(); e.returnValue = ''; } });
  boot();
})();
