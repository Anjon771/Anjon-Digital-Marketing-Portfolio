/* cms.js — applies the content saved from /admin on top of the static page.
   If /api/content is unreachable (plain static hosting) the site simply stays as authored. */
(function () {
  'use strict';
  var EDIT = window.parent !== window && /[?&]cmsedit=1/.test(location.search);
  // Folder the site lives in: "/" on its own domain, "/repo-name/" on GitHub Pages.
  var BASE = new URL('../', document.currentScript.src).pathname;
  var STATIC_HOST = /\.github\.io$/.test(location.hostname);
  var PAGE_SLUG = (location.pathname.match(/\/p\/([^/]+)/) || location.search.match(/[?&]p=([\w-]+)/) || [])[1] || '';
  var IS_PAGE = !!document.getElementById('cms-page');
  var SECTION_IDS = ['home', 'about', 'services', 'skills', 'resume', 'portfolio', 'testimonials', 'contact'];
  var LABELS = { home: 'Hero', about: 'About', services: 'Services', skills: 'Skills', resume: 'Resume', portfolio: 'Portfolio', testimonials: 'Testimonials', contact: 'Contact' };
  var CAND = 'h1,h2,h3,h4,p,a,button,li,span,label,img,strong';
  var content = {}, snaps = new Map(), touched = new Set(), keyed = [], origProjects = null, origGrid = '', origTabs = '';
  var projKey = '', selected = null, reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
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
    u = String(u || '').trim();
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
    var r = el.closest('#header,#mobile-menu,#footer,section[id]');
    return r ? r.id : null;
  }
  function assignKeys() {
    var counters = {};
    var regs = ['header', 'mobile-menu'].concat(SECTION_IDS, ['footer']);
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
        snaps.set(key, { el: el, html: el.innerHTML, href: el.getAttribute('href'), style: el.getAttribute('style'), src: el.getAttribute('src'), alt: el.getAttribute('alt'), target: el.getAttribute('target'), cls: el.className });
        keyed.push(key);
      });
    });
  }
  function restore(key) {
    var s = snaps.get(key); if (!s) return;
    var el = s.el;
    if (el.innerHTML !== s.html) el.innerHTML = s.html;
    ['href', 'style', 'src', 'alt', 'target'].forEach(function (a) { if (s[a] == null) el.removeAttribute(a); else el.setAttribute(a, s[a]); });
    el.className = s.cls;
  }
  function setText(el, txt) {
    var svgs = Array.prototype.filter.call(el.children, function (c) { return c.tagName.toLowerCase() === 'svg'; });
    var onlySvg = el.children.length === svgs.length;
    if (onlySvg) {
      var done = false;
      Array.prototype.slice.call(el.childNodes).forEach(function (n) {
        if (n.nodeType !== 3 || !n.nodeValue.trim()) return;
        if (!done) { n.nodeValue = ' ' + txt + ' '; done = true; } else n.parentNode.removeChild(n);
      });
      if (!done) el.insertBefore(document.createTextNode(txt), el.firstChild);
    } else el.textContent = txt;
  }
  function applyEdit(key, e) {
    var s = snaps.get(key); if (!s) return;
    var el = s.el;
    if (e.t != null && e.t !== '') setText(el, String(e.t));
    if (e.href != null && e.href !== '' && el.hasAttribute('href')) { var u = safeUrl(e.href); if (u) el.setAttribute('href', IS_PAGE && u.charAt(0) === '#' ? BASE + u : u); }
    if (e.newTab && el.hasAttribute('href')) { el.setAttribute('target', '_blank'); el.setAttribute('rel', 'noopener'); }
    if (e.src && el.tagName === 'IMG') { var su = safeUrl(e.src); if (su) { el.setAttribute('src', su); el.removeAttribute('srcset'); } }
    if (e.alt != null && el.tagName === 'IMG') el.setAttribute('alt', e.alt);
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
        linkLabel: a ? a.textContent.trim() : '', href: a ? a.getAttribute('href') : '#contact', service: a ? a.getAttribute('data-service') || '' : ''
      };
    });
  }
  var ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>';
  function isUgc(cat) { return /^ugc(-|$)/.test(cat || ''); }
  function renderProjects(list) {
    var grid = document.querySelector('.projects-grid'), tabs = document.querySelector('.filter-tabs');
    if (!grid) return;
    grid.innerHTML = ''; grid.classList.remove('hidden');
    var oldPart = document.querySelector('.ugc-part'); if (oldPart) oldPart.remove();
    var cats = [];
    list.forEach(function (p, i) {
      var ck = slug(p.category);
      if (p.category && cats.map(function (c) { return c.k; }).indexOf(ck) < 0) cats.push({ k: ck, l: p.category });
      var wrap = h('div', { class: 'project-image-wrapper' }, [h('span', { class: 'project-number', text: String(i + 1).padStart(2, '0') }),
        p.category ? h('span', { class: 'project-category', text: p.category }) : null,
        p.image ? h('img', { src: safeUrl(p.image), 'data-full': safeUrl(p.full || p.image), alt: (p.title || 'Project') + ' screenshot', class: 'project-image', loading: 'lazy', width: 400, height: 250 }) : h('div', { class: 'project-image', style: 'background:var(--accent-gradient);aspect-ratio:16/10' })]);
      var info = h('div', { class: 'project-info' }, [h('h3', { class: 'project-title', text: p.title || '' }), h('p', { class: 'project-description', text: p.desc || '' })]);
      if (p.linkLabel) {
        var a = h('a', { href: safeUrl(p.href) || '#contact', class: 'project-link', 'data-service': p.service || null }); a.appendChild(document.createTextNode(p.linkLabel + ' ')); a.insertAdjacentHTML('beforeend', ARROW);
        if (/^https?:/.test(a.getAttribute('href'))) { a.target = '_blank'; a.rel = 'noopener'; }
        fixHref(a); info.appendChild(a);
      }
      var card = h('div', { class: 'project-card reveal reveal-delay-' + ((i % 3) + 1), 'data-category': ck, 'data-cms-gen': '1' }, [wrap, info]);
      grid.appendChild(card); reveal(card);
    });
    var oldMore = document.querySelector('.cms-more-wrap'); if (oldMore) oldMore.remove();
    var LIMIT = 9;
    if (list.length > LIMIT && !EDIT) {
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
    if (wall) { fillWall(f); return; }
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
    if (!grid || EDIT) return;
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

  /* ---------- project wall: tilted columns of projects that drift past; the full list opens below ---------- */
  var wall = null, wallKind = 'all';
  function catOf(c) { return c.getAttribute('data-category') || ''; }
  function wallCards(kind) {
    var all = Array.prototype.slice.call(document.querySelectorAll('.portfolio .project-card'));
    if (kind !== 'all') return all.filter(function (c) { return catOf(c) === kind; }).slice(0, 24);
    // "All": the types take turns; the video ads have their own row below the wall
    var by = {}, order = [], out = [];
    all.forEach(function (c) { var k = catOf(c); if (isUgc(k)) return; if (!by[k]) { by[k] = []; order.push(k); } by[k].push(c); });
    for (var i = 0; i < 6 && out.length < 24; i++) order.forEach(function (k) {
      var c = by[k][i]; if (!c || out.length > 23) return;
      if (i && !c.querySelector('a[href^="http"]')) return; // one report of each kind, the rest are websites
      out.push(c);
    });
    return out;
  }
  function wallTile(card, copy, n) {
    var img = card.querySelector('.project-image'), a = card.querySelector('.project-link'), cat = card.querySelector('.project-category');
    if (!img || img.tagName !== 'IMG') return null;
    var title = (card.querySelector('.project-title') || {}).textContent || '', full = img.getAttribute('data-full') || img.getAttribute('src'), src = img.getAttribute('src');
    var live = a && /^https?:/.test(a.getAttribute('href')), site = /\/projects\/full\//.test(full) && live;
    var pic = h('img', { src: site ? full.replace('/full/', '/wall/').replace(/\.\w+$/, '.webp') : src, alt: copy ? '' : (img.getAttribute('alt') || title), loading: 'lazy', decoding: 'async' });
    pic.onerror = function () { pic.onerror = null; pic.src = src; }; // a project added in the admin has no wall picture
    var tile = h(live ? 'a' : 'button', { class: 'pw-tile' + (isUgc(catOf(card)) ? ' is-video' : site ? (n % 3 ? '' : ' is-tall') : ' is-flat'), 'aria-label': title }, [
      pic, h('span', { class: 'pw-cap' }, [h('b', { text: title }), h('i', { text: cat ? cat.textContent : '' })])]);
    if (live) { tile.href = a.getAttribute('href'); tile.target = '_blank'; tile.rel = 'noopener'; }
    else { tile.type = 'button'; tile.addEventListener('click', function () { openBox(full, title); }); }
    if (copy) { tile.setAttribute('aria-hidden', 'true'); tile.tabIndex = -1; }
    return tile;
  }
  function fillWall(kind) {
    wallKind = kind;
    var list = wallCards(kind), cols = wall.cols, sets = [[], [], []];
    if (!list.length) return;
    for (var i = 0; i < Math.max(isUgc(kind) || list[0].querySelector('a[href^="http"]') ? 12 : 24, list.length); i++) sets[i % 3].push({ c: list[i % list.length], copy: i >= list.length });
    cols.forEach(function (col, j) {
      col.innerHTML = '';
      [0, 1].forEach(function (again) { sets[j].forEach(function (x, n) { var t = wallTile(x.c, again || x.copy, n + j); if (t) col.appendChild(t); }); });
      col.style.animationDuration = sets[j].length * [9, 10.5, 8][j] + 's';
    });
    wall.stage.classList.remove('is-new'); void wall.stage.offsetWidth; wall.stage.classList.add('is-new');
    syncWall();
  }
  function syncWall() {
    var sec = wall.sec, all = wallKind === 'all', only = isUgc(wallKind), open = sec.classList.contains('pw-open');
    var grid = sec.querySelector('.projects-grid'), part = sec.querySelector('.ugc-part'), tab = sec.querySelector('.filter-tab.active');
    var n = all ? grid.children.length : Array.prototype.filter.call(sec.querySelectorAll('.project-card'), function (c) { return catOf(c) === wallKind; }).length;
    var old = sec.querySelector('.cms-more-wrap'); if (old) old.remove();
    grid.classList.add('expanded'); grid.classList.toggle('hidden', only);
    if (part) { part.classList.toggle('hidden', !all && !only); part.classList.toggle('is-open', only && open); }
    wall.more.textContent = open ? 'Hide the list' : 'Show all ' + n + ' ' + (all || !tab ? 'projects' : tab.textContent);
    wall.more.setAttribute('aria-expanded', open);
  }
  function placeWall() {
    var sec = document.getElementById('portfolio'), grid = sec && sec.querySelector('.projects-grid'), tabs = sec && sec.querySelector('.filter-tabs');
    if (EDIT || !grid || !tabs || !grid.children.length) return;
    if (!wall) {
      var box = sec.querySelector('.container'), head = box.firstElementChild;
      var cols = [0, 1, 2].map(function () { return h('div', { class: 'pw-col' }); });
      var stage = h('div', { class: 'pw-stage' }, cols), more = h('button', { class: 'btn btn-primary pw-more', type: 'button' });
      var text = h('div', { class: 'pw-text' }, [head, h('p', { class: 'pw-intro', text: 'Websites, stores, ads and automation. Pick a type to see that work.' }), tabs, more]);
      var top = h('div', { class: 'pw' }, [h('div', { class: 'container' }, [text]), h('div', { class: 'pw-view' }, [stage])]);
      sec.insertBefore(top, box); sec.classList.add('has-wall');
      wall = { sec: sec, stage: stage, cols: cols, more: more };
      more.addEventListener('click', function () {
        var open = sec.classList.toggle('pw-open'); syncWall();
        if (open) box.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
      });
      if ('IntersectionObserver' in window) new IntersectionObserver(function (e) { top.classList.toggle('is-live', e[0].isIntersecting); }).observe(top);
      else top.classList.add('is-live');
    }
    var sign = Array.prototype.map.call(sec.querySelectorAll('.project-title'), function (t) { return t.textContent; }).join('|');
    if (sign !== wall.sign) { wall.sign = sign; fillWall('all'); } else syncWall();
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
    document.querySelectorAll('.cms-section[data-cms-gen],.cms-nav-gen').forEach(function (n) { n.remove(); });
    if (projKey && document.querySelector('.projects-grid')) { document.querySelector('.projects-grid').innerHTML = origGrid; var tb = document.querySelector('.filter-tabs'); if (tb) { tb.innerHTML = origTabs; tb.style.display = ''; } projKey = ''; }
    SECTION_IDS.forEach(function (id) { var e = document.getElementById(id); if (e) { e.style.display = ''; e.classList.remove('cms-sec-hidden'); } });

    var t = content.theme || {};
    // theme in editor preview
    if (window.CMS_theme && (EDIT || content.theme || content.customCss)) {
      var st = document.getElementById('cms-theme') || document.head.appendChild(h('style', { id: 'cms-theme' }));
      st.textContent = CMS_theme.themeCss(t, content.customCss);
    }
    document.body.setAttribute('data-reveal', t.reveal || 'fade-up');

    // site meta
    if (content.site && !IS_PAGE) {
      if (content.site.title) document.title = content.site.title;
      var md = document.querySelector('meta[name="description"]');
      if (md && content.site.description) md.setAttribute('content', content.site.description);
    }

    // custom sections (home only)
    var footer = document.getElementById('footer');
    if (!IS_PAGE) {
      (content.extra || []).forEach(function (s) { footer.parentNode.insertBefore(sectionEl(s, ''), footer); });
      // order
      sectionList().forEach(function (id) { var e = document.getElementById(id); if (e) footer.parentNode.insertBefore(e, footer); });
      // hide
      var hide = content.hide || {};
      Object.keys(hide).forEach(function (id) {
        if (!hide[id]) return;
        var e = document.getElementById(id); if (!e) return;
        if (EDIT) e.classList.add('cms-sec-hidden'); else e.style.display = 'none';
        document.querySelectorAll('a[href="#' + id + '"]').forEach(function (a) { if (!EDIT) { var li = a.closest('li') || a; li.style.display = 'none'; } });
      });
      if (content.projects && !content.__default) { projKey = JSON.stringify(content.projects); renderProjects(content.projects); }
    }

    // page
    if (IS_PAGE) renderPage();

    // edits
    var ed = content.edits || {};
    Object.keys(ed).forEach(function (k) { if (snaps.has(k)) { touched.add(k); applyEdit(k, ed[k]); } });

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
    document.addEventListener('click', function (ev) {
      var el = ev.target.closest('[data-cms-key]');
      ev.preventDefault(); ev.stopPropagation();
      if (el) { selected = el.getAttribute('data-cms-key'); mark(selected); post({ type: 'select', info: info(el) }); return; }
      var sec = ev.target.closest('section[id],#header,#footer');
      if (sec) { selected = null; mark(null); post({ type: 'select-section', id: sec.id, gen: sec.hasAttribute('data-cms-gen') }); }
    }, true);
    document.addEventListener('submit', function (e) { e.preventDefault(); e.stopPropagation(); }, true);
    window.addEventListener('message', function (ev) {
      if (ev.origin !== location.origin || !ev.data || !ev.data.cms) return;
      var m = ev.data;
      if (m.type === 'content') { content = m.content || {}; if (m.page) window.__cmsPreviewPage = m.page; apply(); post({ type: 'state', sections: IS_PAGE ? [] : summary(), info: selected && snaps.get(selected) ? info(snaps.get(selected).el) : null }); }
      if (m.type === 'scroll') { var e = document.getElementById(m.id); if (e) e.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
      if (m.type === 'select-key') { selected = m.key; mark(m.key); }
    });
    post({ type: 'ready', projects: origGrid ? readProjects() : [], sections: IS_PAGE ? [] : summary(), page: PAGE_SLUG });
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
    if (!grid || EDIT || document.querySelector('.cms-more-wrap')) return;
    var hidden = grid.querySelectorAll('.more-hidden').length;
    if (!hidden) return;
    var more = h('button', { class: 'btn btn-secondary cms-more', type: 'button', text: 'Show all ' + grid.children.length + ' projects' });
    more.addEventListener('click', function () { grid.classList.add('expanded'); more.parentNode.remove(); });
    grid.parentNode.insertBefore(h('div', { class: 'text-center cms-more-wrap', style: 'margin-top:2rem' }, [more]), grid.nextSibling);
  }

  /* ---------- boot ---------- */
  function boot() {
    assignKeys();
    var g = document.querySelector('.projects-grid'); origGrid = g ? g.innerHTML : '';
    var tb = document.querySelector('.filter-tabs'); origTabs = tb ? tb.innerHTML : '';
    if (EDIT) {
      var l = document.querySelector('link[href*="/api/theme.css"]'); if (l) l.remove();
      var sc = document.createElement('script'); sc.src = BASE + 'js/theme.js';
      sc.onload = function () { startEditor(); };
      document.head.appendChild(sc);
      return;
    }
    placeUgc();
    ensureMore();
    placeWall();
    function load(url) { return fetch(url, { credentials: 'same-origin', cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); }
    function filled(c) { return c && typeof c === 'object' && Object.keys(c).length; }
    // GitHub Pages: content.json is what the admin saved. Netlify: the API serves it.
    load(STATIC_HOST ? BASE + 'content.json' : '/api/content').then(function (c) {
      if (filled(c)) return c;
      return load(BASE + 'content.default.json').then(function (d) { d = d || {}; d.__default = true; return d; });
    }).then(function (c) {
      if (c && typeof c === 'object') { content = c; apply(); placeUgc(); placeWall(); }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
