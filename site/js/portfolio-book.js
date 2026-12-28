/* portfolio-book.js: shows the projects as a magazine with one index tab per category.
   It reads the project cards that are already in the page, so projects added in /admin appear here too.
   cms.js calls PortfolioBook.place() once the cards are final. Without it the plain card grid stays. */
(function () {
  'use strict';
  var still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var saveData = !!(navigator.connection && navigator.connection.saveData);
  function line(d) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; }
  function bold(d) { return line('<path d="' + d + '"/>').replace('1.9', '2.4'); }
  var UP = bold('M7 17 17 7M8 7h9v9'), NEXT = bold('M5 12h14M13 6l6 6-6 6'), PREV = bold('M19 12H5M11 6l-6 6 6 6'), PLAY = bold('M8 5v14l11-7z'), DOWN = bold('M12 4v11M7 10.5l5 5 5-5M5 20h14'), WIDE = bold('M15 4h5v5M20 4l-6 6M9 20H4v-5M4 20l6-6'), CROSS = bold('M6 6l12 12M18 6 6 18');
  // page colour, icon colour on the dark tab, icon (a file name is a brand logo)
  var LOOK = {
    'ugc-ads': ['#c2410c', '#ff9a62', '<rect x="6" y="2.5" width="12" height="19" rx="3"/><path d="m10.5 9 4 3-4 3z"/>'],
    'e-commerce': ['#5b3fd6', '#a996ff', '<path d="M6 8h12l1 12H5L6 8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>'],
    'travel': ['#0b7a6e', '#4fd6c6', '<path d="M21 3 3 10.5l6.5 3L12 20l9-17z"/><path d="m9.5 13.5 5-5"/>'],
    'restaurant-food': ['#b8450f', '#ff9a62', '<path d="M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21v-7h-3V8c0-3 1.5-5 3-5v18"/>'],
    'landing-pages': ['#2f7a1f', '#8fdc6a', '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 14h8"/>'],
    'health-business': ['#0b5fb0', '#6db4ff', '<path d="M12 20S4 15 4 9a4 4 0 0 1 8-1.5A4 4 0 0 1 20 9c0 6-8 11-8 11z"/>'],
    'real-estate': ['#b02a5b', '#ff86ae', '<path d="M3 11 12 4l9 7M5 10v10h14V10M10 20v-6h4v6"/>'],
    'ai-automation': ['#a3254f', '#ff86ae', 'n8n.svg'],
    'meta-ads': ['#0a5bd0', '#6db4ff', 'meta.svg'],
    'google-ads': ['#1f5fc4', '#6db4ff', 'google-ads.svg'],
    'shopify': ['#3f7414', '#a5dc6a', 'shopify.svg'],
    'seo': ['#1c6b3c', '#7fdca0', 'google.svg'],
    'social-media-posts': ['#a21caf', '#f08bff', '<rect x="4" y="4" width="16" height="16" rx="4"/><circle cx="12" cy="12" r="3.5"/><path d="M16.5 7.5h.01"/>'],
    'posters-flyers': ['#9a5b00', '#ffc861', '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>'],
    'web-banners': ['#0e6f8c', '#6fd6f2', '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h7M6 14h4M16 14h2"/>']
  };
  var FIRST = 'landing-pages'; // the magazine opens on this category
  var OTHER = ['#5b3fd6', '#a996ff', '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 16 5-5 4 4 3-3 6 5"/>'];

  var DESIGN = ['social-media-posts', 'posters-flyers', 'web-banners']; // these show a PSD button on every project

  // the button opens the project's own PSD link; without one the visitor asks for the file on WhatsApp
  function psd(p) {
    if (p.file) {
      var ext = (/assets\/uploads\/.*\.(\w+)$/.exec(p.file) || [])[1], what = ext ? ext.toUpperCase() : p.design ? 'PSD' : 'File';
      return { href: p.file, label: 'Download ' + what, tip: 'Download the ' + (ext || p.design ? what + ' file' : 'file'), save: !!ext };
    }
    var chat = p.design && document.querySelector('#contact a[href*="wa.link/"], #contact a[href*="wa.me/"], a.social-icon.whatsapp');
    if (!chat) return null;
    var text = /wa\.me\//.test(chat.href) && chat.href.indexOf('?') < 0 ? '?text=' + encodeURIComponent('Hi, I would like the PSD file of "' + p.title + '".') : '';
    return { href: chat.href + text, label: 'Get PSD', tip: 'Ask for this PSD on WhatsApp' };
  }
  function esc(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function all(s, r) { return Array.prototype.slice.call(r.querySelectorAll(s)); }
  function slug(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x'; } // as in cms.js
  function text(c, s) { var e = c.querySelector(s); return e ? e.textContent.trim() : ''; }

  var cats = [], c = 0, k = 0, busy = false, queued = null, visible = false, timer = 0, sign = '', opts = {}, el = null;

  /* ---------- data ---------- */
  function read(sec, from) { // from: the cards may wait outside the page
    var by = {}, list = [];
    all('.project-card', from).forEach(function (card) {
      var img = card.querySelector('img.project-image'), key = card.getAttribute('data-category') || '', a = card.querySelector('.project-link');
      if (!img || !key) return;
      if (!by[key]) { // look and order can be set in the admin (content.cats)
        var at = 99, own = {}; (opts.cats || []).forEach(function (x, i) { if (slug(x.name) === key) { at = i; own = x; } });
        var l = LOOK[own.from || key] || OTHER, hue = /^#[0-9a-f]{6}$/i.test(own.color || '') && own.color !== l[0] ? own.color : '';
        by[key] = { key: key, at: at, from: own.from || key, name: text(card, '.project-category') || key, color: hue || l[0], tint: hue ? 'color-mix(in srgb,' + hue + ' 50%,#fff)' : l[1], icon: /^[\w./:%-]+$/.test(own.icon || '') ? own.icon : l[2], items: [] }; list.push(by[key]);
      }
      var small = img.getAttribute('src'), full = img.getAttribute('data-full') || small, href = a && a.getAttribute('href') || '';
      var p = { title: text(card, '.project-title'), desc: text(card, '.project-description'), small: small, full: full, href: href, label: a ? a.textContent.trim() : '', i: +(card.getAttribute('data-i') || -1), file: card.getAttribute('data-file') || '' };
      if (!/^(https?:|blob:|\/|assets\/)/.test(p.file)) p.file = '';
      p.design = DESIGN.indexOf(by[key].from) > -1;
      p.live = /^https?:/.test(href);
      p.kind = /\.(mp4|webm)(\?|$)/i.test(full) ? 'video' : p.live ? 'site' : 'shot';
      // long screenshots have a light copy made for the page; other pictures are used as they are
      p.page = p.kind === 'video' ? small : /\/projects\/full\//.test(full) ? full.replace('/full/', '/pages/').replace(/\.\w+$/, '.webp') : full;
      by[key].items.push(p);
    });
    var order = all('.filter-tab', sec).map(function (t) { return t.getAttribute('data-filter'); });
    function place(C) { return C.key === FIRST ? -1 : order.indexOf(C.key); }
    return list.sort(function (x, y) { return x.at - y.at || place(x) - place(y); });
  }

  /* ---------- pages ---------- */
  function icon(C) { return /^</.test(C.icon) ? line(C.icon) : '<img alt="" src="' + esc(/\//.test(C.icon) ? opts.url(C.icon) : opts.base + 'assets/icons/' + C.icon) + '">'; }
  function pic(p, alt) { return '<img alt="' + esc(alt) + '" src="' + esc(p.page) + '" data-small="' + esc(p.small) + '"' + (el && el.box.classList.contains('is-far') ? ' loading="lazy"' : '') + ' decoding="async" draggable="false">'; }
  // the small picture is already loaded, so it shows until the sharp one arrives
  function under(p) { var u = p.small; try { u = encodeURI(decodeURI(u)); } catch (e) { /* keep as is */ } return ' style="background-image:url(&quot;' + esc(u) + '&quot;)"'; }
  function left(c, k) {
    var C = cats[c], p = C.items[k], n = C.items.length, fan = '', f = psd(p);
    for (var i = 1; i < 4 && i < n; i++) {
      var j = (k + i) % n, q = C.items[j];
      fan += '<button type="button" class="is-' + q.kind + '" data-go="' + j + '" title="' + esc(q.title) + '" aria-label="Show ' + esc(q.title) + '"' + under(q) + '>' + pic(q, '').replace(/ loading="lazy"|$/, '').replace('<img', '<img loading="lazy"') + '</button>';
    }
    return '<div class="pb-page pb-l" style="--c:' + C.color + '"><div class="pb-text"><div class="pb-kind"><span class="pb-ic">' + icon(C) + '</span>' + esc(C.name) + '<b>' + (k + 1) + ' / ' + n + '</b></div>' +
      '<div class="pb-fan"><div>' + fan + '</div></div><h3 class="pb-title">' + esc(p.title) + '</h3><p>' + esc(p.desc) + '</p>' +
      '<div class="pb-acts">' + (p.live ? '<a class="pb-btn" href="' + esc(p.href) + '" target="_blank" rel="noopener">' + esc(p.label || 'View Live') + ' ' + UP + '</a>'
        : '<button type="button" class="pb-btn" data-open>' + (p.kind === 'video' ? 'Watch with sound ' + PLAY : 'See full image ' + WIDE) + '</button>') +
      (f ? '<a class="pb-btn is-file" href="' + esc(f.href) + '" title="' + f.tip + '"' + (f.save ? ' download' : ' target="_blank" rel="noopener"') + '>' + f.label + ' ' + DOWN + '</a>' : '') + '</div></div></div>';
  }
  function right(c, k, on) {
    var C = cats[c], p = C.items[k], film = on && p.kind === 'video' && !still && !saveData;
    return '<div class="pb-page pb-r" style="--c:' + C.color + '"><div class="pb-shot is-' + p.kind + '"' + (p.kind === 'site' ? under(p) : '') + '>' + (p.kind === 'video' ? '<img class="pb-back" alt="" src="' + esc(p.small) + '">' : '') + pic(p, p.title) +
      (film ? '<video src="' + esc(p.full) + '" poster="' + esc(p.small) + '" muted loop playsinline preload="metadata"></video>' : '') +
      '<button type="button" data-open aria-label="See ' + esc(p.title) + ' in full"><span>' + WIDE + (p.kind === 'video' ? 'Full video' : 'Full image') + '</span></button></div></div>';
  }
  function settle() { // the page at rest: the screenshot scrolls, the video plays
    el.book.innerHTML = left(c, k) + right(c, k, true);
    var shot = el.book.querySelector('.pb-shot'), img = shot.querySelector('img:not(.pb-back)');
    function roll() { var r = img.naturalHeight / img.naturalWidth; if (r > 1.3 && !still) { shot.style.setProperty('--d', Math.max(7, r * 7) + 's'); shot.classList.add('is-rolling'); } }
    if (shot.classList.contains('is-site')) { if (img.complete && img.naturalWidth) roll(); else img.addEventListener('load', roll); }
    film();
    var after = cats[c].items[(k + 1) % cats[c].items.length]; if (visible) new Image().src = after.page;
  }
  function film() {
    var v = el.book.querySelector('video'); if (!v) return;
    if (visible) { v.muted = true; var t = v.play(); if (t && t.catch) t.catch(function () {}); } else v.pause();
  }

  /* ---------- tabs and strip ---------- */
  function strip() {
    el.strip.innerHTML = cats[c].items.map(function (p, i) { return '<button type="button" data-go="' + i + '" title="' + esc(p.title) + '" aria-label="' + esc(p.title) + '"><img alt="" loading="lazy" decoding="async" src="' + esc(p.small) + '"></button>'; }).join('');
    el.strip.scrollLeft = 0;
  }
  function centre(box, item) { if (item && box.scrollWidth > box.clientWidth + 2) box.scrollTo({ left: item.offsetLeft - (box.clientWidth - item.offsetWidth) / 2, behavior: still ? 'auto' : 'smooth' }); }
  function mark() {
    all('button', el.tabs).forEach(function (b, i) { b.classList.toggle('is-on', i === c); b.setAttribute('aria-pressed', i === c); });
    all('button', el.strip).forEach(function (b, i) { b.classList.toggle('is-on', i === k); });
    centre(el.tabs, el.tabs.children[c]); centre(el.strip, el.strip.children[k]);
  }

  /* ---------- turning pages ---------- */
  function go(c2, k2, dir) {
    if (busy) { queued = [c2, k2, dir]; return; }
    if (c2 === c && k2 === k) return;
    var oc = c, ok = k; c = c2; k = k2;
    if (oc !== c) strip();
    mark();
    if (still) { settle(); return; }
    busy = true;
    var turn = dir > 0 ? 'pb-leaf' : 'pb-leaf is-back';
    el.book.innerHTML = dir > 0 ? left(oc, ok) + right(c, k) + '<div class="' + turn + '">' + right(oc, ok) + left(c, k) + '</div>'
      : left(c, k) + right(oc, ok) + '<div class="' + turn + '">' + right(c, k) + left(oc, ok) + '</div>';
    var ended = false;
    function end() { if (ended) return; ended = true; busy = false; settle(); if (queued) { var q = queued; queued = null; go(q[0], q[1], q[2]); } }
    el.book.querySelector('.pb-leaf').addEventListener('animationend', function (e) { if (e.target === this) end(); });
    setTimeout(end, 1500);
  }
  function step(d) {
    var a = queued ? queued[0] : c, b = (queued ? queued[1] : k) + d, m = cats.length;
    if (b >= cats[a].items.length) go((a + 1) % m, 0, 1);
    else if (b < 0) { a = (a - 1 + m) % m; go(a, cats[a].items.length - 1, -1); }
    else go(a, b, d);
  }
  function stop() { clearInterval(timer); }
  function run() { stop(); if (!still && visible && !opts.edit) timer = setInterval(function () { if (!document.hidden && !document.querySelector('.cms-lb')) step(1); }, 7000); }

  /* ---------- the whole picture: full-length website, report or video, with zoom ---------- */
  function view(at) {
    var list = cats[c].items, i = at, from = document.activeElement, box = document.createElement('div'), live = true;
    box.className = 'cms-lb pb-view'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
    box.style.setProperty('--c', cats[c].color);
    box.innerHTML = '<div class="pb-view-top"><div><b></b><i></i></div><a class="pb-btn" target="_blank" rel="noopener"></a><button type="button" class="pb-arrow" data-x aria-label="Close">' + CROSS + '</button></div><div class="cms-lb-scroll" tabindex="0"></div>' +
      '<div class="pb-view-nav"><button type="button" class="pb-arrow" data-by="-1" aria-label="Previous project">' + PREV + '</button><button type="button" class="pb-zoom"></button><button type="button" class="pb-arrow" data-by="1" aria-label="Next project">' + NEXT + '</button></div>';
    var pane = box.querySelector('.cms-lb-scroll'), zoom = box.querySelector('.pb-zoom'), link = box.querySelector('.pb-btn');
    function show() {
      var p = list[i];
      box.setAttribute('aria-label', p.title); box.querySelector('b').textContent = p.title; box.querySelector('i').textContent = cats[c].name + ' \u00b7 ' + (i + 1) + ' / ' + list.length;
      var f = psd(p); link.hidden = !p.live && !f; link.title = f && !p.live ? f.tip : ''; if (f && !p.live) { link.href = f.href; link.innerHTML = f.label + ' ' + DOWN; } link.toggleAttribute('download', !!(f && f.save && !p.live)); if (p.live) { link.href = p.href; link.innerHTML = esc(p.label || 'View Live') + ' ' + UP; }
      zoom.hidden = p.kind === 'video'; size(false);
      if (p.kind === 'video') pane.innerHTML = '<video src="' + esc(p.full) + '" poster="' + esc(p.small) + '" controls autoplay playsinline></video>';
      else {
        pane.innerHTML = '<img alt="' + esc(p.title) + '" src="' + esc(p.page) + '">';
        var img = pane.firstChild, big = new Image();
        var fit = function () { if (img.naturalWidth) img.style.maxWidth = Math.min(1200, img.naturalWidth * 1.6) + 'px'; };
        img.onload = fit; img.onerror = function () { img.onerror = null; img.src = p.small; };
        if (p.full !== p.page) { big.onload = function () { if (list[i] === p) img.src = p.full; }; big.src = p.full; }
      }
      pane.scrollTop = pane.scrollLeft = 0;
    }
    function size(on, x, y) { // x, y: the tapped point stays under the finger
      var img = pane.querySelector('img'), a = img && img.getBoundingClientRect();
      box.classList.toggle('is-zoomed', on); zoom.textContent = on ? 'Fit to screen' : 'Zoom in';
      if (img && a.width && x !== undefined) { var b = img.getBoundingClientRect(), f = b.width / a.width; pane.scrollLeft += b.left + (x - a.left) * f - x; pane.scrollTop += b.top + (y - a.top) * f - y; }
    }
    function by(d) { i = (i + d + list.length) % list.length; show(); }
    function shut() {
      if (!live) return; live = false;
      box.remove(); document.body.style.overflow = ''; document.removeEventListener('keydown', keys); window.removeEventListener('popstate', shut);
      if (history.state && history.state.pbView) history.back();
      if (i !== k) go(c, i, i > k ? 1 : -1);
      if (from && from.isConnected) from.focus({ preventScroll: true });
      stop();
    }
    function keys(e) { if (e.key === 'Escape') shut(); else if (e.key === 'ArrowRight') by(1); else if (e.key === 'ArrowLeft') by(-1); }
    box.addEventListener('click', function (e) {
      var b = e.target.closest('[data-by]');
      if (b) by(+b.getAttribute('data-by'));
      else if (e.target.closest('.pb-zoom')) { var v = pane.getBoundingClientRect(); size(!box.classList.contains('is-zoomed'), v.left + v.width / 2, v.top + v.height / 3); }
      else if (e.target.tagName === 'IMG') size(!box.classList.contains('is-zoomed'), e.clientX, e.clientY);
      else if (e.target.closest('[data-x]') || e.target === pane) shut();
    });
    document.addEventListener('keydown', keys);
    history.pushState({ pbView: 1 }, ''); window.addEventListener('popstate', shut); // the phone's Back button closes the picture
    document.body.style.overflow = 'hidden'; document.body.appendChild(box); show(); pane.focus({ preventScroll: true });
  }

  /* ---------- build once ---------- */
  function build(sec) {
    var box = document.createElement('div');
    box.className = 'pb';
    box.innerHTML = '<div class="pb-main"><div class="pb-book"></div><div class="pb-tabs" role="group" aria-label="Project categories"></div></div>' +
      '<div class="pb-bar"><button type="button" class="pb-arrow" aria-label="Previous project">' + PREV + '</button><div class="pb-strip" role="group" aria-label="Projects in this category"></div><button type="button" class="pb-arrow" aria-label="Next project">' + NEXT + '</button></div>';
    var tabs = sec.querySelector('.filter-tabs'); tabs.parentNode.insertBefore(box, tabs);
    var arrows = all('.pb-arrow', box);
    el = { box: box, book: box.querySelector('.pb-book'), tabs: box.querySelector('.pb-tabs'), strip: box.querySelector('.pb-strip') };
    arrows[0].addEventListener('click', function () { step(-1); }); arrows[1].addEventListener('click', function () { step(1); });
    el.tabs.addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) { var i = all('button', el.tabs).indexOf(b); go(i, 0, i > c ? 1 : -1); } });
    function jump(e) { var b = e.target.closest('[data-go]'); if (!b) return false; var i = +b.getAttribute('data-go'); go(c, i, i > k ? 1 : -1); return true; }
    el.strip.addEventListener('click', jump);
    el.book.addEventListener('click', function (e) {
      if (jump(e) || busy || !e.target.closest('[data-open]')) return;
      view(k);
    });
    // a project added in the admin may have no light copy: fall back to its own picture
    el.book.addEventListener('error', function (e) { var i = e.target, s = i.tagName === 'IMG' && i.getAttribute('data-small'); if (s) { i.removeAttribute('data-small'); i.src = s; } }, true);
    var x0 = null, y0 = 0;
    el.book.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    el.book.addEventListener('touchend', function (e) {
      if (x0 === null) return;
      var dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
    }, { passive: true });
    box.addEventListener('mouseenter', stop); box.addEventListener('mouseleave', run); box.addEventListener('focusin', stop); box.addEventListener('touchstart', stop, { passive: true });
    new IntersectionObserver(function (e) { visible = e[e.length - 1].isIntersecting; film(); run(); }, { threshold: 0.3 }).observe(el.book);
    // its pictures wait until the visitor comes closer
    if (!opts.edit) {
      box.classList.add('is-far');
      var near = new IntersectionObserver(function (e) { if (e[e.length - 1].isIntersecting) { near.disconnect(); box.classList.remove('is-far'); all('.pb-book img', box).forEach(function (i) { i.loading = 'eager'; }); } }, { rootMargin: '1500px 0px' });
      near.observe(box);
    }
    sec.classList.add('has-book');
    // the page just changed height: a visitor who came in on a link such as #contact stays at that section
    var aim = location.hash.length > 1 && document.getElementById(location.hash.slice(1));
    if (aim && !opts.edit) requestAnimationFrame(function () { aim.scrollIntoView({ behavior: 'instant', block: 'start' }); });
  }

  window.PortfolioBook = {
    place: function (o) {
      var sec = document.getElementById('portfolio');
      if (!sec || !sec.querySelector('.filter-tabs') || !('IntersectionObserver' in window)) return;
      opts = o;
      var list = read(sec, o.from || sec), now = JSON.stringify(list), was = cats[c] && [cats[c].key, k];
      if (!list.length) { sec.classList.remove('has-book'); return; }
      if (now === sign) return;
      sign = now; cats = list; c = 0; k = 0; busy = false; queued = null;
      if (was && o.edit) cats.forEach(function (C, i) { if (C.key === was[0]) { c = i; k = Math.min(was[1], C.items.length - 1); } }); // stay on the page being edited
      if (!el) build(sec); else sec.classList.add('has-book');
      el.tabs.innerHTML = cats.map(function (C) { return '<button type="button" style="--c:' + C.color + ';--l:' + C.tint + '"><span class="pb-ti">' + icon(C) + '</span>' + esc(C.name) + '<i>' + C.items.length + '</i></button>'; }).join('');
      strip(); mark(); settle();
    },
    cats: function () { return cats.map(function (C) { return { key: C.key, from: C.from, name: C.name, color: C.color, icon: /^</.test(C.icon) ? '' : C.icon, n: C.items.length }; }); },
    now: function () { return cats[c] ? cats[c].items[k].i : -1; },
    show: function (i, scroll) {
      cats.forEach(function (C, a) { C.items.forEach(function (p, b) { if (p.i === i && (a !== c || b !== k)) { busy = false; queued = null; c = a; k = b; strip(); mark(); settle(); } }); });
      if (scroll && el) el.box.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };
})();
