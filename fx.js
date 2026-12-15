/* ==========================================================================
   fx.js – FixniTo: animace a efekty (bez knihoven)
   - měnící se slovo v nadpisu + morfující blob a ikona
   - záře kurzoru, magnetické tlačítko, odhalování při scrollu, počítadla
   - plynulé přechody mezi stránkami (View Transitions API)
   - krátká „analýza“ před zobrazením výsledků
   Vše se vypíná při prefers-reduced-motion.
   ========================================================================== */
'use strict';

const FX = (() => {
  const reduceMq = matchMedia('(prefers-reduced-motion: reduce)');
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
  const reduced = () => reduceMq.matches;
  const canVT = typeof document.startViewTransition === 'function';
  const $q = (s, r = document) => r.querySelector(s);
  const $$q = (s, r = document) => Array.from(r.querySelectorAll(s));

  /* ---------------------------------------------------------------- blob */
  /** Uzavřená hladká křivka (Catmull-Rom → Bézier) přes body. */
  function smoothPath(pts) {
    const n = pts.length;
    let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      d += `C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
    }
    return d + 'Z';
  }
  function blobPoints(t, base, seed, kick = 0, n = 8) {
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const r = base * (1 + 0.12 * Math.sin(t * 0.9 + i * 1.7 + seed) + 0.07 * Math.sin(t * 1.5 + i * 2.9 + seed * 2) + kick * Math.sin(i * 2.1 + t * 6));
      pts.push([200 + r * Math.cos(a), 200 + r * Math.sin(a)]);
    }
    return pts;
  }

  /* ---------------------------------------------------------------- hrdina */
  const ICONS = {
    drop: '<path d="M12 3s6 6.2 6 10.5A6 6 0 0 1 6 13.5C6 9.2 12 3 12 3z"/><path d="M9.5 14.2a2.7 2.7 0 0 0 2.2 2.2"/>',
    bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
    flame: '<path d="M12 22c4 0 7-2.8 7-6.6 0-2.7-1.5-4.6-3-6.4-.3 1.5-1.2 2.4-2.3 2.8.4-3.3-.8-6.3-3.7-8.8C10 6.5 5 9.4 5 15.4 5 19.2 8 22 12 22z"/>',
    cloud: '<path d="M7 15a4 4 0 0 1-.6-7.9A5.5 5.5 0 0 1 17 6.6 4.5 4.5 0 0 1 17.5 15"/><path d="M8 18v3M12 17v4M16 18v3"/>',
    wrench: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.1L3 17.7 6.3 21l6.3-6.3a4 4 0 0 0 5.1-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/>',
  };
  const WORDS = [
    { w: 'kape', icon: 'drop', job: 'Instalatér', km: '1,2 km', hue: 0 },
    { w: 'bliká', icon: 'bolt', job: 'Elektrikář', km: '2,4 km', hue: 24 },
    { w: 'netopí', icon: 'flame', job: 'Topenář', km: '3,1 km', hue: -18 },
    { w: 'zatéká', icon: 'cloud', job: 'Pokrývač', km: '4,0 km', hue: 12 },
    { w: 'zlobí', icon: 'wrench', job: 'Hodinový manžel', km: '0,8 km', hue: -8 },
  ];
  const iconSvg = (k) => `<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[k]}</svg>`;

  function initHero() {
    const rot = $q('#rot');
    const stage = $q('#stage');
    if (!rot || !stage) return;

    // slova v nadpisu: každé písmeno zvlášť, ať se dá animovat se zpožděním
    rot.innerHTML = WORDS.map((o, i) =>
      `<span class="rot-word" data-i="${i}">${[...o.w].map((ch, j) => `<span class="ch" style="--i:${j}">${ch}</span>`).join('')}</span>`).join('');
    const words = $$q('.rot-word', rot);
    let cur = 0;

    const setWidth = () => { rot.style.width = words[cur].getBoundingClientRect().width + 'px'; };
    const iconBox = $q('#stage-icon');
    const apply = (i, first) => {
      const o = WORDS[i];
      words.forEach((w, k) => {
        w.classList.remove('is-in', 'is-out');
        if (k === i) w.classList.add('is-in');
        else if (k === cur && !first) {
          w.classList.add('is-out');
          setTimeout(() => w.classList.remove('is-out'), 650);
        }
      });
      cur = i;
      setWidth();
      iconBox.innerHTML = iconSvg(o.icon);
      iconBox.classList.remove('pop'); void iconBox.offsetWidth; iconBox.classList.add('pop');
      $q('#cf-1').textContent = o.job; $q('#cf-1s').textContent = o.km;
      stage.style.setProperty('--hue', o.hue + 'deg');
      kick = first ? 0 : 0.2;
    };

    let kick = 0;
    if (document.fonts?.ready) document.fonts.ready.then(setWidth);
    window.addEventListener('resize', setWidth);
    apply(0, true);

    // střídání slov
    let timer = null;
    const loop = () => { timer = setTimeout(() => { if (!document.hidden && !reduced()) apply((cur + 1) % WORDS.length); loop(); }, 2900); };
    if (!reduced()) loop();

    // morfující blob (jen když je hrdina vidět)
    const paths = { glow: $q('#blob-glow'), b: $q('#blob-b'), a: $q('#blob-a'), c: $q('#blob-c') };
    let raf = 0, visible = true, t0 = performance.now();
    const draw = (now) => {
      const t = (now - t0) / 1000;
      kick *= 0.94;
      paths.glow.setAttribute('d', smoothPath(blobPoints(t, 138, 0.4, kick)));
      paths.b.setAttribute('d', smoothPath(blobPoints(t * 0.8 + 3, 142, 2.0, kick * 0.8)));
      paths.a.setAttribute('d', smoothPath(blobPoints(t, 126, 0, kick)));
      paths.c.setAttribute('d', smoothPath(blobPoints(t * 1.1 + 1, 104, 4.2, kick * 0.6)));
      if (visible && !reduced()) raf = requestAnimationFrame(draw);
    };
    draw(performance.now());                       // jedna statická podoba i bez animace
    new IntersectionObserver(([e]) => {
      visible = e.isIntersecting && !document.hidden;
      cancelAnimationFrame(raf);
      if (visible && !reduced()) raf = requestAnimationFrame(draw);
    }).observe(stage);
    document.addEventListener('visibilitychange', () => {
      cancelAnimationFrame(raf);
      if (!document.hidden && visible && !reduced()) raf = requestAnimationFrame(draw);
    });

    // paralaxa podle kurzoru
    const hero = $q('#view-home');
    if (finePointer.matches) {
      hero.addEventListener('pointermove', (e) => {
        const r = hero.getBoundingClientRect();
        stage.style.setProperty('--px', ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
        stage.style.setProperty('--py', ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
      }, { passive: true });
    }
  }

  /* ----------------------------------------------- záře, magnet, reveal */
  function initPointerFx() {
    if (!finePointer.matches) return;
    let raf = 0, ev = null;
    document.addEventListener('pointermove', (e) => {
      ev = e;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        for (const el of ev.composedPath()) {
          if (!(el instanceof Element)) continue;
          if (el.classList.contains('glow')) {
            const r = el.getBoundingClientRect();
            el.style.setProperty('--mx', (ev.clientX - r.left) + 'px');
            el.style.setProperty('--my', (ev.clientY - r.top) + 'px');
          }
        }
        // magnetické tlačítko
        const m = $q('.magnetic');
        if (m && !m.disabled) {
          const r = m.getBoundingClientRect();
          const dx = ev.clientX - (r.left + r.width / 2), dy = ev.clientY - (r.top + r.height / 2);
          const near = Math.abs(dx) < r.width / 2 + 60 && Math.abs(dy) < r.height / 2 + 50;
          m.style.setProperty('--tx', near ? (dx * 0.06).toFixed(1) + 'px' : '0px');
          m.style.setProperty('--ty', near ? (dy * 0.14).toFixed(1) + 'px' : '0px');
        }
      });
    }, { passive: true });
  }

  function countUp(el) {
    const end = parseFloat(el.dataset.count);
    if (!Number.isFinite(end) || reduced() || end === 0) { el.textContent = String(end || 0); return; }
    const dur = 1100, t0 = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - t0) / dur);
      el.textContent = Math.round(end * (1 - Math.pow(1 - p, 3))).toLocaleString('cs-CZ');
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  let revealIo = null;
  function initReveal() {
    revealIo = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        e.target.classList.add('in');
        $$q('[data-count]', e.target).forEach(countUp);
        revealIo.unobserve(e.target);
      });
    }, { threshold: 0.2 });
    $$q('[data-reveal]').forEach((el) => revealIo.observe(el));
  }

  /* typing demo v bento kartě */
  function initTyping() {
    const text = $q('#dt-text'), res = $q('#dt-result');
    if (!text) return;
    const demos = [['kape mi kohoutek u umyvadla', 'Instalatér'], ['nejde světlo, vyhodilo jistič', 'Elektrikář'], ['radiátor je studený', 'Topenář']];
    let k = 0, alive = true, running = false;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const run = async () => {
      if (running) return;
      running = true;
      while (alive) {
        const [t, r] = demos[k++ % demos.length];
        res.classList.remove('show'); text.textContent = '';
        for (const ch of t) { if (!alive) { running = false; return; } text.textContent += ch; await sleep(45); }
        await sleep(250); res.textContent = r; res.classList.add('show');
        await sleep(2200);
        while (text.textContent.length) { text.textContent = text.textContent.slice(0, -2); await sleep(18); }
        await sleep(250);
      }
      running = false;
    };
    if (reduced()) { text.textContent = demos[0][0]; res.textContent = demos[0][1]; res.classList.add('show'); return; }
    const host = text.closest('.bento-card');
    new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !alive) { alive = true; run(); }
      else if (!e.isIntersecting) alive = false;
    }, { threshold: 0.3 }).observe(host);
    alive = false;
  }

  /* ----------------------------------------- přechody mezi stránkami */
  /** Provede `update` (synchronní přepnutí a vykreslení) v plynulém přechodu. */
  let firstView = true;
  async function viewTransition(update) {
    // první vykreslení stránky se neanimuje (nebylo by z čeho přecházet)
    if (firstView || !canVT || reduced()) { firstView = false; update(); closeThink(); return; }
    const t = document.startViewTransition(() => { update(); closeThink(); });
    try { await t.updateCallbackDone; } catch { /* přeskočeno novou navigací */ }
  }

  /* -------------------------------------------------- „analýza“ */
  let thinkRaf = 0;
  function thinkBlob(on) {
    const p = $q('#think-blob');
    cancelAnimationFrame(thinkRaf);
    if (!p || !on) return;
    const t0 = performance.now();
    const f = (now) => {
      p.setAttribute('d', smoothPath(blobPoints((now - t0) / 700, 120, 1, 0.06 * Math.sin((now - t0) / 200))));
      thinkRaf = requestAnimationFrame(f);
    };
    f(t0);
  }

  const CHECK = '<svg class="ring" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle class="ring-c" cx="12" cy="12" r="9"/><path class="ring-ok" d="M7.5 12.5l3 3 6-6.5"/></svg>';
  function closeThink() {
    const el = $q('#think');
    if (!el || el.hidden) return;
    el.hidden = true;
    thinkBlob(false);
    document.body.classList.remove('is-thinking');
  }

  /** Ukáže krátkou animovanou analýzu hledání a pak zavolá `go`. U plynu rovnou (bez zdržení). */
  async function think({ problem, category, place, urgent }, go) {
    const el = $q('#think');
    if (!el || urgent || reduced()) { go(); return; }
    const steps = [
      ['Čtu váš popis', problem ? `„${problem.length > 60 ? problem.slice(0, 57) + '…' : problem}“` : 'jen podle vybraného oboru'],
      ['Poznávám obor', category || 'všechny obory'],
      ['Hledám v okolí', place],
    ];
    const list = $q('#think-steps');
    list.innerHTML = steps.map(([h, d]) => `<li class="ts"><span class="ts-ico">${CHECK}</span><span class="ts-txt"><b>${h}</b><small></small></span></li>`).join('');
    el.hidden = false;
    document.body.classList.add('is-thinking');
    thinkBlob(true);
    const items = $$q('.ts', list);
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    for (let i = 0; i < items.length; i++) {
      items[i].classList.add('on');
      await sleep(210);
      $q('small', items[i]).textContent = steps[i][1];
      items[i].classList.add('done');
      await sleep(270);
    }
    await sleep(80);
    go();
    setTimeout(closeThink, 2500);        // pojistka, kdyby se navigace nezdařila
  }

  /* ------------------------------------------------------------- start */
  function init() {
    initHero();
    initPointerFx();
    initReveal();
    initTyping();
    // zmenšení hlavičky při scrollu
    const hdr = $q('.site-header');
    const onScroll = () => hdr.classList.toggle('is-scrolled', window.scrollY > 8);
    window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
  }

  /** Odhalování při scrollu pro obsah, který se vykreslil až později (stránky řemeslníka). */
  function reveal(rootEl) {
    if (!revealIo) return;
    $$q('[data-reveal]:not(.in)', rootEl).forEach((el) => revealIo.observe(el));
  }

  /** Nastaví počítadlo řemeslníků podle skutečných dat. */
  function setCraftsmenCount(n) {
    const el = $q('#stat-craftsmen');
    if (!el) return;
    el.dataset.count = String(n);
    el.textContent = String(n);
  }

  return { init, viewTransition, think, closeThink, setCraftsmenCount, reveal, canVT, reduced };
})();

document.addEventListener('DOMContentLoaded', () => FX.init());
