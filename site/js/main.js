/* ============================================================
   MAIN.JS — Portfolio Website Interactive Functionality
   ============================================================ */

document.addEventListener('DOMContentLoaded', () => {
  // Check for reduced motion preference
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ==========================================================
     1. STICKY HEADER — background solidifies on scroll
     ========================================================== */
  const header = document.getElementById('header');
  let lastScrollY = 0;

  function handleHeaderScroll() {
    const scrollY = window.scrollY;
    if (scrollY > 50) {
      header.classList.add('scrolled');
    } else {
      header.classList.remove('scrolled');
    }
    lastScrollY = scrollY;
  }

  handleHeaderScroll(); // Initial check

  /* ==========================================================
     2. MOBILE MENU — hamburger toggle
     ========================================================== */
  const hamburger = document.getElementById('hamburger');
  const mobileMenu = document.getElementById('mobile-menu');

  function toggleMobileMenu() {
    const isOpen = mobileMenu.classList.contains('open');
    hamburger.classList.toggle('active');
    mobileMenu.classList.toggle('open');
    hamburger.setAttribute('aria-expanded', !isOpen);
    document.body.style.overflow = isOpen ? '' : 'hidden';
  }

  hamburger.addEventListener('click', toggleMobileMenu);

  mobileMenu.addEventListener('click', (e) => {
    if (e.target.closest('.nav-link, .btn') && mobileMenu.classList.contains('open')) toggleMobileMenu();
  });

  // Close on Escape key
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && mobileMenu.classList.contains('open')) {
      toggleMobileMenu();
    }
  });

  /* ==========================================================
     2b. THEME TOGGLE — dark / light mode switch
     ========================================================== */
  const themeToggle = document.getElementById('theme-toggle');
  const THEME_STORAGE_KEY = 'anjon-theme';

  function applyTheme(theme) {
    document.body.classList.toggle('light-mode', theme === 'light');
  }

  const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
  if (savedTheme) {
    applyTheme(savedTheme);
  } else if (window.matchMedia('(prefers-color-scheme: light)').matches) {
    applyTheme('light');
  }

  if (themeToggle) {
    themeToggle.addEventListener('click', () => {
      const isLight = document.body.classList.toggle('light-mode');
      localStorage.setItem(THEME_STORAGE_KEY, isLight ? 'light' : 'dark');
    });
  }

  /* ==========================================================
     3. SMOOTH SCROLLING — anchor links
     ========================================================== */
  document.addEventListener('click', function (e) {
    const anchor = e.target.closest ? e.target.closest('a[href^="#"]') : null;
    if (!anchor) return;
    const targetId = anchor.getAttribute('href');
    if (!targetId || targetId === '#') return;
    let targetElement = null;
    try { targetElement = document.querySelector(targetId); } catch (err) { return; }
    if (targetElement) {
      e.preventDefault();
      goToSection(targetElement, prefersReducedMotion ? 'auto' : 'smooth');
    }
  });

  // Glide to a section. The target is measured again on every frame, so the page still
  // lands on the right section if images or fonts move the layout on the way (this is why
  // the browser's own smooth scroll is not used). Afterwards the position is checked for a
  // few seconds, until the visitor scrolls. Input during the glide (it lasts about a second)
  // is ignored, so a wheel or finger still rolling to a stop cannot leave it halfway.
  let stopSettling = null;
  let revealObserver = null, heldSection = null;

  // Soft wheel scrolling with a mouse or touchpad. Phones keep their own scrolling.
  let wheelScroll = null;
  const inEditor = window.parent !== window;
  const softWheel = () => {
    wheelScroll = new Lenis({
      autoRaf: true,
      lerp: 0.09,
      prevent: node => !!(node.closest && node.closest('.cms-lb, .mobile-menu, textarea'))
    });
    // Page Down, arrows, Home and End use the browser's scrolling: let go of the wheel's target first.
    window.addEventListener('keydown', () => {
      if (wheelScroll.isStopped) return;
      wheelScroll.stop();
      wheelScroll.start();
    }, true);
  };
  if (!prefersReducedMotion && !inEditor && matchMedia('(hover: hover) and (pointer: fine)').matches) {
    const own = document.querySelector('script[src*="/main.js"]').src; // phones never download it
    const lenis = Object.assign(document.createElement('script'), { src: own.replace('main.js', 'vendor/lenis.min.js'), onload: softWheel });
    document.head.appendChild(lenis);
  }

  function goToSection(target, behavior) {
    if (stopSettling) stopSettling();
    const wanted = () => Math.min(
      target.getBoundingClientRect().top + window.scrollY - (header ? header.offsetHeight : 0),
      document.documentElement.scrollHeight - window.innerHeight
    );
    const jump = y => window.scrollTo({ top: y, behavior: 'instant' });
    const events = ['wheel', 'touchmove', 'keydown', 'mousedown'];
    let frame = 0, timer = 0, finish = 0;
    // Hold the section's own entrance until the page is nearly there, so it is seen.
    const release = () => {
      if (heldSection !== target) return;
      heldSection = null;
      target.querySelectorAll('.reveal').forEach(el => { revealObserver.unobserve(el); revealObserver.observe(el); });
    };

    const settle = () => {
      if (wheelScroll) wheelScroll.start();
      cancelAnimationFrame(frame);
      clearTimeout(finish);
      release();
      events.forEach(name => window.addEventListener(name, stopSettling, { passive: true }));
      const started = performance.now();
      let lastY = window.scrollY;
      timer = setInterval(() => {
        const still = Math.abs(window.scrollY - lastY) < 1;
        if (still && Math.abs(wanted() - lastY) > 3) jump(wanted());
        lastY = window.scrollY;
        if (performance.now() - started > 3000) stopSettling();
      }, 100);
    };
    stopSettling = () => {
      cancelAnimationFrame(frame);
      clearInterval(timer);
      clearTimeout(finish);
      release();
      if (wheelScroll) wheelScroll.start();
      events.forEach(name => window.removeEventListener(name, stopSettling));
      stopSettling = null;
    };

    if (wheelScroll) wheelScroll.stop(); // one thing moves the page at a time
    const from = window.scrollY;
    if (behavior === 'instant' || behavior === 'auto') { jump(wanted()); settle(); return; }

    const screens = Math.abs(wanted() - from) / window.innerHeight;
    if (revealObserver && screens > 0.6) {
      heldSection = target;
      target.querySelectorAll('.reveal').forEach(el => el.classList.remove('in-view'));
    }
    const duration = Math.min(1500, 850 + screens * 90);
    const ease = t => t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2;
    const began = performance.now();
    const step = now => {
      const t = Math.min(1, Math.max(0, now - began) / duration);
      jump(from + (wanted() - from) * ease(t));
      if (t > 0.72) release();
      if (t < 1) frame = requestAnimationFrame(step); else settle();
    };
    frame = requestAnimationFrame(step);
    // If the browser is not drawing frames, still arrive.
    finish = setTimeout(() => { jump(wanted()); settle(); }, duration + 300);
  }

  // Page opened with a section in the address, e.g. /#contact
  if (location.hash.length > 1) {
    const hashTarget = document.getElementById(location.hash.slice(1));
    if (hashTarget) goToSection(hashTarget, 'instant');
  }

  /* ==========================================================
     4. SCROLL SPY — active nav link based on visible section
     ========================================================== */
  const sections = document.querySelectorAll('section[id]');
  const navLinks = document.querySelectorAll('.nav-list .nav-link');

  function updateActiveNavLink() {
    const scrollPosition = window.scrollY + header.offsetHeight + 100;
    let currentSectionId = null;

    sections.forEach(section => {
      const sectionTop = section.offsetTop;
      const sectionHeight = section.offsetHeight;

      if (scrollPosition >= sectionTop && scrollPosition < sectionTop + sectionHeight) {
        currentSectionId = section.getAttribute('id');
      }
    });

    // Only update the active link if the current section actually has a
    // matching nav item (e.g. "testimonials" doesn't have one) — otherwise
    // leave the previous active link highlighted instead of clearing all of them.
    if (currentSectionId) {
      const hasMatchingLink = Array.from(navLinks).some(
        link => link.getAttribute('href') === `#${currentSectionId}`
      );

      if (hasMatchingLink) {
        navLinks.forEach(link => {
          link.classList.toggle('active', link.getAttribute('href') === `#${currentSectionId}`);
        });
      }
    }
  }

  // Once per frame at most: reading positions more often makes phones lay the page out again
  let scrollFrame = 0;
  window.addEventListener('scroll', () => {
    if (!scrollFrame) scrollFrame = requestAnimationFrame(() => {
      scrollFrame = 0;
      handleHeaderScroll();
      updateActiveNavLink();
    });
  }, { passive: true });

  // Animations run only in the sections near the screen, which spares a phone's processor and battery
  const awayObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => entry.target.classList.toggle('is-away', !entry.isIntersecting));
  }, { rootMargin: '150px 0px' });
  sections.forEach(section => awayObserver.observe(section));

  /* ==========================================================
     5. SCROLL REVEAL ANIMATIONS — fade-up on scroll
     ========================================================== */
  const revealElements = document.querySelectorAll('.reveal');

  if (!prefersReducedMotion) {
    revealObserver = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (heldSection && heldSection.contains(entry.target)) return;
        if (entry.intersectionRatio >= 0.1) {
          entry.target.classList.add('in-view');
        } else if (entry.boundingClientRect.top > window.innerHeight) {
          entry.target.classList.remove('in-view'); // back below the screen: play again next time
        }
      });
    }, {
      threshold: [0, 0.1]
    });

    revealElements.forEach(el => revealObserver.observe(el));
  } else {
    // If reduced motion, show everything immediately
    revealElements.forEach(el => el.classList.add('in-view'));
  }

  /* ==========================================================
     6. STAT COUNTERS — count-up animation
     ========================================================== */
  let statsAnimated = false;

  function animateCounters() {
    if (statsAnimated) return;
    statsAnimated = true;

    document.querySelectorAll('.stat-number[data-target]').forEach(stat => {
      const rawTarget = stat.getAttribute('data-target');
      const target = parseFloat(rawTarget);
      const decimals = rawTarget.includes('.') ? rawTarget.split('.')[1].length : 0;
      const suffix = stat.getAttribute('data-suffix') ?? '+';
      const duration = 2000; // 2 seconds
      const step = target / (duration / 16); // 60fps
      const last = target.toFixed(decimals).replace(/\B(?=(\d{3})+$)/g, target >= 10000 && !decimals ? ',' : '') + suffix;

      let current = 0;

      if (prefersReducedMotion) {
        stat.textContent = last;
        return;
      }

      function updateCounter() {
        if (stat.getAttribute('data-target') !== rawTarget) return; // changed from the admin meanwhile
        current += step;
        if (current < target) {
          stat.textContent = current.toFixed(decimals);
          requestAnimationFrame(updateCounter);
        } else {
          stat.textContent = last;
        }
      }

      updateCounter();
    });
  }

  // Observe the stats section
  const statsGrid = document.querySelector('.stats-grid');
  if (statsGrid) {
    const statsObserver = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          animateCounters();
          statsObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.3 });

    statsObserver.observe(statsGrid);
  }

  /* ==========================================================
     8. PORTFOLIO FILTER — category tabs
     ========================================================== */
  const filterBar = document.querySelector('.filter-tabs');

  if (filterBar) filterBar.addEventListener('click', (e) => {
    const tab = e.target.closest('.filter-tab');
    if (!tab) return;
    const filterTabs = filterBar.querySelectorAll('.filter-tab');
    const projectCards = document.querySelectorAll('.project-card');
    filterTabs.forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    const filter = tab.getAttribute('data-filter');
    projectCards.forEach(card => {
      const category = card.getAttribute('data-category');
      if (filter === 'all' || category === filter) {
        card.classList.remove('hidden');
        card.style.opacity = '0';
        card.style.transform = 'translateY(20px)';
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            card.style.transition = 'opacity 0.4s ease, transform 0.4s ease';
            card.style.opacity = '1';
            card.style.transform = 'translateY(0)';
          });
        });
      } else {
        card.classList.add('hidden');
      }
    });
  });

  /* ==========================================================
     SERVICES — turn the dial to the chosen service
     ========================================================== */
  const dial = document.querySelector('.sv');
  let services = dial ? Array.from(dial.querySelectorAll('.sv-panel')) : [];
  let openService = 0;
  const turnDial = n => {
    const count = services.length, half = Math.floor(count / 2); // 7 services: stops -3 to 3
    openService = n;
    dial.setAttribute('data-open', (services[n].className.match(/sv-(\d)/) || [0, n + 1])[1]); // the colour
    services.forEach((p, i) => {
      const tab = p.querySelector('.sv-tab');
      const from = Number(p.style.getPropertyValue('--d'));
      const to = ((i - n + half + count) % count) - half; // stops away from the pointer
      p.classList.toggle('is-jump', Math.abs(to - from) > 3); // goes round the hidden side
      p.classList.toggle('is-open', i === n);
      p.style.setProperty('--d', to);
      tab.classList.toggle('is-far', Math.abs(to) > 2);
      tab.style.visibility = Math.abs(to) > 3 ? 'hidden' : '';
      tab.setAttribute('aria-expanded', String(i === n));
    });
  };
  const editing = () => document.body.classList.contains('cms-editing');
  if (dial) {
    dial.addEventListener('click', e => {
      const tab = e.target.closest('.sv-tab');
      if (tab && !editing()) turnDial(services.indexOf(tab.closest('.sv-panel')));
    });
    // services added, removed or moved in the admin
    document.addEventListener('cms:lists', () => {
      const now = Array.from(dial.querySelectorAll('.sv-panel'));
      if (!now.length || (now.length === services.length && now.every((p, i) => p === services[i]))) return;
      services = now;
      turnDial(0);
    });
  }
  if (dial) {
    // phones: swipe sideways anywhere on the section to turn the dial
    let start = null;
    dial.addEventListener('touchstart', e => { start = e.touches.length === 1 ? e.touches[0] : null; }, { passive: true });
    dial.addEventListener('touchend', e => {
      if (!start || editing() || !window.matchMedia('(max-width: 767px)').matches) return;
      const dx = e.changedTouches[0].clientX - start.clientX, dy = e.changedTouches[0].clientY - start.clientY;
      start = null;
      if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      turnDial((openService + (dx < 0 ? 1 : services.length - 1)) % services.length);
    }, { passive: true });
  }

  /* ==========================================================
     9. TESTIMONIALS — three stacked cards that take turns in the middle
     ========================================================== */
  const reviews = document.querySelector('.tm');
  if (reviews) {
    const list = reviews.querySelector('.tm-list');
    let items = [...list.children];
    const place = (li) => Number(li.getAttribute('data-p'));

    // Replay the arrow and restart the timer bar
    const restart = () => {
      reviews.classList.remove('go');
      void reviews.offsetWidth;
      reviews.classList.add('go');
    };

    // step 1: all cards move up and the top one comes back at the bottom. step -1: the other way round
    const turn = (step) => {
      items.forEach(li => {
        const from = place(li);
        const n = Math.max(3, items.length); // three places are in sight, further cards wait their turn
        const to = (from - step + n) % n;
        li.classList.remove('tm-hop', 'tm-hopup');
        if (Math.abs(from - to) > 1 && Math.max(from, to) < 3) {
          void li.offsetWidth;
          li.classList.add(step > 0 ? 'tm-hop' : 'tm-hopup');
        }
        li.setAttribute('data-p', to);
      });
      restart();
    };

    list.addEventListener('click', (e) => {
      const li = e.target.closest('.tm-pick') && e.target.closest('li');
      if (li && place(li) !== 1) turn(place(li) === 2 ? 1 : -1);
    });
    list.addEventListener('animationend', (e) => {
      if (e.animationName === 'tm-fill' && items.length > 2) turn(1);
    });
    // reviews added, removed or moved in the admin
    document.addEventListener('cms:lists', () => {
      const now = [...list.children];
      if (now.length === items.length && now.every((li, i) => li === items[i])) return;
      items = now;
      reviews.style.setProperty('--n', Math.min(3, items.length));
      items.forEach((li, i) => li.setAttribute('data-p', items.length > 1 ? (i + 1) % Math.max(3, items.length) : 1));
      watch(); fit(); restart();
    });

    // All cards get the height of the tallest, so longer reviews from the admin panel fit
    const fit = () => {
      list.style.setProperty('--ch', '0px');
      const tallest = Math.max(0, ...items.map(li => li.firstElementChild.offsetHeight));
      list.style.setProperty('--ch', Math.ceil(tallest) + 'px');
    };
    fit();
    let fitWidth = list.offsetWidth;
    window.addEventListener('resize', () => {
      if (list.offsetWidth !== fitWidth) { fitWidth = list.offsetWidth; fit(); }
    });
    if (document.fonts) document.fonts.ready.then(fit);
    const watcher = new MutationObserver(fit);
    const watch = () => { watcher.disconnect(); items.forEach(li => watcher.observe(li.firstElementChild, { childList: true, characterData: true, subtree: true })); };
    watch();

    // Start on first sight, rest while off screen
    new IntersectionObserver((entries) => {
      const seen = entries[0].isIntersecting;
      reviews.classList.toggle('tm-rest', !seen);
      if (seen && !reviews.classList.contains('go')) restart();
    }, { threshold: 0.2 }).observe(reviews);
  }

  /* ==========================================================
     10. CONTACT FORM — validation + submission
     ========================================================== */
  const contactForm = document.getElementById('contact-form');
  const submitBtn = document.getElementById('submit-btn');
  const formMessage = document.getElementById('form-message');
  const successWrapper = document.getElementById('success-wrapper');
  const resetFormBtn = document.getElementById('btn-reset-form');

  if (contactForm) {
    contactForm.addEventListener('submit', function (e) {
      e.preventDefault();
      if (submitBtn.disabled) return; // already on its way

      // Check honeypot
      const honeypot = document.getElementById('hp-website');
      if (honeypot && honeypot.value !== '') {
        // Bot detected, silently ignore
        return;
      }

      // Reset errors
      clearFormErrors();

      // Get values
      const name = document.getElementById('contact-name').value.trim();
      const email = document.getElementById('contact-email').value.trim();
      const message = document.getElementById('contact-message').value.trim();

      let isValid = true;

      // Validate name
      if (!name) {
        showFieldError('contact-name', 'name-error');
        isValid = false;
      }

      // Validate email
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!email || !emailRegex.test(email)) {
        showFieldError('contact-email', 'email-error');
        isValid = false;
      }

      // Validate message
      if (!message || message.length < 10) {
        showFieldError('contact-message', 'message-error');
        isValid = false;
      }

      // The boxes of your own (admin: Contact form)
      const boxes = Array.from(document.querySelectorAll('#contact-boxes [data-label]'));
      boxes.filter(box => box.required && !box.value.trim()).forEach(box => {
        showFieldError(box.id, box.id + '-error');
        isValid = false;
      });

      if (!isValid) return;

      const saved = (window.CMS_PROFILE || {}).formEmail;
      const FORM_EMAIL = emailRegex.test(saved || '') ? saved : 'anjonbarua771@gmail.com';
      const chat = document.querySelector('#contact [data-cms-net="whatsapp"]');
      const services = Array.from(document.querySelectorAll('.project-tag.selected'))
        .map(tag => tag.getAttribute('data-tag'));
      // Their answers go above the message, so every copy (WhatsApp, Telegram, email) carries them
      const extra = boxes.filter(box => box.value.trim())
        .map(box => box.dataset.label + ': ' + box.value.trim() + '\n').join('');
      const payload = {
        name: name,
        email: email,
        subject: document.getElementById('contact-subject').value.trim() || 'New project inquiry',
        budget: (contactForm.querySelector('input[name="budget"]:checked') || {}).value || 'Not specified',
        services: services.join(', ') || 'Not specified',
        message: (extra && extra + '\n') + message,
        _subject: 'New project inquiry from ' + name,
        _template: 'table',
        _captcha: 'false',
        _honey: document.getElementById('hp-website').value
      };

      // WhatsApp opens in a new tab with everything filled in; the visitor presses send there.
      // It has to open right in the click, or the browser blocks it. The email below is a second copy.
      const chatUrl = whatsappUrl(chat ? chat.href : '', '*' + payload.subject + '*\nName: ' + name + '\nEmail: ' + email +
        '\nServices: ' + payload.services + '\nBudget: ' + payload.budget + '\n' + extra + '\n' + message.slice(0, 1500));
      if (chatUrl) {
        const tab = window.open(chatUrl, '_blank');
        if (tab) tab.opener = null;
        showSent(chatUrl);
      }

      // Show loading state (with WhatsApp open, the email goes in the background)
      const sendLabel = submitBtn.querySelector('.btn-text').textContent;
      if (!chatUrl) {
        submitBtn.disabled = true;
        submitBtn.classList.add('loading');
        submitBtn.querySelector('.btn-text').textContent = 'Sending...';
      }

      // Send the message for real. FormSubmit forwards it to FORM_EMAIL.
      // The very first submission sends an activation email to that address:
      // click "Activate Form" in it once, then every message arrives normally.
      // With a Google Script link set in the admin, that script sends it to Telegram and Gmail first,
      // and FormSubmit is only the spare.
      // The mail service is sometimes slow or down. Other ways to send are offered
      // after 15 seconds, and the wait ends after 90.
      const offerOtherWays = (lead) => {
        if (!formMessage || chatUrl) return;
        const link = (href, text) => Object.assign(document.createElement('a'), { href, textContent: text, target: '_blank', rel: 'noopener noreferrer' });
        const body = payload.message + '\n\n' + name + '\n' + email + '\nServices: ' + payload.services + '\nBudget: ' + payload.budget;
        formMessage.className = 'form-message error-msg';
        formMessage.replaceChildren(lead + ' ',
          link('mailto:' + FORM_EMAIL + '?subject=' + encodeURIComponent(payload.subject) + '&body=' + encodeURIComponent(body), 'send it as an email'),
          ' or ', link(chat ? chat.href : 'https://wa.link/rfzp5w', 'message me on WhatsApp'), '.');
        formMessage.style.display = 'block';
      };
      const wait = new AbortController();
      const slow = setTimeout(() => offerOtherWays('This is taking longer than usual. You can keep waiting, or'), 15000);
      const tooLong = setTimeout(() => wait.abort(), 90000);
      const post = (url, type) => fetch(url, {
        signal: wait.signal,
        keepalive: true, // a phone may switch to WhatsApp at once
        method: 'POST',
        headers: { 'Content-Type': type, 'Accept': 'application/json' },
        body: JSON.stringify(payload)
      })
        .then(res => res.json().then(data => {
          if (!res.ok || String(data.success) !== 'true') throw new Error(data.message || 'Send failed');
        }));
      const byMail = () => post('https://formsubmit.co/ajax/' + encodeURIComponent(FORM_EMAIL), 'application/json');
      const hook = String((window.CMS_PROFILE || {}).formHook || '').trim();
      // Google Script answers plain text only: a JSON type would make the browser ask first, which it refuses
      const sending = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(hook) ? post(hook, 'text/plain;charset=utf-8').catch(byMail) : byMail();
      sending
        .then(() => { if (!chatUrl) showSent(''); })
        .catch(() => offerOtherWays('Sorry, your message could not be sent. Your text is still here:'))
        .finally(() => {
          clearTimeout(slow);
          clearTimeout(tooLong);
          submitBtn.disabled = false;
          submitBtn.classList.remove('loading');
          submitBtn.querySelector('.btn-text').textContent = sendLabel;
        });
    });
  }

  // The panel in place of the form. Without a WhatsApp number the email alone carries the message.
  function showSent(chatUrl) {
    contactForm.reset();
    if (formMessage) formMessage.style.display = 'none';
    document.querySelectorAll('.project-tag.selected').forEach(tag => {
      tag.classList.remove('selected');
      tag.setAttribute('aria-pressed', 'false');
    });
    contactForm.style.display = 'none';
    if (!successWrapper) return;
    let again = successWrapper.querySelector('.success-chat');
    if (chatUrl) {
      if (!again) {
        again = Object.assign(document.createElement('a'), { className: 'btn btn-primary btn-sm success-chat', textContent: 'Open WhatsApp', target: '_blank', rel: 'noopener noreferrer' });
        successWrapper.insertBefore(again, resetFormBtn);
      }
      again.href = chatUrl;
    } else {
      successWrapper.querySelector('.success-title').textContent = 'Message Sent!';
      successWrapper.querySelector('.success-desc').textContent = "I've received your request and will get back to you soon.";
    }
    successWrapper.classList.add('visible');
  }

  // A chat link with the text filled in. The site's short link hides the number, so it is written here;
  // a number set in the admin wins. A link without a readable number gives ''.
  function whatsappUrl(link, text) {
    const own = /(?:wa\.me\/|phone=)\+?(\d{8,15})/.exec(link);
    const number = own ? own[1] : !link || link.includes('wa.link/rfzp5w') ? '8801812831659' : '';
    return number && 'https://wa.me/' + number + '?text=' + encodeURIComponent(text);
  }

  // "Send Another Message" — return from the success panel back to the form
  if (resetFormBtn) {
    resetFormBtn.addEventListener('click', (e) => {
      e.preventDefault();
      if (successWrapper) successWrapper.classList.remove('visible');
      if (contactForm) contactForm.style.display = '';
    });
  }

  function showFieldError(fieldId, errorId) {
    const field = document.getElementById(fieldId);
    const error = document.getElementById(errorId);
    if (field) field.classList.add('error');
    if (error) error.classList.add('visible');
  }

  function clearFormErrors() {
    document.querySelectorAll('.form-input, .form-textarea').forEach(input => {
      input.classList.remove('error');
    });
    document.querySelectorAll('.form-error').forEach(error => {
      error.classList.remove('visible');
    });
    if (formMessage) {
      formMessage.style.display = 'none';
      formMessage.className = 'form-message';
    }
  }

  // Clear individual field errors on input (the admin's own boxes arrive later, so the page listens)
  document.addEventListener('input', (e) => {
    if (!e.target.matches('.form-input, .form-textarea')) return;
    e.target.classList.remove('error');
    const errorEl = e.target.parentNode.querySelector('.form-error');
    if (errorEl) errorEl.classList.remove('visible');
  });

  /* ==========================================================
     10b. PROJECT TYPE TAGS — multi-select toggle
     ========================================================== */
  document.addEventListener('click', (e) => {
    const tag = e.target.closest('.project-tag');
    if (tag) tag.setAttribute('aria-pressed', String(tag.classList.toggle('selected')));
  });

  /* ==========================================================
     11. SERVICE CTA — pre-fill contact subject
     ========================================================== */
  document.addEventListener('click', function (e) {
    const btn = e.target.closest ? e.target.closest('[data-service]') : null;
    if (!btn) return;
    const service = btn.getAttribute('data-service');
    const tagName = btn.getAttribute('data-service-tag');
    if (tagName) {
      document.querySelectorAll('.project-tag').forEach(t => {
        if (t.getAttribute('data-tag') === tagName) {
          t.classList.add('selected');
          t.setAttribute('aria-pressed', 'true');
        }
      });
    }
    const subjectField = document.getElementById('contact-subject');
    if (subjectField && service) {
      subjectField.value = service;
      const messageField = document.getElementById('contact-message');
      if (messageField && (!messageField.value.trim() || messageField.dataset.prefilled === messageField.value)) {
        messageField.value = "Hi Anjon, I'm interested in: " + service + '. ';
        messageField.dataset.prefilled = messageField.value;
      }
    }
  });

  /* ==========================================================
     12. CURRENT YEAR — footer copyright
     ========================================================== */
  const yearSpan = document.querySelector('.footer-copyright');
  if (yearSpan) {
    const currentYear = new Date().getFullYear();
    const text = yearSpan.firstChild; // the same text node: the admin's edits hold on to it
    if (text) text.nodeValue = text.nodeValue.replace('2026', currentYear);
  }
});

/* Resume: draw the lines between the photo and the cards, again whenever the block changes size */
(function () {
  const box = document.querySelector('.rn');
  if (!box) return;
  const svg = box.querySelector('.rn-lines');
  const me = box.querySelector('.rn-me');
  const work = box.querySelector('.rn-work');
  const photo = me.querySelector('img');
  const upright = window.matchMedia('(max-width: 1000px)');

  // Computer: facts on the left, photo in the middle, work on the right
  function sidePath(n, p, b, fact) {
    const midY = p.top - b.top + p.height / 2;
    const y = n.top - b.top + n.height / 2;
    const x1 = (fact ? n.right : p.right) - b.left;
    const x2 = (fact ? p.left : n.left) - b.left;
    const y1 = fact ? y : midY;
    const y2 = fact ? midY : y;
    const half = (x1 + x2) / 2;
    return `M${x1} ${y1}C${half} ${y1} ${half} ${y2} ${x2} ${y2}`;
  }

  // Tablet and phone: facts run down into the photo, then one trunk branches off to each work card
  function uprightPath(n, p, b, fact) {
    const midX = p.left - b.left + p.width / 2;
    const x = n.left - b.left + n.width / 2;
    if (fact) {
      const y1 = n.bottom - b.top, y2 = p.top - b.top, half = (y1 + y2) / 2;
      return `M${x} ${y1}C${x} ${half} ${midX} ${half} ${midX} ${y2}`;
    }
    const start = me.getBoundingClientRect().bottom - b.top + 6;
    const y = n.top - b.top + n.height / 2;
    if (window.matchMedia('(max-width: 767px)').matches) {
      const rail = 7, bend = work.getBoundingClientRect().top - b.top + 8, half = (start + bend) / 2;
      return `M${midX} ${start}C${midX} ${half + 8} ${rail} ${half - 8} ${rail} ${bend}V${y - 14}Q${rail} ${y} ${rail + 14} ${y}H${n.left - b.left}`;
    }
    if (n.width > b.width * 0.8) return `M${midX} ${start}V${n.top - b.top}`;
    const side = x < midX ? -1 : 1;
    return `M${midX} ${start}V${y - 14}Q${midX} ${y} ${midX + side * 14} ${y}H${(side < 0 ? n.right : n.left) - b.left}`;
  }

  function draw() {
    const b = box.getBoundingClientRect();
    if (!b.width || getComputedStyle(svg).display === 'none') return;
    const p = photo.getBoundingClientRect();
    svg.setAttribute('viewBox', `0 0 ${b.width} ${b.height}`);
    svg.innerHTML = [...box.querySelectorAll('.rn-node')].map((node, i) => {
      const n = node.getBoundingClientRect();
      const fact = !!node.closest('.rn-facts');
      const d = upright.matches ? uprightPath(n, p, b, fact) : sidePath(n, p, b, fact);
      const color = getComputedStyle(node).getPropertyValue('--c');
      return `<path class="rn-base" d="${d}"/><path class="rn-pulse" d="${d}" pathLength="100" style="stroke:${color};animation-delay:${-i * 0.55}s"/>`;
    }).join('');
    // On long lines keep the light short, and let it take longer to arrive
    if (upright.matches) svg.querySelectorAll('.rn-pulse').forEach(path => {
      const length = path.getTotalLength();
      const dash = Math.min(9, 3400 / length);
      path.style.strokeDasharray = `${dash} ${100 - dash}`;
      path.style.animationDuration = Math.max(2.6, length / 190) + 's';
    });
  }
  if ('ResizeObserver' in window) new ResizeObserver(draw).observe(box);
  else window.addEventListener('resize', draw);
  document.addEventListener('cms:lists', draw);
  draw();
})();

// The next visit opens from what this one downloaded (sw.js)
if ('serviceWorker' in navigator && window.parent === window && document.getElementById('home') && location.protocol === 'https:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
