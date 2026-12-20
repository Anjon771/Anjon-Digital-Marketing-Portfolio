/* Theme -> CSS. Used by the server (/api/theme.css) and by the live editor preview.
   Works in Node (CommonJS) and in the browser (window.CMS_themeCss). */
(function (root) {
  var FONTS = ['Poppins', 'Inter', 'Montserrat', 'Playfair Display', 'DM Sans', 'Space Grotesk', 'Sora',
    'Manrope', 'Outfit', 'Plus Jakarta Sans', 'Lora', 'Roboto', 'Open Sans', 'Hind Siliguri', 'Noto Sans Bengali'];
  var HEX = /^#[0-9a-fA-F]{6}$/;

  function hex(v) { return typeof v === 'string' && HEX.test(v) ? v : ''; }
  function rgb(h) { return parseInt(h.slice(1, 3), 16) + ', ' + parseInt(h.slice(3, 5), 16) + ', ' + parseInt(h.slice(5, 7), 16); }
  function font(v) { return FONTS.indexOf(v) > -1 ? v : ''; }
  function num(v, min, max, d) { v = Number(v); return isFinite(v) ? Math.min(max, Math.max(min, v)) : d; }

  function themeCss(t, custom) {
    t = t || {};
    var o = [], v = [];
    var a = hex(t.accent), b = hex(t.accent2);
    var imports = [];
    var hf = font(t.headingFont), bf = font(t.bodyFont);
    [hf, bf].forEach(function (f) {
      if (f && imports.indexOf(f) < 0) imports.push(f);
    });
    imports.forEach(function (f) {
      o.push("@import url('https://fonts.googleapis.com/css2?family=" + f.replace(/ /g, '+') + ":wght@300;400;500;600;700;800&display=swap');");
    });
    if (a) {
      v.push('--accent-purple:' + a, '--accent-rgb:' + rgb(a), '--text-accent:' + a,
        '--accent-glow:rgba(' + rgb(a) + ',.3)', '--accent-glow-strong:rgba(' + rgb(a) + ',.5)', '--border-color-hover:rgba(' + rgb(a) + ',.3)');
    }
    if (b) v.push('--accent-blue:' + b, '--accent2-rgb:' + rgb(b));
    if (a || b) {
      var A = a || '#7C5CFC', B = b || '#4C6FFF';
      v.push('--accent-gradient:linear-gradient(135deg,' + A + ' 0%,' + B + ' 100%)',
        '--accent-gradient-hover:linear-gradient(135deg,' + A + ' 0%,' + B + ' 100%)');
    }
    if (hex(t.bg)) v.push('--bg-primary:' + t.bg);
    if (hex(t.bg2)) v.push('--bg-secondary:' + t.bg2);
    if (hex(t.text)) v.push('--text-primary:' + t.text);
    if (hex(t.muted)) v.push('--text-secondary:' + t.muted);
    if (hf) v.push("--font-heading:'" + hf + "',sans-serif");
    if (bf) v.push("--font-body:'" + bf + "',sans-serif");
    if (t.radius === 'sharp') v.push('--radius-sm:2px', '--radius-md:4px', '--radius-lg:6px', '--radius-xl:8px');
    if (t.radius === 'round') v.push('--radius-sm:12px', '--radius-md:18px', '--radius-lg:26px', '--radius-xl:36px');
    if (v.length) o.push(':root{' + v.join(';') + '}');
    if (hex(t.bg)) o.push('body:not(.light-mode){background:' + t.bg + '}');

    // Buttons
    var shape = { rounded: '12px', square: '3px', pill: '9999px' }[t.btnShape];
    if (shape) o.push('.btn{border-radius:' + shape + '}');
    var bc = hex(t.btnColor), bt = hex(t.btnText);
    if (t.btnStyle === 'solid' || (bc && t.btnStyle !== 'outline')) {
      o.push('.btn-primary{background:' + (bc || 'var(--accent-purple)') + ';box-shadow:none' + (bt ? ';color:' + bt : '') + '}');
      o.push('.btn-primary::before{display:none}');
    } else if (t.btnStyle === 'outline') {
      o.push('.btn-primary{background:transparent;box-shadow:none;border:2px solid ' + (bc || 'var(--accent-purple)') + ';color:' + (bt || bc || 'var(--accent-purple)') + '}');
      o.push('.btn-primary::before{display:none}');
    } else if (bt) o.push('.btn-primary{color:' + bt + '}');
    var he = t.btnHover || 'lift';
    if (he === 'none') o.push('.btn:hover{transform:none!important}');
    if (he === 'grow') o.push('.btn:hover{transform:scale(1.07)!important}');
    if (he === 'glow') o.push('.btn:hover{transform:none!important;box-shadow:0 0 28px rgba(var(--accent-rgb),.7)!important}');

    // Reveal animation
    var rv = t.reveal || 'fade-up';
    var tr = { 'fade-up': 'translateY(30px)', fade: 'none', zoom: 'scale(.9)', 'slide-left': 'translateX(-50px)', 'slide-right': 'translateX(50px)', flip: 'perspective(800px) rotateX(18deg) translateY(20px)' }[rv];
    if (rv === 'none') o.push('.reveal{opacity:1!important;transform:none!important;transition:none!important}');
    else if (tr && rv !== 'fade-up') o.push('.reveal:not(.in-view){transform:' + tr + '}');
    var sp = num(t.speed, 200, 2500, 0);
    if (sp) o.push('.reveal{transition-duration:' + sp + 'ms}');

    // Card hover
    var ch = t.cardHover || 'lift';
    var cards = '.service-card:hover,.project-card:hover,.stat-card:hover,.cms-card:hover';
    if (ch === 'none') o.push(cards + '{transform:none!important}');
    if (ch === 'zoom') o.push(cards + '{transform:scale(1.03)!important}');
    if (ch === 'glow') o.push(cards + '{transform:none!important;box-shadow:0 0 34px rgba(var(--accent-rgb),.35)!important}');
    if (t.floatCard === false) o.push('.floating-card,.hero-photo-blob{animation:none!important}');
    if (t.noShimmer) o.push('*{animation-iteration-count:1!important}');
    if (t.smooth === false) o.push('html{scroll-behavior:auto!important}');

    if (custom) o.push(String(custom).replace(/<\/style/gi, ''));
    return o.join('\n');
  }

  var api = { themeCss: themeCss, FONTS: FONTS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CMS_theme = api;
})(typeof window !== 'undefined' ? window : globalThis);
