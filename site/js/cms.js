/* cms.js — applies the content saved from /admin on top of the static page.
   If /api/content is unreachable (plain static hosting) the site simply stays as authored. */
(function () {
  'use strict';
  var EDIT = window.parent !== window && /[?&]cmsedit=1/.test(location.search);
  // Folder the site lives in: "/" on its own domain, "/repo-name/" on GitHub Pages.
  var BASE = new URL('../', document.currentScript.src).pathname;
  var STATIC_HOST = /\.github\.io$/.test(location.hostname);
  var PAGE_SLUG = (location.pathname.match(/\/p\/([^/]+)/) || location.search.match(/[?&]p=([\w-]+)/) || [])[1] || '';
  var IS_PAGE = !!document.getElementById('cms-page'), IS_CV = !!document.getElementById('cv');
  var SECTION_IDS = ['home', 'about', 'services', 'skills', 'resume', 'portfolio', 'testimonials', 'contact'];
  var REGIONS = IS_CV ? ['cv'] : ['header', 'mobile-menu'].concat(SECTION_IDS, ['footer']);
  var LABELS = { home: 'Hero', about: 'About', services: 'Services', skills: 'Skills', resume: 'Resume', portfolio: 'Portfolio', testimonials: 'Testimonials', contact: 'Contact' };
  var CAND = 'h1,h2,h3,h4,p,a,button,li,span,label,img,strong' + (IS_CV ? ',b' : '');
  var content = {}, snaps = new Map(), touched = new Set(), keyed = [], origProjects = null, origGrid = '', origTabs = '';
  var projKey = '', listKey = '', orderNow = '', selected = null, reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Copies and lists kept outside the page live in a document of their own, where pictures do not load.
  var INERT = document.implementation.createHTMLDocument(''), DOC = document;
  function h(tag, attrs, kids) {
    var e = DOC.createElement(tag);
    for (var k in (attrs || {})) {
      if (attrs[k] == null || attrs[k] === false) continue;
      if (k === 'class') e.className = attrs[k]; else if (k === 'text') e.textContent = attrs[k]; else e.setAttribute(k, attrs[k]);
    }
    (kids || []).forEach(function (c) { if (c) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  var HEX = /^#[0-9a-fA-F]{6}$/;
  function inBase(u) {
    if (u.charAt(0) === '/' && u.charAt(1) !== '/') return u.indexOf(BASE) === 0 ? u : BASE + u.slice(1);
    return IS_PAGE && /^assets\//.test(u) ? BASE + u : u;
  }
  function safeUrl(u) {
    u = String(u || '').trim().replace(/["\\\n<>]/g, encodeURIComponent);
    if (EDIT && /^blob:/.test(u)) return u; // image picked in the admin, not saved yet
    return /^(https?:|mailto:|tel:|\/|#|\.\/|assets\/|\?)/i.test(u) || /^[\w-]+(\/|$)/.test(u) ? inBase(u) : '';
  }
  function slug(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x'; }
  var io = ('IntersectionObserver' in window) ? new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in-view'); io.unobserve(e.target); } });
  }, { threshold: 0.1, rootMargin: '0px 0px -50px 0px' }) : null;
  function reveal(el) { if (EDIT || reduce || !io) el.classList.add('in-view'); else io.observe(el); }

  /* ---------- keys + snapshots (before anything is changed) ---------- */
  function ownText(el) {
    for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && n.nodeValue.trim()) return true;
    return false;
  }
  function regionOf(el) {
    var r = el.closest('#header,#mobile-menu,#footer,#cv,section[id]');
    return r ? r.id : null;
  }
  function assignKeys() {
    var counters = {};
    var regs = REGIONS;
    regs.forEach(function (rid) {
      var root = document.getElementById(rid);
      if (!root) return;
      root.querySelectorAll(CAND).forEach(function (el) {
        if (el.closest('[data-cms-gen],.projects-grid,.filter-tabs,svg')) return;
        var t = el.tagName.toLowerCase();
        var ok = t === 'img' || ((t === 'a' || t === 'button') && (ownText(el) || el.querySelector('img,svg'))) || ownText(el);
        if (!ok) return;
        var ck = rid + '/' + t;
        counters[ck] = (counters[ck] || 0) + 1;
        var key = ck + ':' + counters[ck];
        el.setAttribute('data-cms-key', key);
        snap(key, el);
      });
      // Parts the first round skips. They get names of their own, so the names above (used by saved edits) never move.
      Object.keys(MORE).forEach(function (kind) {
        root.querySelectorAll(MORE[kind]).forEach(function (el, i) {
          if (el.closest('[data-cms-gen]') || el.hasAttribute('data-cms-key') || (kind === 'part' && !ownText(el))) return;
          var key = rid + '/' + kind + ':' + (i + 1);
          el.setAttribute('data-cms-key', key); el.setAttribute('data-cms-kind', kind);
          snap(key, el);
        });
      });
    });
    tagNets();
    setupLists();
  }
  var MORE = { num: '.stat-number', label: '.stat-label,.card-label,.form-error,legend', tech: '.tech-set:first-child > .tech-icon', part: '.sv-scene small,.sv-scene b,.sv-scene span,.sv-scene i,.code-line', field: 'form input[placeholder],form textarea[placeholder]' };
  var ATTRS = ['href', 'style', 'src', 'srcset', 'alt', 'target', 'title', 'aria-label', 'placeholder', 'data-target', 'data-suffix'];
  function kindOf(el) {
    var k = el.getAttribute('data-cms-kind');
    if (k) return /label|part/.test(k) ? 'text' : k;
    if (el.tagName === 'IMG') return 'img';
    if (el.classList.contains('tm-av')) return 'avatar';
    return !ownText(el) && el.querySelector('svg') && !el.querySelector('img,span') ? 'icon' : 'text';
  }
  // The element's own pieces of text (not those of the elements inside it): each one can be edited, the rest stays as it is.
  function snap(key, el) {
    var s = { el: el, cls: el.className, kind: kindOf(el), nodes: [] };
    ATTRS.forEach(function (a) { s[a] = el.getAttribute(a); });
    if (s.kind === 'num') s.first = numText(el);
    else if (s.kind === 'tech') { s.first = el.title; s.logo = [el.firstElementChild.className, el.firstElementChild.getAttribute('style')]; }
    else if (s.kind === 'field') s.first = el.placeholder;
    else Array.prototype.forEach.call(el.childNodes, function (n) {
      if (n.nodeType === 3 && n.nodeValue.trim()) { var m = n.nodeValue.match(/^(\s*)([\s\S]*?)(\s*)$/); s.nodes.push({ n: n, v: n.nodeValue, a: m[1], t: m[2].replace(/\s+/g, ' '), z: m[3] }); }
    });
    snaps.set(key, s);
  }
  function numText(el) { var x = el.getAttribute('data-suffix'); return (el.getAttribute('data-target') || '') + (x == null ? '+' : x); }
  function textsOf(s) { return s.first != null ? [s.first] : s.nodes.map(function (x) { return x.t; }); }

  /* ---------- contact links: one address, used in every place it appears ---------- */
  var NETS = { email: 'a[href^="mailto:"]', whatsapp: 'a[href*="wa.link/"],a[href*="wa.me/"]', telegram: 'a[href*="//t.me/"]', facebook: 'a[href*="facebook.com/"]', instagram: 'a[href*="instagram.com/"]', linkedin: 'a[href*="linkedin.com/"]', x: 'a[href*="//x.com/"]', github: 'a[href*="//github.com/"]' };
  function handle(u) { return '@' + String(u).replace(/[?#].*$/, '').replace(/\/+$/, '').split('/').pop(); }
  function bareUrl(u) { return String(u).replace(/^(mailto:|https?:\/\/)/, '').replace(/\/+$/, ''); }
  function tagNets() {
    ['contact', 'footer', 'cv'].forEach(function (rid) {
      var root = document.getElementById(rid); if (!root) return;
      Object.keys(NETS).forEach(function (net) {
        root.querySelectorAll(NETS[net]).forEach(function (a) {
          if (!a.hasAttribute('data-cms-key')) return;
          a.setAttribute('data-cms-net', net);
          var href = a.getAttribute('href');
          [a].concat(Array.prototype.slice.call(a.querySelectorAll('[data-cms-key]'))).forEach(function (e) {
            var s = snaps.get(e.getAttribute('data-cms-key')), t = s && s.nodes.length === 1 && s.nodes[0].t;
            if (t && t === bareUrl(href)) e.setAttribute('data-cms-says', 'url'); else if (t && t === handle(href)) e.setAttribute('data-cms-says', 'handle');
          });
        });
      });
    });
  }
  function netHref(net, v) {
    v = String(v || '').trim(); if (!v) return '';
    if (net === 'email') return 'mailto:' + v.replace(/^mailto:/, '');
    if (net === 'whatsapp' && /^[+\d\s()-]+$/.test(v)) return 'https://wa.me/' + v.replace(/\D/g, '');
    if (net === 'telegram' && /^@?\w+$/.test(v)) return 'https://t.me/' + v.replace('@', '');
    return /^https?:/.test(v) ? v : 'https://' + v;
  }
  function profileEdits() {
    var out = {}, pr = content.profile || {};
    document.querySelectorAll('[data-cms-net]').forEach(function (a) {
      var net = a.getAttribute('data-cms-net'), u = pr[net] && netHref(net, pr[net]);
      if (!u) return;
      out[a.getAttribute('data-cms-key')] = { href: u };
      (a.hasAttribute('data-cms-says') ? [a] : Array.prototype.slice.call(a.querySelectorAll('[data-cms-says]'))).forEach(function (e) {
        var k = e.getAttribute('data-cms-key'); (out[k] = out[k] || {}).t = e.getAttribute('data-cms-says') === 'handle' ? handle(u) : bareUrl(u);
      });
    });
    return out;
  }
  function profileNow() { // what the site shows, for the admin form
    var out = {};
    document.querySelectorAll('[data-cms-net]').forEach(function (a) {
      var net = a.getAttribute('data-cms-net'), key = a.getAttribute('data-cms-key'), s = snaps.get(key);
      if (key.indexOf('|') > -1 || !s) return;
      var o = out[net] = out[net] || { value: net === 'email' ? bareUrl(s.href) : s.href, keys: [] };
      o.keys.push(key); a.querySelectorAll('[data-cms-says]').forEach(function (e) { o.keys.push(e.getAttribute('data-cms-key')); });
    });
    return out;
  }

  /* ---------- lists: items can be added (as a copy of another one), removed and moved ----------
     content.lists[id] = { o: ['o1', 'o0', { id: 'cabc', of: 'o0' }], d: ['o2'] }  (order, deleted) */
  var LISTS = [['menu', '#header .nav-list', 'li'], ['tools', '#home .tech-set:first-child', '.tech-icon'], ['stats', '#about .stats-grid', '.stat-card'],
    ['services', '#services .sv', '.sv-panel'], ['points', '#services .sv-list', 'li'], ['skills', '#skills .stack-list', 'li'],
    ['facts', '#resume .rn-facts', 'li'], ['work', '#resume .rn-work', 'li'], ['logos', '#resume .rn-logos', 'img'], ['reviews', '#testimonials .tm-list', 'li'],
    ['ways', '#contact .ct-ways', 'a'], ['socials', '#contact .ct-socials', 'a'], ['topics', '#contact .tag-container', 'button'], ['budgets', '#contact .ct-budgets', 'label'],
    ['footmenu', '#footer .ft-nav', 'a'], ['footsocials', '#footer .social-icons', 'a'],
    ['cvcontact', '#cv aside ul', 'li'], ['cvtags', '#cv .tags', 'span'], ['cvpoints', '#cv .job ul', 'li'], ['cvservices', '#cv .svc', 'div']];
  var lists = {};
  function addList(id, box, items) {
    var L = lists[id] = { box: box, items: {}, all: [], clones: [], sub: [], end: items.length ? items[items.length - 1].nextSibling : null };
    items.forEach(function (el) { var i = el.getAttribute('data-cms-item'); L.all.push(i); L.items[i] = { el: el, copy: INERT.importNode(el, true) }; });
  }
  function itemsOf(box) { return Array.prototype.filter.call(box.children, function (c) { return c.hasAttribute('data-cms-item'); }); }
  function setupLists() {
    var found = [];
    LISTS.forEach(function (d) {
      document.querySelectorAll(d[1]).forEach(function (box, n) {
        var id = d[0] + (n ? '-' + (n + 1) : ''), i = 0;
        box.setAttribute('data-cms-list', id);
        Array.prototype.forEach.call(box.children, function (c) { if (c.matches(d[2])) c.setAttribute('data-cms-item', 'o' + i++); });
        found.push([id, box]);
      });
    });
    found.forEach(function (f) { addList(f[0], f[1], itemsOf(f[1])); });
  }
  function copyItem(L, of, id) {
    var el = document.importNode(L.items[of].copy, true);
    el.setAttribute('data-cms-item', id); el.setAttribute('data-cms-of', of);
    var inside = [el].concat(Array.prototype.slice.call(el.querySelectorAll('*')));
    inside.forEach(function (e) {
      if (e.id) { var now = e.id + '-' + id; el.querySelectorAll('[aria-controls="' + e.id + '"]').forEach(function (b) { b.setAttribute('aria-controls', now); }); e.id = now; }
      var k = e.getAttribute('data-cms-key'); if (k) { e.setAttribute('data-cms-key', id + '|' + k); snap(id + '|' + k, e); L.sub.push(['key', id + '|' + k]); }
      e.classList.remove('is-open', 'selected');
    });
    inside.forEach(function (e) {
      var l = e !== el && e.getAttribute('data-cms-list'); if (!l) return;
      e.setAttribute('data-cms-list', id + '|' + l); addList(id + '|' + l, e, itemsOf(e)); L.sub.push(['list', id + '|' + l]);
    });
    return el;
  }
  function applyLists() {
    var cfg = content.lists || {}, now = JSON.stringify(cfg);
    if (now === listKey || (!listKey && now === '{}')) return;
    listKey = now;
    Object.keys(lists).forEach(function (id) { // back to the original items
      var L = lists[id]; if (!L || !L.moved) return;
      L.clones.forEach(function (c) { c.remove(); }); L.clones = []; L.moved = false;
      L.sub.forEach(function (x) { if (x[0] === 'key') snaps.delete(x[1]); else delete lists[x[1]]; }); L.sub = [];
      L.all.forEach(function (i) { L.box.insertBefore(L.items[i].el, L.end); });
    });
    var todo = Object.keys(lists);
    for (var n = 0; n < todo.length; n++) {
      var L = lists[todo[n]], c = cfg[todo[n]]; if (!c) continue;
      var gone = c.d || [], put = (c.o || []).filter(function (e) { return typeof e === 'string' ? L.items[e] && gone.indexOf(e) < 0 : e && L.items[e.of] && /^c\w+$/.test(e.id); });
      L.all.forEach(function (i) { if (gone.indexOf(i) < 0 && put.indexOf(i) < 0) put.push(i); });
      L.moved = true;
      L.all.forEach(function (i) { L.items[i].el.remove(); });
      put.forEach(function (e) {
        var el = typeof e === 'string' ? L.items[e].el : copyItem(L, e.of, e.id);
        if (typeof e !== 'string') L.clones.push(el);
        L.box.insertBefore(el, L.end);
      });
      L.sub.forEach(function (x) { if (x[0] === 'list' && todo.indexOf(x[1]) < 0) todo.push(x[1]); });
    }
    document.dispatchEvent(new CustomEvent('cms:lists')); // main.js counts the services, reviews and so on again
  }

  /* ---------- the contact form's own boxes ---------- */
  var boxesFirst = null, boxesNow = ''; // the boxes written in the page, used until the admin saves a list
  function readBoxes() {
    return Array.prototype.map.call(document.querySelectorAll('#contact-boxes [data-label]'), function (e) { return { id: e.id.replace('contact-', ''), label: e.getAttribute('data-label'), ph: e.placeholder }; });
  }
  function placeBoxes() {
    var row = document.getElementById('contact-boxes'); if (!row) return;
    if (!boxesFirst) { boxesFirst = readBoxes(); boxesNow = JSON.stringify(boxesFirst); }
    var list = Array.isArray(content.formBoxes) ? content.formBoxes : boxesFirst, key = JSON.stringify(list);
    if (key === boxesNow) return;
    boxesNow = key;
    var typed = {}, half = null;
    row.querySelectorAll('[data-label]').forEach(function (e) { typed[e.id] = e.value; });
    row.innerHTML = '';
    list.slice(0, 12).forEach(function (b, i) {
      var label = String((b && b.label) || '').trim().slice(0, 80); if (!label) return;
      var id = 'contact-' + (/^[\w-]+$/.test(b.id || '') ? b.id : 'box' + i);
      if (document.getElementById(id)) id += '-' + i;
      var box = h(b.big ? 'textarea' : 'input', { id: id, type: b.big ? null : 'text', rows: b.big ? '3' : null, maxlength: b.big ? '600' : '200', 'data-label': label, class: b.big ? 'form-textarea' : 'form-input', placeholder: b.ph || null, required: b.req ? '' : null, 'aria-describedby': b.req ? id + '-error' : null });
      box.value = typed[id] || '';
      var f = h('div', { class: 'ct-field' }, [h('label', { for: id, class: 'form-label' }, [label, b.req ? null : ' ', b.req ? null : h('span', { class: 'ct-opt', text: '(optional)' })]), box, b.req ? h('div', { class: 'form-error', id: id + '-error', text: 'Please fill in this box' }) : null]);
      // two in a row; one without a neighbour takes the whole row
      if (b.big) { f.classList.add('ct-wide'); if (half) half.classList.add('ct-wide'); half = null; } else half = half ? null : f;
      row.appendChild(f);
    });
    if (half) half.classList.add('ct-wide');
  }

  /* ---------- parts that must say the same thing ---------- */
  function followEdits(ed) { // the service's name on the dial is its title
    var out = {};
    document.querySelectorAll('.sv-panel').forEach(function (p) {
      function keys(sel) { var e = p.querySelector(sel); return e ? [e].concat(Array.prototype.slice.call(e.querySelectorAll('[data-cms-key]'))).map(function (x) { return x.getAttribute('data-cms-key'); }) : []; }
      var a = keys('.sv-title'), b = keys('.sv-name');
      a.forEach(function (k, i) { if (ed[k] && ed[k].t != null && b[i]) out[b[i]] = { t: ed[k].t }; });
    });
    return out;
  }
  function said(e) { return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; }
  var mobile = null, techHtml = '';
  function sync() {
    // answers of the contact form
    var names = {};
    document.querySelectorAll('.project-tag').forEach(function (b) {
      var first = b.getAttribute('data-tag-0') || b.getAttribute('data-tag'); b.setAttribute('data-tag-0', first);
      b.setAttribute('data-tag', said(b)); if (!b.hasAttribute('data-cms-of')) names[first] = said(b);
    });
    document.querySelectorAll('[data-service-tag]').forEach(function (b) {
      var first = b.getAttribute('data-tag-0') || b.getAttribute('data-service-tag'); b.setAttribute('data-tag-0', first);
      b.setAttribute('data-service-tag', names[first] || first);
      var t = said((b.closest('.sv-panel') || b).querySelector('.sv-title')); if (t) b.setAttribute('data-service', t + ' Inquiry');
    });
    document.querySelectorAll('.ct-budget').forEach(function (l) { l.querySelector('input').value = said(l); });
    document.querySelectorAll('.tm-pick').forEach(function (b) { b.setAttribute('aria-label', 'Show the review by ' + said(b.parentNode.querySelector('h3'))); });
    // the strip of tools repeats itself to run in a loop
    var sets = document.querySelectorAll('.tech-set');
    if (sets.length > 1) {
      var one = sets[0].cloneNode(true);
      one.querySelectorAll('.tech-icon').forEach(function (t) { if (t.style.display === 'none') t.remove(); ['data-cms-key', 'data-cms-kind', 'data-cms-item', 'data-cms-of', 'role', 'aria-label'].forEach(function (a) { t.removeAttribute(a); }); });
      if (!techHtml) techHtml = one.innerHTML;
      if (one.innerHTML !== techHtml) { techHtml = one.innerHTML; for (var i = 1; i < sets.length; i++) sets[i].innerHTML = techHtml; }
    }
    // the phone menu shows the same links as the menu on top
    var menu = document.getElementById('mobile-menu'), top = document.querySelectorAll('.nav-list > li:not(.cms-nav-gen) > a');
    if (menu && top.length) {
      var want = Array.prototype.filter.call(top, function (a) { return EDIT || (a.style.display !== 'none' && a.parentNode.style.display !== 'none'); }).map(function (a) { return [said(a), a.getAttribute('href'), a.target]; });
      var links = Array.prototype.slice.call(menu.querySelectorAll('a.nav-link:not(.cms-nav-gen)'));
      if (!mobile) { mobile = links; }
      var was = JSON.stringify(links.map(function (a) { return [said(a), a.getAttribute('href'), a.target]; }));
      if (JSON.stringify(want) !== was && (content.edits || content.lists)) {
        links.forEach(function (a) { a.remove(); });
        want.forEach(function (w, i) { var a = mobile[i] || mobile[0].cloneNode(true); a.textContent = w[0]; a.setAttribute('href', w[1]); if (w[2]) a.target = w[2]; menu.insertBefore(a, menu.querySelector('.cms-nav-gen,.btn')); });
      }
    }
  }
  function restore(key) {
    var s = snaps.get(key); if (!s) return;
    var el = s.el;
    s.nodes.forEach(function (x) { if (x.n.nodeValue !== x.v) x.n.nodeValue = x.v; });
    ATTRS.forEach(function (a) { if (s[a] == null) el.removeAttribute(a); else if (el.getAttribute(a) !== s[a]) el.setAttribute(a, s[a]); });
    el.className = s.cls;
    if (s.kind === 'num') el.textContent = s.first;
    if (s.logo) { el.firstElementChild.className = s.logo[0]; el.firstElementChild.setAttribute('style', s.logo[1]); }
    var ic = el.querySelector(':scope > .cms-ico'); if (ic) ic.remove();
  }
  function applyEdit(key, e) {
    var s = snaps.get(key); if (!s) return;
    var el = s.el, pic = e.src ? safeUrl(e.src) : '';
    if (s.first != null) {
      if (e.t != null) {
        var v = String(e.t).trim();
        if (s.kind === 'field') el.placeholder = v;
        if (s.kind === 'tech') { el.title = v; el.setAttribute('aria-label', v); }
        if (s.kind === 'num') { // main.js counts up to data-target
          var m = v.match(/^(\d[\d,]*(?:\.\d+)?)(.*)$/);
          if (m) { el.setAttribute('data-target', m[1].replace(/,/g, '')); el.setAttribute('data-suffix', m[2]); } else el.removeAttribute('data-target');
          el.textContent = v;
        }
      }
      if (s.kind === 'tech' && pic) { el.firstElementChild.className = 'tech-logo'; el.firstElementChild.style.backgroundImage = 'url("' + pic + '")'; }
    } else {
      s.nodes.forEach(function (x, i) { var t = e[i ? 't' + (i + 1) : 't']; if (t != null) x.n.nodeValue = t === '' ? '' : x.a + t + x.z; });
      if (s.nodes.length && !EDIT && !el.textContent.trim() && !el.querySelector('img,svg')) el.style.display = 'none'; // text removed
    }
    if (e.href != null && e.href !== '' && el.hasAttribute('href')) { var u = safeUrl(e.href); if (u) el.setAttribute('href', IS_PAGE && u.charAt(0) === '#' ? BASE + u : u); }
    if (e.newTab && el.hasAttribute('href')) { el.setAttribute('target', '_blank'); el.setAttribute('rel', 'noopener'); }
    if (pic && s.kind === 'img') { el.setAttribute('src', pic); el.removeAttribute('srcset'); }
    if (pic && s.kind === 'avatar') { el.style.setProperty('background', 'center/cover no-repeat url("' + pic + '")', 'important'); el.style.color = 'transparent'; }
    if (pic && s.kind === 'icon') { var svg = el.querySelector('svg'); el.appendChild(h('img', { class: 'cms-ico', src: pic, alt: '' })); if (svg) el.classList.add('cms-swap'); }
    if (e.alt != null) el.setAttribute(s.kind === 'img' ? 'alt' : 'aria-label', e.alt);
    if (HEX.test(e.color || '')) el.style.setProperty('color', e.color, 'important');
    if (HEX.test(e.bg || '')) { el.style.setProperty('background', e.bg, 'important'); el.style.setProperty('box-shadow', 'none', 'important'); }
    if (e.size > 0 && e.size <= 8) el.style.setProperty('font-size', e.size + 'rem', 'important');
    if (e.anim && /^[a-z]+$/.test(e.anim)) el.classList.add('cms-a-' + e.anim);
    if (e.hide) { el.classList.add('cms-hidden'); if (!EDIT) el.style.display = 'none'; }
  }

  /* ---------- generated blocks ---------- */
  function btnEl(b) {
    var a = h('a', { class: 'btn ' + (b.style === 'secondary' ? 'btn-secondary' : 'btn-primary'), href: safeUrl(b.href) || '#', text: b.label || 'Button' });
    if (b.newTab) { a.target = '_blank'; a.rel = 'noopener'; }
    if (HEX.test(b.bg || '')) { a.style.setProperty('background', b.bg, 'important'); a.style.setProperty('box-shadow', 'none', 'important'); }
    if (HEX.test(b.color || '')) a.style.setProperty('color', b.color, 'important');
    if (b.anim) a.classList.add('cms-a-' + String(b.anim).replace(/[^a-z]/g, ''));
    return a;
  }
  function fixHref(a) { var v = a.getAttribute('href'); if (IS_PAGE && v && v.charAt(0) === '#' && v.length > 1) a.setAttribute('href', BASE + v); return a; }
  function embed(url) {
    url = String(url || '');
    var m = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([\w-]{6,})/);
    if (m) return h('iframe', { src: 'https://www.youtube.com/embed/' + m[1], allowfullscreen: '', loading: 'lazy', title: 'Video' });
    m = url.match(/vimeo\.com\/(\d+)/);
    if (m) return h('iframe', { src: 'https://player.vimeo.com/video/' + m[1], allowfullscreen: '', loading: 'lazy', title: 'Video' });
    if (safeUrl(url)) return h('video', { src: safeUrl(url), controls: '' });
    return null;
  }
  function blockEl(b) {
    var w = h('div', { class: 'cms-block reveal al-' + (['left', 'right'].indexOf(b.align) > -1 ? b.align : 'center') });
    var t = b.type;
    if (t === 'heading') {
      if (b.eyebrow) w.appendChild(h('span', { class: 'eyebrow', text: b.eyebrow }));
      w.appendChild(h(b.level === 'h1' ? 'h1' : 'h2', { class: 'section-heading' + (b.anim ? ' cms-a-' + b.anim : ''), text: b.text || '' }));
      if (b.sub) w.appendChild(h('p', { class: 'cms-sub', text: b.sub }));
    } else if (t === 'text') {
      var box = h('div', { class: 'cms-text' });
      String(b.text || '').split(/\n{2,}/).forEach(function (p) { if (p.trim()) box.appendChild(h('p', { text: p.trim() })); });
      w.appendChild(box);
    } else if (t === 'image') {
      var im = h('img', { class: 'cms-img', src: safeUrl(b.src), alt: b.alt || '', loading: 'lazy' });
      if (b.width) im.style.maxWidth = Math.min(1100, +b.width) + 'px';
      if (b.anim) im.classList.add('cms-a-' + b.anim);
      w.appendChild(b.href && safeUrl(b.href) ? h('a', { href: safeUrl(b.href) }, [im]) : im);
    } else if (t === 'buttons') {
      w.appendChild(h('div', { class: 'cms-buttons' }, (b.items || []).map(btnEl)));
    } else if (t === 'cards') {
      w.appendChild(h('div', { class: 'cms-cards' }, (b.items || []).map(function (c) {
        var body = h('div', { class: 'cms-card-body' }, [h('h3', { text: c.title || '' }), c.text ? h('p', { text: c.text }) : null,
          c.btnLabel ? btnEl({ label: c.btnLabel, href: c.btnHref, style: 'secondary' }) : null]);
        return h('div', { class: 'cms-card' }, [c.image ? h('img', { src: safeUrl(c.image), alt: c.title || '', loading: 'lazy' }) : null, body]);
      })));
    } else if (t === 'cta') {
      var box2 = h('div', { class: 'cms-cta' }, [h('h2', { text: b.title || '' }), b.text ? h('p', { text: b.text }) : null, b.btnLabel ? btnEl({ label: b.btnLabel, href: b.btnHref, bg: b.btnBg, color: b.btnColor, newTab: b.newTab }) : null]);
      w.appendChild(box2);
    } else if (t === 'video') {
      var v = embed(b.url); if (v) w.appendChild(h('div', { class: 'cms-video' }, [v]));
    } else if (t === 'html') {
      w.innerHTML = String(b.code || '');
    } else if (t === 'spacer') {
      w.style.height = Math.min(400, Math.max(8, +b.height || 40)) + 'px'; w.style.margin = '0 auto';
    }
    w.querySelectorAll('a[href^="#"]').forEach(fixHref);
    return w;
  }
  function sectionEl(s, idPrefix) {
    var bg = ['alt', 'accent'].indexOf(s.bg) > -1 ? ' bg-' + s.bg : '';
    var sec = h('section', { class: 'cms-section' + bg, id: s.id ? idPrefix + s.id : null, 'data-cms-gen': '1', 'data-cms-sec': s.id || '' }, [
      h('div', { class: 'container' }, (s.blocks || []).map(blockEl))]);
    sec.querySelectorAll('.cms-block').forEach(reveal);
    return sec;
  }

  /* ---------- projects ---------- */
  function readProjects() {
    var tmp = h('div'); tmp.innerHTML = origGrid;
    return Array.prototype.map.call(tmp.querySelectorAll('.project-card'), function (c) {
      var img = c.querySelector('img'), a = c.querySelector('.project-link');
      return {
        title: (c.querySelector('.project-title') || {}).textContent || '', desc: (c.querySelector('.project-description') || {}).textContent || '',
        category: (c.querySelector('.project-category') || {}).textContent || '', image: img ? img.getAttribute('src') : '',
        linkLabel: a ? a.textContent.trim() : '', href: a ? a.getAttribute('href') : '#contact', service: a ? a.getAttribute('data-service') || '' : '', file: c.getAttribute('data-file') || ''
      };
    });
  }
  var ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>';
  function isUgc(cat) { return /^ugc(-|$)/.test(cat || ''); }
  // Visitors see the projects in the magazine only, so their cards are never put in the page: a phone need not lay out hundreds.
  var pool = null, late = null; // the cards for the magazine; the file they come from
  function renderProjects(list) {
    var grid = late ? (pool = h('div')) : document.querySelector('.projects-grid'), tabs = document.querySelector('.filter-tabs');
    if (!grid) return;
    if (pool) DOC = INERT;
    grid.innerHTML = ''; grid.classList.remove('hidden');
    var oldPart = document.querySelector('.ugc-part'); if (oldPart) oldPart.remove();
    var cats = [];
    list.forEach(function (p, i) {
      var ck = slug(p.category);
      if (p.category && cats.map(function (c) { return c.k; }).indexOf(ck) < 0) cats.push({ k: ck, l: p.category });
      var wrap = h('div', { class: 'project-image-wrapper' }, [h('span', { class: 'project-number', text: String(i + 1).padStart(2, '0') }),
        p.category ? h('span', { class: 'project-category', text: p.category }) : null,
        p.image || p.full ? h('img', { src: safeUrl(p.image || p.full), 'data-full': safeUrl(p.full || p.image), alt: (p.title || 'Project') + ' screenshot', class: 'project-image', loading: 'lazy', width: 400, height: 250 }) : h('div', { class: 'project-image', style: 'background:var(--accent-gradient);aspect-ratio:16/10' })]);
      var info = h('div', { class: 'project-info' }, [h('h3', { class: 'project-title', text: p.title || '' }), h('p', { class: 'project-description', text: p.desc || '' })]);
      if (p.linkLabel || /^https?:/.test(p.href || '')) {
        var a = h('a', { href: safeUrl(p.href) || '#contact', class: 'project-link', 'data-service': p.service || null }); a.appendChild(document.createTextNode((p.linkLabel || 'View Live') + ' ')); a.insertAdjacentHTML('beforeend', ARROW);
        if (/^https?:/.test(a.getAttribute('href'))) { a.target = '_blank'; a.rel = 'noopener'; }
        fixHref(a); info.appendChild(a);
      }
      var card = h('div', { class: 'project-card reveal reveal-delay-' + ((i % 3) + 1), 'data-category': ck, 'data-cms-gen': '1', 'data-i': i, 'data-file': /^(https?:|assets\/|blob:)/.test(p.file || '') ? safeUrl(p.file) || null : null }, [wrap, info]);
      grid.appendChild(card); if (!pool) reveal(card);
    });
    DOC = document;
    var oldMore = document.querySelector('.cms-more-wrap'); if (oldMore) oldMore.remove();
    var LIMIT = 9;
    if (list.length > LIMIT && !EDIT && !pool) {
      grid.classList.remove('expanded');
      Array.prototype.forEach.call(grid.children, function (card, i) { if (i >= LIMIT) card.classList.add('more-hidden'); });
      var more = h('button', { class: 'btn btn-secondary cms-more', type: 'button', text: 'Show all ' + list.length + ' projects' });
      more.addEventListener('click', function () { grid.classList.add('expanded'); more.remove(); });
      grid.parentNode.insertBefore(h('div', { class: 'text-center cms-more-wrap cms-nav-gen', style: 'margin-top:2rem' }, [more]), grid.nextSibling);
    }
    if (tabs) {
      cats.sort(function (a, b) { return isUgc(b.k) - isUgc(a.k); }); // video ads come right after "All"
      tabs.innerHTML = '';
      if (cats.length > 1 && content.projectsFilter !== false) {
        tabs.style.display = '';
        tabs.appendChild(h('button', { class: 'filter-tab active', 'data-filter': 'all', text: 'All' }));
        cats.forEach(function (c) { tabs.appendChild(h('button', { class: 'filter-tab', 'data-filter': c.k, text: c.l })); });
      } else tabs.style.display = 'none';
    }
  }

  document.addEventListener('click', function (e) {
    if (!e.target.closest || !e.target.closest('.filter-tab')) return;
    var f = e.target.closest('.filter-tab').getAttribute('data-filter'), only = isUgc(f);
    var g = document.querySelector('.projects-grid'); if (g) g.classList.toggle('expanded', f !== 'all');
    var w = document.querySelector('.cms-more-wrap'); if (w) w.remove();
    if (f === 'all') ensureMore(); // "All" goes back to the short list, so the UGC Ads part below stays in reach
    var part = document.querySelector('.ugc-part'); if (!part) return;
    part.classList.toggle('hidden', f !== 'all' && !only);
    part.classList.toggle('is-open', only);
    if (g) g.classList.toggle('hidden', only);
  });

  /* ---------- UGC Ads: the video projects get their own row below the other projects ---------- */
  function placeUgc() {
    var grid = document.querySelector('.projects-grid');
    if (!grid || EDIT || late) return;
    var all = Array.prototype.slice.call(grid.children);
    var ads = all.filter(function (c) { return isUgc(c.getAttribute('data-category')); });
    if (!ads.length) return;
    var row = h('div', { class: 'ugc-row', tabindex: '0', role: 'group', 'aria-label': 'UGC Ads videos' });
    ads.forEach(function (c) { c.classList.remove('reveal', 'more-hidden'); row.appendChild(c); });
    function arrow(dir, label) {
      var b = h('button', { class: 'ugc-arrow', type: 'button', 'aria-label': label });
      b.innerHTML = ARROW;
      if (dir < 0) b.classList.add('is-prev');
      b.addEventListener('click', function () { row.scrollBy({ left: dir * row.clientWidth * 0.8, behavior: 'smooth' }); });
      return b;
    }
    var prev = arrow(-1, 'Previous videos'), next = arrow(1, 'Next videos');
    function sync() { prev.disabled = row.scrollLeft < 4; next.disabled = row.scrollLeft + row.clientWidth > row.scrollWidth - 4; }
    row.addEventListener('scroll', sync, { passive: true }); window.addEventListener('resize', sync);
    grid.parentNode.insertBefore(h('div', { class: 'ugc-part' }, [
      h('div', { class: 'ugc-head' }, [h('h3', { class: 'ugc-title', text: 'UGC Ads' }), h('div', { class: 'ugc-arrows' }, [prev, next])]), row]), grid.nextSibling);
    sync();
    // the projects left in the grid close the gaps
    Array.prototype.forEach.call(grid.children, function (c, i) {
      c.classList.toggle('more-hidden', i >= 9);
      var n = c.querySelector('.project-number'); if (n) n.textContent = String(i + 1).padStart(2, '0');
    });
    grid.classList.remove('expanded');
    var more = document.querySelector('.cms-more-wrap'); if (more) more.remove();
    ensureMore();
  }

  /* ---------- apply everything ---------- */
  function sectionList() {
    var ids = SECTION_IDS.slice(), ex = content.extra || [];
    ex.forEach(function (s) { if (ids.indexOf(s.id) < 0) { var i = ids.indexOf(s.after); if (i < 0) i = ids.indexOf('contact') - 1; ids.splice(i + 1, 0, s.id); } });
    if (content.order && content.order.length) {
      var o = content.order.filter(function (id) { return ids.indexOf(id) > -1; });
      ids.forEach(function (id) { if (o.indexOf(id) < 0) { var i = ids.indexOf(id); var prev = i > 0 ? o.indexOf(ids[i - 1]) : -1; o.splice(prev + 1, 0, id); } });
      ids = o;
    }
    return ids;
  }
  function labelFor(id) {
    if (LABELS[id]) return LABELS[id];
    var s = (content.extra || []).filter(function (x) { return x.id === id; })[0];
    return s ? (s.title || id) : id;
  }
  function summary() {
    return sectionList().map(function (id) { return { id: id, label: labelFor(id), hidden: !!((content.hide || {})[id]), gen: SECTION_IDS.indexOf(id) < 0 }; });
  }
  function apply() {
    // reset
    touched.forEach(restore); touched.clear();
    applyLists();
    placeBoxes();
    document.querySelectorAll('.cms-section[data-cms-gen],.cms-nav-gen').forEach(function (n) { n.remove(); });
    var projNow = content.projects && !content.__default && !IS_PAGE && !IS_CV ? JSON.stringify(content.projects) : '';
    if (projKey && projKey !== projNow && document.querySelector('.projects-grid')) { document.querySelector('.projects-grid').innerHTML = origGrid; var tb = document.querySelector('.filter-tabs'); if (tb) { tb.innerHTML = origTabs; tb.style.display = ''; } projKey = ''; }
    SECTION_IDS.forEach(function (id) { var e = document.getElementById(id); if (e) { e.style.display = ''; e.classList.remove('cms-sec-hidden'); } });

    var t = content.theme || {};
    // theme in editor preview
    if (window.CMS_theme && !IS_CV && (EDIT || content.theme || content.customCss)) {
      var st = document.getElementById('cms-theme') || document.head.appendChild(h('style', { id: 'cms-theme' }));
      st.textContent = CMS_theme.themeCss(t, content.customCss);
    }
    document.body.setAttribute('data-reveal', t.reveal || 'fade-up');

    // site meta
    if (content.site && !IS_PAGE && !IS_CV) {
      if (content.site.title) document.title = content.site.title;
      var md = document.querySelector('meta[name="description"]');
      if (md && content.site.description) md.setAttribute('content', content.site.description);
    }

    // custom sections (home only)
    var footer = document.getElementById('footer');
    if (!IS_PAGE && !IS_CV) {
      (content.extra || []).forEach(function (s) { footer.parentNode.insertBefore(sectionEl(s, ''), footer); });
      // order
      var want = sectionList(), now = Array.prototype.map.call(document.querySelectorAll('section[id]'), function (e) { return e.id; }).filter(function (id) { return want.indexOf(id) > -1; });
      if (want.join() !== now.join()) want.forEach(function (id) { var e = document.getElementById(id); if (e) footer.parentNode.insertBefore(e, footer); });
      // hide
      var hide = content.hide || {};
      Object.keys(hide).forEach(function (id) {
        if (!hide[id]) return;
        var e = document.getElementById(id); if (!e) return;
        if (EDIT) e.classList.add('cms-sec-hidden'); else e.style.display = 'none';
        document.querySelectorAll('a[href="#' + id + '"]').forEach(function (a) { if (!EDIT) { var li = a.closest('li') || a; li.style.display = 'none'; } });
      });
      if (projNow && projKey !== projNow) { projKey = projNow; renderProjects(content.projects); }
    }

    // page
    if (IS_PAGE) renderPage();

    // edits
    var ed = content.edits || {}, also = [profileEdits(), followEdits(ed)], full = {};
    also.concat(ed).forEach(function (set) { Object.keys(set).forEach(function (k) { full[k] = Object.assign({}, full[k], set[k]); }); });
    Object.keys(full).forEach(function (k) { if (snaps.has(k)) { touched.add(k); applyEdit(k, full[k]); } });
    sync();
    window.CMS_PROFILE = content.profile || {};
    if (IS_CV) cvButton();

    // nav
    var links = ((content.nav || {}).links || []).slice();
    (content.pages || []).forEach(function (p) { if (p.nav && p.slug) links.push({ label: p.title || p.slug, href: '/p/' + p.slug }); });
    var list = document.querySelector('.nav-list'), mob = document.getElementById('mobile-menu');
    links.forEach(function (l) {
      var u = safeUrl(l.href); if (!u) return;
      if (IS_PAGE && u.charAt(0) === '#') u = BASE + u;
      if (list) { var a = h('a', { href: u, class: 'nav-link', text: l.label || u }); if (l.newTab) { a.target = '_blank'; a.rel = 'noopener'; } list.appendChild(h('li', { class: 'cms-nav-gen' }, [a])); }
      if (mob) { var m = h('a', { href: u, class: 'nav-link cms-nav-gen', text: l.label || u }); var btn = mob.querySelector('.btn'); mob.insertBefore(m, btn); }
    });
    if (IS_PAGE) document.querySelectorAll('#header a[href^="#"],#mobile-menu a[href^="#"],#footer a[href^="#"]').forEach(function (a) { var v = a.getAttribute('href'); if (v.length > 1) a.setAttribute('href', BASE + v); });
    // main logo/hire links on pages
    if (EDIT) { document.querySelectorAll('.reveal').forEach(function (n) { n.classList.add('in-view'); }); document.body.classList.add('cms-editing'); }
    if (selected) mark(selected);
    document.dispatchEvent(new CustomEvent('cms:applied'));
  }
  // The CV's download button gives the ready-made PDF. Once the CV is changed here, that file is out of date:
  // then it gives the PDF uploaded in the admin, or opens "Save as PDF" for the page itself.
  function cvButton() {
    var pr0 = document.querySelector('.dlb'); if (pr0) pr0.onclick = function () { window.print(); };
    var a = document.querySelector('.dla'), pr = content.profile || {}; if (!a) return;
    if (pr.cv && safeUrl(pr.cv)) { a.href = safeUrl(pr.cv); return; }
    var mine = Object.keys(content.edits || {}).concat(Object.keys(content.lists || {})).some(function (k) { return /(^|\|)cv/.test(k); }) || Object.keys(NETS).some(function (n) { return pr[n]; });
    a.onclick = mine ? function (e) { e.preventDefault(); window.print(); } : null;
  }

  function renderPage() {
    var host = document.getElementById('cms-page');
    host.innerHTML = '';
    var pg = (content.pages || []).filter(function (p) { return p.slug === PAGE_SLUG; })[0];
    if (EDIT && !pg && window.__cmsPreviewPage) pg = window.__cmsPreviewPage;
    if (!pg) {
      host.appendChild(h('div', { class: 'cms-notfound container' }, [h('h1', { class: 'section-heading', text: 'Page not found' }), h('p', { class: 'cms-sub', text: 'This page does not exist.' }), h('p', null, [h('a', { class: 'btn btn-primary', href: BASE, text: 'Back to home' })])]));
      document.title = 'Page not found'; return;
    }
    document.title = (pg.title || pg.slug) + ((content.site && content.site.name) ? ' | ' + content.site.name : '');
    var md = document.querySelector('meta[name="description"]'); if (md && pg.description) md.setAttribute('content', pg.description);
    host.appendChild(sectionEl({ blocks: pg.blocks || [], bg: pg.bg }, ''));
    (pg.sections || []).forEach(function (s) { host.appendChild(sectionEl(s, '')); });
  }

  /* ---------- editor bridge ---------- */
  // Everything that can be edited, in the order of the page: the admin builds its forms from this.
  function field(el) {
    var k = el.getAttribute('data-cms-key'), s = snaps.get(k), src = el.getAttribute('src') || '';
    if (s.kind === 'tech') src = (el.firstElementChild.style.backgroundImage.match(/url\(["']?(.*?)["']?\)/) || [])[1] || '';
    var f = { k: k, kind: s.kind, tag: el.tagName.toLowerCase(), cls: s.cls.replace(/reveal|in-view|cms-\S+/g, '').trim(), t: textsOf(s) };
    if (el.hasAttribute('href')) f.href = s.href;
    if (src) f.src = src.length > 2000 ? '' : src;
    if (s.kind === 'img') f.alt = s.alt || '';
    if (s.kind === 'icon') f.alt = s['aria-label'] || '';
    if (el.matches('.btn,button')) f.btn = true;
    if (el.closest('[aria-hidden="true"],.floating-card')) f.deco = true;
    if (el.hasAttribute('data-cms-net')) f.net = el.getAttribute('data-cms-net');
    return f;
  }
  var SKIP = 'svg,script,.pb,.ugc-part,.projects-grid,.filter-tabs,.cms-more-wrap,[data-cms-gen],.cms-nav-gen,.tech-set:not(:first-child),.sv-name,.theme-toggle,.hp-field,.admin-link,.cms-ico,.hamburger';
  function walk(node) {
    var out = [];
    Array.prototype.forEach.call(node.children, function (c) {
      if (c.matches(SKIP)) return;
      if (c.hasAttribute('data-cms-key')) { var f = field(c); if (f.t.length || f.href != null || f.kind !== 'text') out.push(f); }
      var id = c.getAttribute('data-cms-list');
      if (id) out.push({ list: id, items: itemsOf(c).map(function (i) { return { id: i.getAttribute('data-cms-item'), of: i.getAttribute('data-cms-of'), f: (i.hasAttribute('data-cms-key') ? [field(i)].filter(function (f) { return f.t.length || f.href != null || f.kind !== 'text'; }) : []).concat(walk(i)) }; }) });
      else out = out.concat(walk(c));
    });
    return out;
  }
  function about() {
    var parts = {};
    REGIONS.forEach(function (r) { var e = document.getElementById(r); if (e && r !== 'mobile-menu') parts[r] = walk(e); });
    return { sections: IS_PAGE || IS_CV ? [] : summary(), parts: IS_PAGE ? null : parts, profile: IS_PAGE ? null : profileNow(), cv: IS_CV, boxes: boxesFirst, cats: window.PortfolioBook && !IS_PAGE && !IS_CV ? window.PortfolioBook.cats() : null };
  }
  function info(el) {
    var key = el.getAttribute('data-cms-key');
    var cs = getComputedStyle(el);
    function toHex(c) { var m = c.match(/\d+/g); return m ? '#' + m.slice(0, 3).map(function (x) { return (+x).toString(16).padStart(2, '0'); }).join('') : '#000000'; }
    var s = snaps.get(key) || {};
    return { key: key, tag: el.tagName.toLowerCase(), region: regionOf(el), text: ownText(el) || !el.children.length ? el.textContent.trim().slice(0, 400) : (el.textContent || '').trim().slice(0, 400), origText: (el.textContent || '').trim().slice(0, 120),
      isLink: el.hasAttribute('href'), href: el.getAttribute('href') || '', isImg: el.tagName === 'IMG', src: el.getAttribute('src') || '', alt: el.getAttribute('alt') || '',
      colorNow: toHex(cs.color), bgNow: el.matches('.btn,.btn-primary,button') ? toHex(cs.backgroundColor) : '#7c5cfc', sizeNow: Math.round(parseFloat(cs.fontSize) / 16 * 100) / 100, isBtn: el.matches('.btn,button') };
  }
  function mark(key) {
    document.querySelectorAll('.cms-selected').forEach(function (n) { n.classList.remove('cms-selected'); });
    var s = snaps.get(key); if (s) s.el.classList.add('cms-selected');
  }
  function post(m) { m.cms = true; parent.postMessage(m, location.origin); }
  function startEditor() {
    if (IS_CV) document.head.appendChild(h('style', { text: '[data-cms-key]{cursor:pointer}[data-cms-key]:hover{outline:2px dashed #7c5cfc;outline-offset:2px}.cms-selected{outline:3px solid #0891b2!important;outline-offset:2px}.cms-hidden{opacity:.25}.dl{display:none!important}' }));
    document.addEventListener('click', function (ev) {
      var el = ev.target.closest('[data-cms-key]'), book = ev.target.closest('.pb');
      if (book && ev.target.closest('.pb-tabs button,.pb-arrow,[data-go]')) return; // turning the pages of the magazine works here too
      ev.preventDefault(); ev.stopPropagation();
      if (book) { post({ type: 'select-project', i: window.PortfolioBook.now() }); return; }
      if (ev.target.closest('#contact-boxes')) { var one = ev.target.closest('.ct-field'); one = one && one.querySelector('[data-label]'); post({ type: 'select-box', id: one ? one.id.replace('contact-', '') : '' }); return; }
      if (el && el.closest('.sv-name')) el = el.closest('.sv-panel').querySelector('.sv-title');
      if (el) { selected = el.getAttribute('data-cms-key'); mark(selected); post({ type: 'select', info: info(el) }); return; }
      var sec = ev.target.closest('section[id],#header,#footer,#cv');
      if (sec) { selected = null; mark(null); post({ type: 'select-section', id: sec.id, gen: sec.hasAttribute('data-cms-gen') }); }
    }, true);
    document.addEventListener('submit', function (e) { e.preventDefault(); e.stopPropagation(); }, true);
    window.addEventListener('message', function (ev) {
      if (ev.origin !== location.origin || !ev.data || !ev.data.cms) return;
      var m = ev.data;
      if (m.type === 'content') { content = m.content || {}; if (m.page) window.__cmsPreviewPage = m.page; apply(); placeBook(); post(Object.assign({ type: 'state', info: selected && snaps.get(selected) ? info(snaps.get(selected).el) : null }, about())); }
      if (m.type === 'scroll') { var e = document.getElementById(m.id); if (e) e.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
      if (m.type === 'select-key') { selected = m.key; mark(m.key); var s = snaps.get(m.key); if (s) { if (m.scroll) s.el.scrollIntoView({ behavior: 'smooth', block: 'center' }); post({ type: 'info', info: info(s.el) }); } }
      if (m.type === 'show-project' && window.PortfolioBook) window.PortfolioBook.show(m.i, m.scroll);
    });
    placeBook();
    post(Object.assign({ type: 'ready', projects: origGrid ? readProjects() : [], page: PAGE_SLUG }, about()));
  }

  /* ---------- lightbox: click a project image to see it full size ---------- */
  function openBox(src, alt) {
    var isVideo = /\.(mp4|webm)(\?|$)/i.test(src);
    var ov = h('div', { class: 'cms-lb', role: 'dialog', 'aria-modal': 'true', 'aria-label': alt || 'Image' }, [
      h('button', { class: 'cms-lb-x', type: 'button', 'aria-label': 'Close', text: '\u00d7' }),
      h('div', { class: 'cms-lb-scroll' }, [isVideo
        ? h('video', { src: src, controls: '', autoplay: '', playsinline: '', 'aria-label': alt || 'Video' })
        : h('img', { src: src, alt: alt || '' })])]);
    function close() { ov.remove(); document.body.style.overflow = ''; document.removeEventListener('keydown', key); }
    function key(e) { if (e.key === 'Escape') close(); }
    ov.addEventListener('click', function (e) { if (!/^(IMG|VIDEO)$/.test(e.target.tagName)) close(); });
    document.addEventListener('keydown', key);
    document.body.style.overflow = 'hidden';
    document.body.appendChild(ov);
    ov.querySelector('.cms-lb-x').focus();
  }
  document.addEventListener('click', function (e) {
    if (EDIT || !e.target.closest) return;
    var im = e.target.closest('.project-image-wrapper');
    if (!im) return;
    var img = im.querySelector('img'); if (!img) return;
    e.preventDefault(); openBox(img.getAttribute('data-full') || img.getAttribute('src'), img.getAttribute('alt'));
  });

  function ensureMore() {
    var grid = document.querySelector('.projects-grid');
    if (!grid || EDIT || late || document.querySelector('.cms-more-wrap')) return;
    var hidden = grid.querySelectorAll('.more-hidden').length;
    if (!hidden) return;
    var more = h('button', { class: 'btn btn-secondary cms-more', type: 'button', text: 'Show all ' + grid.children.length + ' projects' });
    more.addEventListener('click', function () { grid.classList.add('expanded'); more.parentNode.remove(); });
    grid.parentNode.insertBefore(h('div', { class: 'text-center cms-more-wrap', style: 'margin-top:2rem' }, [more]), grid.nextSibling);
  }

  // the magazine (portfolio-book.js) reads the finished project cards; in the admin a click on it opens the project's form
  function placeBook() { if (window.PortfolioBook && !(late && !pool)) window.PortfolioBook.place({ from: pool, base: BASE, open: openBox, cats: content.cats, url: safeUrl, edit: EDIT }); }

  /* ---------- boot ---------- */
  function boot() {
    assignKeys();
    placeBoxes();
    var g = document.querySelector('.projects-grid'); origGrid = g ? g.innerHTML : '';
    var tb = document.querySelector('.filter-tabs'); origTabs = tb ? tb.innerHTML : '';
    var file = g && g.getAttribute('data-from');
    if (file && EDIT) { // the editor works on the full list
      load(BASE + file, true).then(function (t) { if (t) origGrid = g.innerHTML = t; edit(); });
      return;
    }
    if (file && window.PortfolioBook && 'IntersectionObserver' in window) {
      late = file;
      load(BASE + file, true).then(function (t) {
        if (pool) return; // the admin's own list was quicker
        if (t) pool = new DOMParser().parseFromString(t, 'text/html').body; else late = null;
        placeUgc(); ensureMore(); placeBook();
      });
    }
    function edit() {
      var l = document.querySelector('link[href*="/api/theme.css"]'); if (l) l.remove();
      var sc = document.createElement('script'); sc.src = BASE + 'js/theme.js';
      sc.onload = function () { startEditor(); };
      document.head.appendChild(sc);
    }
    if (EDIT) return edit();
    placeUgc();
    ensureMore();
    placeBook();
    function load(url, text) { return fetch(url, { credentials: 'same-origin', cache: text ? 'default' : 'no-cache' }).then(function (r) { return r.ok ? (text ? r.text() : r.json()) : null; }).catch(function () { return null; }); }
    function filled(c) { return c && typeof c === 'object' && Object.keys(c).length; }
    // GitHub Pages: content.json is what the admin saved. Netlify: the API serves it.
    load(STATIC_HOST ? BASE + 'content.json' : '/api/content').then(function (c) {
      if (filled(c)) return c;
      return load(BASE + 'content.default.json').then(function (d) { d = d || {}; d.__default = true; return d; });
    }).then(function (c) {
      if (c && typeof c === 'object') { content = c; apply(); placeUgc(); placeBook(); }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
