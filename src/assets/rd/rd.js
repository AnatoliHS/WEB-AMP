// AMP Visual Media: one script for every page of the site.
// Everything is progressive: without it, every page reads top to bottom with all content visible.
(() => {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const smooth = t => t * t * (3 - 2 * t);
  const root = document.documentElement;

  /* ======================================================================
     Smooth scrolling: the wheel glides instead of stepping (Lenis). Touch
     keeps the phone's own scrolling. Off for reduced motion.
     ====================================================================== */
  const lenis = !reduced && window.Lenis ? new window.Lenis({ lerp: 0.085, wheelMultiplier: 0.95, autoRaf: true }) : null;
  const glideTo = target => lenis.scrollTo(target, { duration: 1.5, easing: t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2) });

  /* ======================================================================
     Page transition: a black curtain with a curved edge rises, covers the
     screen, and lifts off the next page. Only between pages of the site.
     ====================================================================== */
  const curtain = $('.rd-curtain');
  const sheet = curtain && $('.rd-curtain-sheet', curtain);

  // Leaving: sheet rises from below, its top edge curved, then flattens as it covers the screen
  function leave(href) {
    if (!curtain || reduced) { location.href = href; return; }
    try { sessionStorage.setItem('rd-curtain', '1'); } catch (e) {}
    curtain.style.visibility = 'visible';
    curtain.style.pointerEvents = 'auto';
    sheet.animate([
      { transform: 'translateY(100%)', borderRadius: '50% 50% 0 0 / 22vh 22vh 0 0' },
      { transform: 'translateY(0)', borderRadius: '0 0 0 0 / 0 0 0 0' }
    ], { duration: 750, easing: 'cubic-bezier(0.76, 0, 0.24, 1)', fill: 'forwards' });
    // Start loading the next page in the last stretch of the rise, so the screen sits black as briefly as possible
    // (the next page opens already covered, so an early arrival shows nothing underneath)
    setTimeout(() => { location.href = href; }, 620);
  }

  // Arriving: the page starts covered (class set in <head>), then the sheet lifts away, its bottom edge curved
  function arrive() {
    if (!root.classList.contains('rd-arriving') || !curtain) return;
    try { sessionStorage.removeItem('rd-curtain'); } catch (e) {}
    sheet.animate([
      { transform: 'translateY(0)', borderRadius: '0 0 0 0 / 0 0 0 0' },
      { transform: 'translateY(-100%)', borderRadius: '0 0 50% 50% / 0 0 22vh 22vh' }
    ], { duration: 850, easing: 'cubic-bezier(0.76, 0, 0.24, 1)', fill: 'forwards' })
      .finished.then(() => {
        root.classList.remove('rd-arriving');
        curtain.style.visibility = '';
        sheet.getAnimations().forEach(a => a.cancel());
      });
  }
  arrive();
  // Coming back with the browser's back button: never leave the curtain up
  window.addEventListener('pageshow', e => {
    if (!e.persisted || !curtain) return;
    curtain.style.visibility = ''; curtain.style.pointerEvents = '';
    root.classList.remove('rd-arriving');
    sheet.getAnimations().forEach(a => a.cancel());
  });

  document.addEventListener('click', e => {
    const a = e.target.closest('a[href]');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (a.target && a.target !== '_self') return;
    if (a.hasAttribute('download') || a.hasAttribute('data-no-curtain')) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin) return;
    // Same page (an anchor here): glide to it
    if (url.pathname === location.pathname && url.search === location.search) {
      const target = url.hash && document.getElementById(decodeURIComponent(url.hash.slice(1)));
      if (target && lenis) {
        e.preventDefault();
        history.pushState(null, '', url.hash);
        glideTo(target);
      }
      return;
    }
    // The curtain plays between pages of the site, not into files (the report PDFs), the CMS or the API
    if (/\.[a-z0-9]+$/i.test(url.pathname) && !url.pathname.endsWith('.html')) return;
    if (url.pathname.startsWith('/admin') || url.pathname.startsWith('/api/')) return;
    e.preventDefault();
    leave(url.href);
  });

  /* ======================================================================
     Text: headlines come into focus word by word; paragraphs light up as
     they're read; a phrase that swaps through a blur
     ====================================================================== */
  $$('[data-split]').forEach(el => {
    let k = 0;
    const wrap = node => {
      [...node.childNodes].forEach(child => {
        if (child.nodeType === 3) {
          const frag = document.createDocumentFragment();
          child.textContent.split(/(\s+)/).forEach(part => {
            if (!part) return;
            if (/^\s+$/.test(part)) { frag.append(' '); return; }
            const w = document.createElement('span');
            w.className = 'rd-w';
            w.style.setProperty('--k', k++);
            w.textContent = part;
            frag.append(w);
          });
          child.replaceWith(frag);
        } else if (child.nodeType === 1 && !child.hasAttribute('data-swap')) {
          wrap(child);
        }
      });
    };
    wrap(el);
  });

  const wordBlocks = $$('[data-words]').map(el => {
    const words = el.textContent.trim().split(/\s+/);
    el.textContent = '';
    const spans = words.map((w, i) => {
      const s = document.createElement('span');
      s.className = 'rd-word';
      s.textContent = w;
      el.append(s);
      if (i < words.length - 1) el.append(' ');
      return s;
    });
    return { el, spans };
  });

  $$('[data-swap]').forEach(el => {
    const items = $$(':scope > span', el);
    if (items.length < 2 || reduced) return;
    let i = 0;
    setInterval(() => {
      if (document.hidden) return;
      const prev = items[i];
      i = (i + 1) % items.length;
      prev.classList.remove('is-on');
      prev.classList.add('is-out');
      setTimeout(() => prev.classList.remove('is-out'), 800);
      items[i].classList.add('is-on');
    }, 2400);
  });

  /* Home hero title: the words take turns, letter by letter. Each letter rises in fast and settles (expo out), then
     leaves out the top slow and speeding up (expo in), 35ms behind the one before it. */
  const cycle = $('[data-cycle]');
  const cycleWords = cycle ? $$(':scope > span', cycle) : [];
  if (cycleWords.length > 1 && !reduced && Element.prototype.animate) {
    const letters = cycleWords.map(word => {
      const out = [];
      const split = node => [...node.childNodes].forEach(child => {
        if (child.nodeType === 3) {
          const frag = document.createDocumentFragment();
          [...child.textContent].forEach(ch => {
            const c = document.createElement('span');
            c.className = 'rd-c';
            c.textContent = ch;
            out.push(c);
            frag.append(c);
          });
          child.replaceWith(frag);
        } else if (child.nodeType === 1) {
          split(child);
        }
      });
      split(word);
      return out;
    });
    cycle.classList.add('is-live');
    const IN = 'cubic-bezier(.16, 1, .3, 1)', OUT = 'cubic-bezier(.7, 0, .84, 0)';
    const roll = (cs, from, to, duration, easing, start) => cs.forEach((c, j) =>
      c.animate([{ transform: `translateY(${from})` }, { transform: `translateY(${to})` }],
        { duration, easing, delay: start + j * 35, fill: 'both' }));
    let i = -1;
    let onScreen = true;
    new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; }).observe(cycle);
    const step = () => {
      const prev = i;
      i = (i + 1) % cycleWords.length;
      if (prev >= 0) roll(letters[prev], '0', '-1.25em', 450, OUT, 0);
      letters[i].forEach(c => c.getAnimations().forEach(a => a.cancel()));
      cycleWords[i].classList.add('is-shown');
      roll(letters[i], '1.25em', '0', 600, IN, prev >= 0 ? 320 : 0);
    };
    // The first word rolls in once the page is uncovered, then a new one every 2.4s while the hero is in view
    setTimeout(() => {
      step();
      setInterval(() => { if (!document.hidden && onScreen) step(); }, 2400);
    }, root.classList.contains('rd-arriving') ? 650 : 200);
  }

  /* ---------- Reveal on scroll ([data-reveal], [data-split], counters) ---------- */
  const countUp = el => {
    const to = parseFloat(el.dataset.count);
    if (reduced || !to) return;
    const t0 = performance.now();
    const tick = now => {
      const t = clamp((now - t0) / 1200);
      el.textContent = Math.round(to * smooth(t));
      if (t < 1) requestAnimationFrame(tick);
    };
    el.textContent = '0';
    requestAnimationFrame(tick);
  };
  const revealer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-in');
      $$('[data-count]', entry.target).forEach(countUp);
      revealer.unobserve(entry.target);
    });
  }, { rootMargin: '0px 0px -10% 0px', threshold: 0.05 });
  // Wait for the curtain before revealing what's under it
  // Anything already on screen reveals at once: the observer ignores the bottom tenth of the screen, and copy pinned
  // there (the home hero's lead on tall phones) would otherwise wait for a first touch to appear
  const startReveals = () => $$('[data-reveal], [data-split]').forEach(el => {
    if (el.getBoundingClientRect().top < window.innerHeight) {
      el.classList.add('is-in');
      $$('[data-count]', el).forEach(countUp);
    } else {
      revealer.observe(el);
    }
  });
  if (root.classList.contains('rd-arriving')) setTimeout(startReveals, 450); else startReveals();

  /* ======================================================================
     Scroll-driven pieces (one rAF per scroll)
     ====================================================================== */
  const nav = $('[data-nav]');
  const grounds = $$('main > :not(.rd-cs), .rd-cs > *, .rd-footer');
  let pageGround = null;
  const growers = $$('[data-grow]');

  // Hero: the round window grows to cover the screen
  const orb = $('[data-orb]');
  const orbMedia = orb && $('[data-orb-media]', orb);
  const orbSpot = orb && $('[data-orb-spot]', orb);

  // Work: pinned sideways carousel (wide screens only)
  const hs = $('[data-hscroll]');
  const hsTrack = hs && $('[data-hscroll-track]', hs);
  const hsCards = hs ? $$('.rd-wcard', hs) : [];
  const hsNow = hs && $('[data-hwork-now]', hs);
  const hsName = hs && $('[data-hwork-name]', hs);
  let hsDistance = 0;
  const HS_HOLD = 0.6;  // screen heights of scrolling the last card holds still
  let hsActive = 0;
  const hsSetup = () => {
    if (!hs) return;
    const on = window.innerWidth > 800 && !reduced;
    hs.classList.toggle('is-pinned', on);
    if (!on) { hs.style.height = ''; hsTrack.style.transform = ''; return; }
    // Travel until the last card sits in the middle of the screen (the track is positioned, so offsetLeft is within it)
    const last = hsCards[hsCards.length - 1];
    hsDistance = last ? Math.max(0, last.offsetLeft + last.offsetWidth / 2 - window.innerWidth / 2) : Math.max(0, hsTrack.scrollWidth - window.innerWidth);
    // Plus a stretch at the end where the last card ("Could be next") rests in the middle before the page moves on
    hs.style.height = (window.innerHeight + hsDistance + window.innerHeight * HS_HOLD) + 'px';
  };
  // A label that changes through a blur, like the headlines
  const swapText = (el, text) => {
    if (!el || el.textContent === text) return;
    el.textContent = text;
    if (!reduced) el.animate([{ opacity: 0, filter: 'blur(8px)', transform: 'translateY(0.35em)' }, { opacity: 1, filter: 'blur(0)', transform: 'none' }], { duration: 650, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
  };
  // The card nearest the middle comes forward; the rest sit back. Photos drift against the motion.
  const hsFocus = vw => {
    let best = 0, bestD = Infinity;
    hsCards.forEach((card, i) => {
      const r = card.getBoundingClientRect();
      const w = card.offsetWidth;
      const d = r.left + r.width / 2 - vw / 2;
      if (Math.abs(d) < bestD) { bestD = Math.abs(d); best = i; }
      if (reduced) return;
      const f = 1 - clamp(Math.abs(d) / (w * 0.95));
      card.style.setProperty('--f', f.toFixed(3));
      card.style.transform = `scale(${(0.9 + 0.1 * smooth(f)).toFixed(4)})`;
      card.style.opacity = (0.4 + 0.6 * smooth(f)).toFixed(3);
      const img = card.querySelector('.rd-wcard-img img');
      if (img) img.style.transform = `translate3d(${clamp(-d * 0.09, -w * 0.08, w * 0.08).toFixed(1)}px, 0, 0)`;
    });
    if (best !== hsActive) {
      hsActive = best;
      swapText(hsNow, String(best + 1).padStart(2, '0'));
      swapText(hsName, hsCards[best].dataset.name || '');
    }
  };
  // Phones swipe the track itself
  if (hsTrack) hsTrack.addEventListener('scroll', () => requestAnimationFrame(() => hsFocus(window.innerWidth)), { passive: true });

  // Stacking cards: each dims as the next one slides over it
  const stacks = $$('[data-stack]').map(el => $$(':scope > *', el));

  // Chapter marker: the section at the middle of the screen
  const hud = $('[data-chapter-hud]');
  const hudN = hud && $('.rd-chapter-n', hud);
  const hudLabel = hud && $('.rd-chapter-label', hud);
  const chapters = $$('[data-chapter]');
  let hudIdx = -2;

  // The deck
  const deck = $('[data-deck]');
  const deckCards = deck ? $$('[data-deck-card]', deck) : [];
  const deckSteps = deck ? $$('[data-deck-step]', deck) : [];
  const deckBars = deck ? $$('[data-deck-bar]', deck) : [];
  if (deck && !reduced) deck.classList.add('is-live');

  // Dental photo hero: slow zoom
  const photoHero = $('.rd-phero--photo');

  function frame() {
    const vh = window.innerHeight;
    const vw = window.innerWidth;

    // One ground for the whole page: the ground of the section at the middle of the screen
    let ground = '';
    for (const sec of grounds) {
      const r = sec.getBoundingClientRect();
      if (r.top <= vh * 0.5 && r.bottom > vh * 0.5) {
        ground = sec.matches('.is-paper') ? 'paper' : sec.matches('.is-light, [data-theme="light"]') ? 'light' : '';
        break;
      }
    }
    // A short footer may never reach the middle: at the very bottom of the page it takes over anyway
    const foot = grounds[grounds.length - 1];
    if (foot && foot.matches('.rd-footer') && window.scrollY >= document.documentElement.scrollHeight - vh - 2) ground = '';
    if (ground !== pageGround) {
      pageGround = ground;
      root.classList.toggle('rd-light', ground === 'light');
      root.classList.toggle('rd-paper', ground === 'paper');
    }

    if (nav) {
      // Dark on a light page, except over the hero, which keeps its own black ground
      const probe = nav.offsetHeight / 2;
      const overHero = orb && (r => r.top <= probe && r.bottom >= probe)(orb.getBoundingClientRect());
      nav.classList.toggle('is-light', !!ground && !overHero);
    }

    if (orb && orbMedia && orbSpot) {
      const r = orb.getBoundingClientRect();
      const p = reduced ? 0 : clamp(-r.top / (r.height - vh));
      const stage = orbMedia.getBoundingClientRect();
      const s = orbSpot.getBoundingClientRect();
      const cx = s.left + s.width / 2 - stage.left;
      const cy = s.top + s.height / 2 - stage.top;
      const r0 = s.width / 2;
      const rMax = Math.hypot(Math.max(cx, stage.width - cx), Math.max(cy, stage.height - cy));
      const st = orb.style;
      st.setProperty('--p', p.toFixed(4));
      orb.classList.toggle('is-cap', p > 0.8); // the caption takes clicks only once it has faded in
      st.setProperty('--x', cx.toFixed(1) + 'px');
      st.setProperty('--y', cy.toFixed(1) + 'px');
      const rNow = r0 + (rMax - r0) * smooth(clamp(p / 0.85));
      st.setProperty('--r', rNow.toFixed(1) + 'px');
    }

    if (!reduced) {
      growers.forEach(el => {
        const r = el.getBoundingClientRect();
        el.style.setProperty('--p', smooth(clamp((vh - r.top) / (vh * 0.85))).toFixed(4));
      });

      wordBlocks.forEach(({ el, spans }) => {
        const r = el.getBoundingClientRect();
        const p = clamp((vh * 0.85 - r.top) / (r.height + vh * 0.3));
        const on = Math.round(p * (spans.length + 3)) - 3;
        spans.forEach((s, i) => {
          s.classList.toggle('is-on', i < on);
          s.classList.toggle('is-edge', i >= on && i < on + 3 && p > 0);
        });
      });

      stacks.forEach(cards => cards.forEach((card, i) => {
        const next = cards[i + 1];
        if (!next) return;
        const a = card.getBoundingClientRect(), b = next.getBoundingClientRect();
        card.style.setProperty('--dim', clamp(1 - (b.top - a.top) / a.height).toFixed(3));
      }));

      if (photoHero) {
        const r = photoHero.getBoundingClientRect();
        photoHero.style.setProperty('--py', clamp(-r.top / r.height).toFixed(3));
      }
    }

    if (hs && hs.classList.contains('is-pinned')) {
      const r = hs.getBoundingClientRect();
      // The track has finished its travel once hsDistance has been scrolled; the rest of the pin is the hold
      const p = clamp(-r.top / Math.max(1, hsDistance));
      hsTrack.style.transform = `translate3d(${(-p * hsDistance).toFixed(1)}px, 0, 0)`;
    }
    if (hs) {
      const r = hs.getBoundingClientRect();
      if (r.bottom > 0 && r.top < vh) hsFocus(vw);
    }

    if (hud) {
      let idx = -1;
      chapters.forEach((c, i) => { const r = c.getBoundingClientRect(); if (r.top <= vh * 0.5 && r.bottom > vh * 0.5) idx = i; });
      if (idx !== hudIdx) {
        hudIdx = idx;
        hud.classList.toggle('is-on', idx >= 0);
        if (idx >= 0) { hudN.textContent = String(idx + 1).padStart(2, '0'); swapText(hudLabel, chapters[idx].dataset.chapter); }
      }
      const max = document.documentElement.scrollHeight - vh;
      hud.style.setProperty('--pp', clamp(window.scrollY / Math.max(1, max)).toFixed(4));
    }

    if (deck && deck.classList.contains('is-live')) {
      const r = deck.getBoundingClientRect();
      const p = clamp(-r.top / Math.max(1, r.height - vh));
      const n = deckCards.length;
      // Continuous position along the deck, resting on each card for a while before moving on.
      // It starts at -0.25: the first card already sitting in the centre, face up, about to flip.
      const raw = -0.25 + p * (n - 1 + 0.65);
      const k = Math.floor(raw);
      // Stops at the last card: once it has flipped it stays centred and turned over to the end of the section
      const pos = Math.min(n - 1, k + smooth(clamp((raw - k - 0.3) / 0.45)));
      const narrow = vw <= 900;
      const step = narrow ? 14 : 12;
      const R = narrow ? 900 : 1600;
      const maxBlur = narrow ? 4 : 7;
      deckCards.forEach((card, i) => {
        const d = i - pos;
        const dist = Math.abs(d);
        // Only the card in the centre is turned over. Cards still to come wait sharp on the right; cards already
        // played fade and blur on the left. Each card rests in the centre while raw runs from i - 0.25 (it lands)
        // to i + 0.3 (it moves on). It turns half way over to its checklist just after it lands, then, as it swings
        // away, keeps turning the same way the other half, round to its face again (0 → 180° → 360°).
        const flipIn = smooth(clamp((raw - (i - 0.2)) / 0.2));
        const flipOn = pos > i ? smooth(clamp((pos - i) * 2.2)) : 0;
        const flip = flipIn + flipOn;
        const focus = clamp(1 - dist);
        const scale = 0.92 + 0.14 * focus;
        const played = d < 0;
        const opacity = played
          ? (dist <= 1 ? 1 - dist * 0.62 : clamp(0.38 - (dist - 1) * 0.38))
          : clamp(1 - Math.max(0, d - 1) * 0.5);
        card.style.setProperty('--R', R + 'px');
        // Rotate around the pivot far below; grow the card around its own centre (scaling about the pivot would lift it)
        card.style.transform = `rotate(${(d * step).toFixed(2)}deg)`;
        card.style.setProperty('--s', scale.toFixed(3));
        card.style.opacity = opacity.toFixed(3);
        // Cards already played swing over the words on the left, faded out: they must not catch clicks meant for those
        card.style.pointerEvents = d < -0.5 ? 'none' : '';
        card.style.filter = played && dist > 0.02 ? `blur(${(clamp(dist) * maxBlur).toFixed(2)}px)` : '';
        card.style.zIndex = String(100 - Math.round(dist * 10));
        card.style.setProperty('--f', flip.toFixed(3));
      });
      const active = Math.round(clamp(pos, 0, n - 1));
      deckSteps.forEach((s, i) => s.classList.toggle('is-on', i === active));
      deckBars.forEach((b, i) => b.style.setProperty('--f', clamp(pos - i + 1).toFixed(3)));
    }
  }

  let ticking = false;
  const request = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => { frame(); ticking = false; });
  };
  window.addEventListener('scroll', request, { passive: true });
  // Lenis moves the page inside its own frame: update in that same frame, so nothing trails the scroll
  if (lenis) lenis.on('scroll', frame);

  // Re-measure when the page changes size (images, the quiz growing, the work section's height, fonts)
  let rebuildPending = false;
  const rebuild = () => {
    if (rebuildPending) return;
    rebuildPending = true;
    requestAnimationFrame(() => { rebuildPending = false; frame(); });
  };
  window.addEventListener('resize', () => { hsSetup(); rebuild(); });
  window.addEventListener('load', () => { hsSetup(); rebuild(); });
  if (window.ResizeObserver) new ResizeObserver(rebuild).observe($('main') || document.body);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(rebuild);
  hsSetup();
  if (reduced) growers.forEach(el => el.style.setProperty('--p', 1));
  frame();
  // The page now knows its ground: hand the colours over to it, and let later changes fade
  root.classList.add('rd-bg');
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('rd-bg-anim')));

  /* ======================================================================
     Step sheet (opened from the deck)
     ====================================================================== */
  const dialog = $('[data-sheet]');
  if (dialog) {
    const views = $$('[data-sheet-view]', dialog);
    let current = 0;
    const show = i => {
      current = clamp(i, 0, views.length - 1);
      views.forEach((v, k) => { v.hidden = k !== current; });
      dialog.scrollTop = 0;
    };
    $$('[data-sheet-open]').forEach(btn => btn.addEventListener('click', () => {
      show(+btn.dataset.sheetOpen);
      dialog.showModal();
      if (lenis) lenis.stop();
    }));
    dialog.addEventListener('close', () => { if (lenis) lenis.start(); });
    $$('[data-sheet-go]', dialog).forEach(btn => btn.addEventListener('click', () => show(current + +btn.dataset.sheetGo)));
    $$('[data-sheet-close]', dialog).forEach(btn => btn.addEventListener('click', () => dialog.close()));
    dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
  }

  /* ---------- Phone menu ---------- */
  const menuBtn = $('[data-menu-btn]');
  const menu = $('[data-menu]');
  if (menuBtn && menu) {
    const setMenu = open => {
      menuBtn.setAttribute('aria-expanded', String(open));
      menu.hidden = !open;
      document.body.classList.toggle('rd-menu-open', open);
      if (lenis) { if (open) lenis.stop(); else lenis.start(); }
      $('.rd-menu-btn-label', menuBtn).textContent = open ? 'Close' : 'Menu';
    };
    menuBtn.addEventListener('click', () => setMenu(menu.hidden));
    $$('a', menu).forEach(a => a.addEventListener('click', () => setMenu(false)));
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) { setMenu(false); menuBtn.focus(); } });
  }

  /* ---------- Muted loops play only while on screen ---------- */
  const players = new IntersectionObserver(entries => {
    entries.forEach(({ target, isIntersecting }) => {
      if (isIntersecting && !reduced) { const p = target.play(); if (p && p.catch) p.catch(() => {}); }
      else target.pause();
    });
  }, { threshold: 0.1 });
  $$('video[data-autoplay]').forEach(v => players.observe(v));

  /* ---------- Film: a big play cue instead of the small native button ---------- */
  $$('[data-film]').forEach(film => {
    const video = $('video', film);
    const play = $('.rd-film-play', film);
    if (!video || !play) return;
    video.controls = false;
    play.hidden = false;
    play.addEventListener('click', () => { video.controls = true; const p = video.play(); if (p && p.catch) p.catch(() => {}); });
    video.addEventListener('play', () => film.classList.add('is-playing'));
    video.addEventListener('ended', () => { film.classList.remove('is-playing'); video.controls = false; video.load(); });
  });

  /* ---------- Dental: notes beside the sample site scroll it to the part they describe ---------- */
  $$('[data-notes]').forEach(list => {
    const frameEl = document.getElementById(list.dataset.notes);
    const notes = $$('[data-at]', list);
    notes.forEach(note => note.addEventListener('click', () => {
      notes.forEach(n => { n.classList.toggle('is-on', n === note); n.setAttribute('aria-expanded', String(n === note)); });
      try {
        const target = frameEl && frameEl.contentDocument && frameEl.contentDocument.querySelector(note.dataset.at);
        if (target) target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
      } catch (e) { /* same-origin sample site; if not, the notes still read fine */ }
    }));
  });

  /* ======================================================================
     Contact form: same checks and endpoint as the live site's form
     ====================================================================== */
  const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;
  const check = input => {
    const value = input.value.trim();
    if (input.name === 'name') return value ? '' : 'Please enter your name.';
    if (input.name === 'email') {
      if (!value) return 'Please enter your email.';
      if (!EMAIL_RE.test(value) || value.includes('..')) return "That email doesn't look right. Check for a typo (e.g. name@company.com).";
      return '';
    }
    if (input.name === 'company') return value ? '' : 'Please enter your company name.';
    if (input.name === 'message') return value.length >= 10 ? '' : 'Tell us a little more (at least 10 characters).';
    return '';
  };

  $$('[data-contact-form]').forEach(form => {
    const inputs = $$('input:not([type="hidden"]), textarea', form);
    const formError = $('.rd-form-error', form);
    const button = $('.rd-form-submit', form);
    const buttonLabel = button.textContent;
    const fallbackEmail = form.dataset.fallbackEmail;

    const showFormError = (text, offerEmail, scroll) => {
      formError.textContent = text || '';
      if (text && offerEmail && fallbackEmail) {
        const link = document.createElement('a');
        link.href = 'mailto:' + fallbackEmail;
        link.textContent = fallbackEmail;
        formError.append(document.createElement('br'), 'You can also email us at ', link, '.');
      }
      formError.hidden = !text;
      if (text && scroll) formError.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };
    const resetTurnstile = () => {
      const widget = $('.cf-turnstile', form);
      if (window.turnstile && widget) window.turnstile.reset(widget);
    };
    const turnstile = {
      done: () => showFormError(''),
      expired: () => resetTurnstile(),
      failed: () => showFormError("The verification check couldn't load. Refresh the page and try again.", true)
    };
    // The footer's widget draws itself and calls these by name; a form in a dialog draws its own when it opens
    const ownWidget = $('[data-turnstile]', form);
    if (ownWidget) {
      let id;
      form.addEventListener('rd:open', () => {
        if (id !== undefined) return;
        let tries = 0;
        const draw = () => {
          if (!window.turnstile) { if (++tries > 50) turnstile.failed(); else setTimeout(draw, 200); return; }
          if (id !== undefined) return;
          ownWidget.classList.add('cf-turnstile');
          id = window.turnstile.render(ownWidget, {
            sitekey: ownWidget.dataset.sitekey, theme: 'dark', size: 'flexible', callback: turnstile.done,
            'expired-callback': turnstile.expired, 'timeout-callback': turnstile.expired, 'error-callback': turnstile.failed
          });
        };
        draw();
      });
    } else {
      window.contactTurnstileDone = turnstile.done;
      window.contactTurnstileExpired = turnstile.expired;
      window.contactTurnstileFailed = turnstile.failed;
    }

    const show = (input, force) => {
      const field = input.closest('.rd-field');
      const error = check(input);
      if (force || field.dataset.touched) {
        $('.rd-error', field).textContent = error;
        field.classList.toggle('is-invalid', !!error);
        input.setAttribute('aria-invalid', error ? 'true' : 'false');
      }
      return !error;
    };
    inputs.forEach(input => {
      input.addEventListener('blur', () => { input.closest('.rd-field').dataset.touched = '1'; show(input); });
      input.addEventListener('input', () => show(input));
    });

    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (button.disabled) return;
      showFormError('');
      if (!inputs.map(input => show(input, true)).every(Boolean)) { $('[aria-invalid="true"]', form).focus(); return; }
      const token = $('[name="cf-turnstile-response"]', form);
      if (!token || !token.value) { showFormError('Please complete the verification check above.', false, true); return; }

      button.disabled = true;
      button.textContent = 'Sending…';
      let result = {};
      let status = 0;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 20000);
      try {
        const response = await fetch(form.action, { method: 'POST', body: new FormData(form), headers: { Accept: 'application/json' }, signal: controller.signal });
        status = response.status;
        result = await response.json().catch(() => ({}));
      } catch (err) {
        result = { ok: false, error: err.name === 'AbortError' ? 'Sending is taking too long. Please try again.' : 'Network problem. Check your connection and try again.' };
      }
      clearTimeout(timeout);

      if (result.ok) {
        form.classList.add('is-sent');
        const success = $('.rd-form-success', form);
        success.hidden = false;
        success.focus({ preventScroll: true });
        success.scrollIntoView({ block: 'center', behavior: 'smooth' });
        form.dispatchEvent(new CustomEvent('rd:sent', { detail: result }));
        return;
      }
      Object.entries(result.fields || {}).forEach(([name, text]) => {
        const input = form.elements[name];
        if (!input) return;
        const field = input.closest('.rd-field');
        field.dataset.touched = '1';
        $('.rd-error', field).textContent = text;
        field.classList.add('is-invalid');
        input.setAttribute('aria-invalid', 'true');
      });
      showFormError(result.error || 'Something went wrong. Please try again.', !(status === 422 || result.turnstile), true);
      resetTurnstile();
      button.disabled = false;
      button.textContent = buttonLabel;
    });
  });

  /* ======================================================================
     Study page: every download button opens one form. Once it has been sent,
     the buttons download straight away.
     ====================================================================== */
  const saveFile = href => {
    const a = document.createElement('a');
    a.href = href;
    a.download = '';
    document.body.append(a);
    a.click();
    a.remove();
  };
  const report = $('[data-report]');
  if (report) {
    const form = $('form', report);
    let links = null;
    const download = id => saveFile(links[id]);
    $$('[data-report-open]').forEach(btn => {
      btn.setAttribute('aria-haspopup', 'dialog');
      btn.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation(); // not a jump down the page
        const id = btn.dataset.reportOpen;
        if (links) { download(id); return; }
        form.elements.doc.value = id;
        report.showModal();
        if (lenis) lenis.stop();
        form.elements.name.focus();
        form.dispatchEvent(new Event('rd:open'));
      });
    });
    form.addEventListener('rd:sent', e => {
      links = e.detail.links;
      $$('[data-report-link]', report).forEach(a => { a.href = links[a.dataset.reportLink]; });
      download(form.elements.doc.value);
    });
    report.addEventListener('close', () => { if (lenis) lenis.start(); });
    $('[data-report-close]', report).addEventListener('click', () => report.close());
    report.addEventListener('mousedown', e => { if (e.target === report) report.close(); });
  }

  /* ======================================================================
     Study 2027 tab (phones and tablets): tap or drag the tab on the right
     edge to pull out the preview; drag it back, tap outside, ✕ or Esc to
     put it away. Download slides the report form in; Back slides it out.
     ====================================================================== */
  const stab = $('[data-stab]');
  if (stab) {
    const drawer = $('[data-stab-drawer]', stab);
    const tab = $('[data-stab-tab]', stab);
    const panel = $('[data-stab-panel]', stab);
    const scrim = $('[data-stab-scrim]', stab);
    const form = $('form', stab);
    const art = $('img[data-src]', stab);
    let open = false;
    let pos = null; // px the drawer is pushed right; null until measured
    let drag = null;
    let links = null;
    const width = () => drawer.offsetWidth || 1;
    const paint = p => {
      pos = p;
      drawer.style.transform = `translateX(${p}px)`;
      scrim.style.opacity = String(1 - p / width());
    };
    const animate = on => { drawer.classList.toggle('is-anim', on); scrim.classList.toggle('is-anim', on); };
    const showForm = on => {
      stab.classList.toggle('is-form', on);
      if (on) { $('[data-stab-back]', stab).focus({ preventScroll: true }); form.dispatchEvent(new Event('rd:open')); }
      else $('[data-stab-download]', stab).focus({ preventScroll: true });
    };
    const setOpen = (next, focus) => {
      const was = open;
      open = next;
      animate(true);
      paint(open ? 0 : width());
      stab.classList.toggle('is-open', open);
      tab.setAttribute('aria-expanded', String(open));
      panel.inert = !open;
      document.body.style.overflow = open ? 'hidden' : '';
      if (lenis) { if (open) lenis.stop(); else if (was) lenis.start(); }
      if (open && art && art.dataset.src) { art.src = art.dataset.src; art.removeAttribute('data-src'); }
      if (open && focus) $('[data-stab-close]', stab).focus({ preventScroll: true });
      if (!open && was) {
        if (stab.contains(document.activeElement)) tab.focus({ preventScroll: true });
        // Next time it opens on the preview, unless the form was sent (then the links stay)
        if (!form.classList.contains('is-sent')) setTimeout(() => { if (!open) stab.classList.remove('is-form'); }, 550);
      }
    };

    stab.hidden = false;
    paint(width());
    new ResizeObserver(() => { animate(false); paint(open ? 0 : width()); }).observe(drawer);

    // Dragging: from the tab at any time, or sideways across the open drawer (vertical moves scroll it)
    const down = e => {
      if (e.button > 0) return;
      if (e.currentTarget === drawer && (e.target.closest('[data-stab-tab]') || !open)) return;
      if (e.target.closest('a, button:not([data-stab-tab]), input, label')) return;
      drag = { x: e.clientX, y: e.clientY, start: pos, axis: e.currentTarget === tab ? 'x' : null, moved: false, id: e.pointerId, el: e.currentTarget };
      // The tab is narrow: hold on to the pointer from the start, or a quick drag leaves it behind
      if (e.currentTarget === tab) tab.setPointerCapture(e.pointerId);
    };
    const move = e => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.axis) {
        if (Math.abs(dx) + Math.abs(dy) < 8) return;
        drag.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
        if (drag.axis === 'y') { drag = null; return; }
      }
      if (!drag.moved) {
        if (Math.abs(dx) < 6) return;
        drag.moved = true;
        drag.el.setPointerCapture(drag.id);
        animate(false);
      }
      paint(clamp(drag.start + dx, 0, width()));
    };
    const up = e => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag;
      drag = null;
      if (!d.moved) { if (d.el === tab) setOpen(!open, true); return; }
      const v = e.clientX - d.x;
      // A flick decides; otherwise whichever side it's nearer
      setOpen(Math.abs(v) > 50 ? v < 0 : pos < width() / 2, false);
    };
    [tab, drawer].forEach(el => {
      el.addEventListener('pointerdown', down);
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', () => { if (drag) { drag = null; setOpen(open); } });
    });
    // Keyboard (pointer taps are handled on pointerup)
    tab.addEventListener('click', e => { if (e.detail === 0) setOpen(!open, true); });
    scrim.addEventListener('click', () => setOpen(false));
    $('[data-stab-close]', stab).addEventListener('click', () => setOpen(false));
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape' || !open) return;
      if (stab.classList.contains('is-form') && !form.classList.contains('is-sent')) showForm(false);
      else setOpen(false);
    });
    // Leaving for the Study page: put it away so it isn't open on the way back
    $$('a[href^="/2027-marketing-report/"]', stab).forEach(a => a.addEventListener('click', () => setOpen(false)));
    window.addEventListener('pageshow', e => { if (e.persisted && open) setOpen(false); });
    // Nothing behind the menu
    if (menuBtn) menuBtn.addEventListener('click', () => { if (open) setOpen(false); });

    // Download: the form, once; after it has been sent, straight to the file
    $('[data-stab-download]', stab).addEventListener('click', () => { if (links) saveFile(links.full); else showForm(true); });
    $('[data-stab-back]', stab).addEventListener('click', () => showForm(false));
    form.addEventListener('rd:sent', e => {
      links = e.detail.links;
      $$('[data-report-link]', stab).forEach(a => { a.href = links[a.dataset.reportLink]; });
      saveFile(links.full);
    });
  }

  /* ======================================================================
     Case studies: a client's live site at a real screen width (--w), scaled
     to fit the laptop, or the phone on small screens
     ====================================================================== */
  if ('ResizeObserver' in window) $$('[data-cs-device]').forEach(dev => {
    const screen = $('.rd-cs-screen', dev);
    new ResizeObserver(() => {
      const w = parseFloat(getComputedStyle(dev).getPropertyValue('--w'));
      if (!w || !screen.clientWidth) return;
      dev.style.setProperty('--s', screen.clientWidth / w);
      dev.classList.add('is-scaled');
    }).observe(screen);
  });
})();
