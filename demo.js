/* ==========================================================================
   demo.js – automatická ukázka celého webu
   --------------------------------------------------------------------------
   Spouští se kliknutím na červenou pilulku DEMO v záhlaví. Virtuální kurzor
   sám vyplní formulář, projde výsledky, chat, recenzi, pohled řemeslníka i
   ceník. Dole je titulek s popisem kroku a tlačítka pauza / přeskočit / konec.
   Esc ukázku ukončí. Ukázka používá oddělená data (klíč „demo“), takže
   nezasahuje do účtu ani konverzací skutečného uživatele.
   ========================================================================== */
'use strict';

const DemoTour = (() => {
  const ABORT = { abort: true };
  const SKIP = { skip: true };

  const PROBLEM = 'nejde světlo a vyhodilo jistič';
  const PLACE = { lat: 50.10411, lng: 13.73105, label: 'Rakovník' };
  const RESULTS_HASH = `#/hledat?lat=${PLACE.lat}&lng=${PLACE.lng}&a=${encodeURIComponent(PLACE.label)}&q=${encodeURIComponent(PROBLEM)}`;

  let active = false;
  let paused = false;
  let stopFlag = false;
  let skipFlag = false;
  let savedRole = null;
  let bar = null;
  let cursor = null;
  let stepNo = 0;

  /* ---------- čas a čekání (respektují pauzu, přeskočení a konec) ---------- */
  const delay = (ms) => new Promise((r) => setTimeout(r, ms));

  async function sleep(ms) {
    let left = ms;
    for (;;) {
      if (stopFlag) throw ABORT;
      if (skipFlag) throw SKIP;
      if (left <= 0 && !paused) return;
      await delay(40);
      if (!paused) left -= 40;
    }
  }

  async function waitFor(cond, timeout = 8000) {
    let t = 0;
    while (t < timeout) {
      let ok = false;
      try { ok = !!cond(); } catch (e) { ok = false; }
      if (ok) return true;
      await sleep(80);
      t += 80;
    }
    return false;
  }

  /* ---------- kurzor ---------- */
  function placeCursor(x, y) { cursor.style.transform = `translate(${x}px, ${y}px)`; }

  async function pointAt(el, { ox = 0.5, oy = 0.5, dur = 900 } = {}) {
    if (!el) return false;
    let r = el.getBoundingClientRect();
    if (!el.closest('.modal') && (r.top < 90 || r.bottom > innerHeight - 170)) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      await sleep(800);
      r = el.getBoundingClientRect();
    }
    cursor.style.transitionDuration = dur + 'ms';
    placeCursor(r.left + r.width * ox, r.top + r.height * oy);
    await sleep(dur + 60);
    return true;
  }

  async function tap() {
    cursor.classList.remove('tap');
    void cursor.offsetWidth;
    cursor.classList.add('tap');
    await sleep(280);
  }

  /** Najede na prvek a klikne na něj. */
  async function press(el, opts) {
    if (!(await pointAt(el, opts))) return false;
    await tap();
    el.click();
    return true;
  }

  async function typeInto(el, text, speed = 55) {
    el.focus({ preventScroll: true });
    el.value = '';
    el.dispatchEvent(new Event('input', { bubbles: true }));
    for (const ch of text) {
      el.value += ch;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      await sleep(speed + Math.random() * 35);
    }
  }

  /* ---------- titulky ---------- */
  function say(text) {
    const cap = $('.db-cap', bar);
    cap.classList.remove('in');
    cap.textContent = text;
    void cap.offsetWidth;
    cap.classList.add('in');
  }

  function showStep(i, total, text) {
    stepNo = i;
    $('.db-step', bar).textContent = `${i}/${total}`;
    $('.db-progress', bar).style.transform = `scaleX(${i / total})`;
    say(text);
  }

  /* ---------- pomocné akce nad aplikací ---------- */
  const closeModals = () => $$('.modal:not([hidden])').forEach((m) => Modal.close(m));
  const firstCard = () => $('#cards .card');
  const scrollTop = () => window.scrollTo({ top: 0, behavior: 'smooth' });

  function clearDemoData() {
    try {
      (state.data?.craftsmen || []).forEach((c) => storage.remove(`chat:demo:${c.id}`));
    } catch (e) { /* nevadí */ }
    storage.remove('jobs:demo');
    storage.remove('leads:demo');
  }

  async function ensureHome() {
    closeModals();
    if (Roles.get() !== 'client') { Roles.set('client'); applyRole(); }
    if (location.hash !== '#/') location.hash = '#/'; else await route();
    await waitFor(() => !$('#view-home').hidden && $('#problem'));
    await sleep(300);
  }

  async function ensureResults() {
    closeModals();
    if (Roles.get() !== 'client') { Roles.set('client'); applyRole(); }
    if (!location.hash.startsWith('#/hledat')) navigate(RESULTS_HASH);
    await waitFor(() => !$('#view-results').hidden && firstCard(), 10000);
    await sleep(500);
  }

  async function ensurePro() {
    closeModals();
    if (Roles.get() !== 'craftsman') { Roles.set('craftsman'); applyRole(); }
    if (location.hash !== '#/') location.hash = '#/'; else await route();
    await waitFor(() => !$('#view-pro').hidden && $('.pro-hero'), 8000);
    await sleep(400);
  }

  async function goViaNav(hash, ready) {
    if (Roles.get() !== 'craftsman') { Roles.set('craftsman'); applyRole(); }
    const link = $(`#main-nav a[href="${hash}"]`);
    if (link && location.hash !== hash) await press(link);
    else if (location.hash !== hash) location.hash = hash;
    await waitFor(ready, 8000);
    await sleep(500);
  }

  async function closeChat() {
    if ($('#chat').hidden) return;
    await press($('#chat [data-close].icon-btn'));
    await sleep(700);
  }

  /** Zajistí, že řemeslník na první kartě už odpověděl (kdyby se krok s chatem přeskočil). */
  function ensureReplied(c) {
    if (contactUnlocked(c.id)) return;
    pushMessage(c.id, 'me', state.problem || PROBLEM);
    pushMessage(c.id, 'them', 'Dobrý den, děkuji za zprávu. Nejbližší termín vám rád potvrdím.', true);
    refreshCard(c.id);
  }

  /* ---------- scénář ---------- */
  const STEPS = [
    {
      cap: 'FixniTo: najděte řemeslníka podle problému, ne podle oboru.',
      async run() {
        await ensureHome();
        scrollTop();
        $('#problem').value = '';
        $('#problem').dispatchEvent(new Event('input', { bubbles: true }));
        $('#address').value = '';
        addressInput?.reset();
        await sleep(4200);
      },
    },
    {
      cap: 'Popíšete problém vlastními slovy. FixniTo sám pozná, jaký obor potřebujete.',
      async run() {
        await ensureHome();
        const p = $('#problem');
        await press(p);
        await typeInto(p, PROBLEM, 60);
        await sleep(2200);
      },
    },
    {
      cap: 'Zadáte obec a FixniTo hledá v okolí.',
      async run() {
        await ensureHome();
        const a = $('#address');
        await press(a);
        await typeInto(a, PLACE.label, 90);
        addressInput?.setPicked({ ...PLACE });
        await sleep(1200);
      },
    },
    {
      cap: 'Pro klienty zdarma, ověření řemeslníci a volné termíny na dosah.',
      async run() {
        await ensureHome();
        const b = $('.bento');
        if (b) { b.scrollIntoView({ behavior: 'smooth', block: 'center' }); await sleep(4200); }
      },
    },
    {
      cap: 'Jedno kliknutí. FixniTo pozná obor a během chvilky ukáže nejbližší řemeslníky.',
      async run() {
        await ensureHome();
        if (!$('#problem').value) { $('#problem').value = PROBLEM; $('#problem').dispatchEvent(new Event('input', { bubbles: true })); }
        if (!$('#address').value) { $('#address').value = PLACE.label; }
        addressInput?.setPicked({ ...PLACE });
        const list = $('#address-list'); if (list) list.hidden = true;
        const btn = $('#submit-btn');
        await pointAt(btn);
        await tap();
        $('#search-form').requestSubmit();
        await waitFor(() => location.hash.startsWith('#/hledat') && !$('#view-results').hidden && firstCard(), 12000);
        await sleep(1200);
      },
    },
    {
      cap: 'Nejbližší ověření řemeslníci na mapě i v seznamu, s hodnocením a nejbližším termínem.',
      async run() {
        await ensureResults();
        const cards = $$('#cards .card');
        await sleep(1800);
        if (cards[1]) { await press($('h3', cards[1])); await sleep(1800); }
        if (cards[0]) { await press($('h3', cards[0])); await sleep(1500); }
        const toggle = $('#map-style');
        if (toggle && toggle.offsetParent) {
          await press(toggle); await sleep(2200);
          await press(toggle); await sleep(1200);
        }
        const free = $('#filter-today');
        const freeLabel = free?.closest('label');
        if (freeLabel) { await press(freeLabel); await sleep(1800); await press(freeLabel); await sleep(1000); }
      },
    },
    {
      cap: 'Napíšete řemeslníkovi přímo přes portál. Telefony a e-maily se do jeho odpovědi skrývají.',
      async run() {
        await ensureResults();
        const c = firstCard();
        const btn = $('[data-act="chat"]', c);
        await press(btn);
        await waitFor(() => !$('#chat').hidden, 4000);
        await sleep(900);
        const input = $('#chat-input');
        await press(input);
        await typeInto(input, 'Dobrý den, zavolejte mi prosím na 603 123 456.', 50);
        await sleep(500);
        await pointAt($('#chat-form .btn'));
        await tap();
        $('#chat-form').requestSubmit();
        const id = c.dataset.id;
        await waitFor(() => contactUnlocked(id), 14000);
        say('Řemeslník odpověděl. Teprve teď se klientovi odemkne jeho kontakt.');
        await sleep(2800);
        await closeChat();
        await pointAt($('.contact', firstCard()));
        await sleep(2600);
      },
    },
    {
      cap: 'Recenzi jde napsat jen k zakázce vyřízené přes FixniTo. Na práci platí záruka.',
      async run() {
        await ensureResults();
        const c = firstCard();
        ensureReplied(state.results.find((r) => r.id === c.dataset.id));
        await sleep(300);
        await press($('[data-act="chat"]', firstCard()));
        await waitFor(() => !$('#chat').hidden && !$('#chat-actions').hidden, 5000);
        await sleep(1000);
        await press($('[data-chat-act="finish"]'));
        await sleep(700);
        await press($$('[data-star]')[4]);
        await sleep(500);
        const ta = $('#review-text');
        await press(ta);
        await typeInto(ta, 'Rychle a ochotně, doporučuji.', 50);
        await sleep(500);
        await pointAt($('#review-form .btn-primary'));
        await tap();
        $('#review-form').requestSubmit();
        await sleep(2400);
        await closeChat();
        const own = $('.review-own', firstCard());
        if (own) { await pointAt(own); await sleep(3000); }
      },
    },
    {
      cap: 'Takhle to vidí řemeslník: nové zakázky z jeho okolí.',
      async run() {
        await ensurePro();
        scrollTop();
        await sleep(3800);
        const steps = $('.pro-steps');
        if (steps) { steps.scrollIntoView({ behavior: 'smooth', block: 'center' }); await sleep(3200); }
        const price = $('.pro-price');
        if (price) { price.scrollIntoView({ behavior: 'smooth', block: 'center' }); await sleep(3000); }
      },
    },
    {
      cap: 'Kontakt klienta je skrytý. Řemeslník platí 100 Kč, až když si ho odemkne.',
      async run() {
        if (Roles.get() !== 'craftsman') await ensurePro();
        await goViaNav('#/poptavky', () => $('.lead-item'));
        scrollTop();
        await sleep(1800);
        const b2 = $('[data-lead="l2"]');
        if (b2) { await press(b2); await sleep(1800); }
        const b4 = $('[data-lead="l4"]');
        if (b4) { await press(b4); await sleep(2800); }
      },
    },
    {
      cap: 'Férový ceník: pro klienty zdarma, řemeslník platí jen za odemčený kontakt.',
      async run() {
        await goViaNav('#/poplatky', () => $('.fee-grid'));
        scrollTop();
        await sleep(3200);
        const plan = $('.plan');
        if (plan) { plan.scrollIntoView({ behavior: 'smooth', block: 'center' }); await sleep(3200); }
        const faq = $$('.faq summary').find((s) => /mimo portál/i.test(s.textContent));
        if (faq) {
          await press(faq);
          await sleep(5200);
        }
      },
    },
    {
      cap: 'To je FixniTo: řemeslník na dosah. Děkujeme za pozornost!',
      async run() {
        closeModals();
        Roles.set(savedRole || 'client'); applyRole();
        if (location.hash !== '#/') location.hash = '#/'; else await route();
        await sleep(600);
        scrollTop();
        await sleep(4200);
      },
    },
  ];

  /* ---------- ovládání ---------- */
  function buildUi() {
    bar = document.createElement('div');
    bar.id = 'demo-bar';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'Automatická ukázka');
    bar.innerHTML = `
      <span class="db-step">1/${STEPS.length}</span>
      <p class="db-cap" aria-live="polite"></p>
      <div class="db-btns">
        <button type="button" data-db="pause" aria-label="Pozastavit ukázku" title="Pozastavit">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M8 5v14M16 5v14" stroke="currentColor" stroke-width="3" stroke-linecap="round" fill="none"/></svg></button>
        <button type="button" data-db="skip" aria-label="Přeskočit krok" title="Přeskočit krok">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 5l8 7-8 7zM16 5v14" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" fill="currentColor"/></svg></button>
        <button type="button" data-db="stop" aria-label="Ukončit ukázku (Esc)" title="Ukončit (Esc)">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="3" stroke-linecap="round" fill="none"/></svg></button>
      </div>
      <i class="db-progress"></i>`;
    document.body.append(bar);

    cursor = document.createElement('div');
    cursor.id = 'demo-cursor';
    cursor.setAttribute('aria-hidden', 'true');
    cursor.innerHTML = '<span class="dc-ring"></span><svg viewBox="0 0 24 24" width="30" height="30"><path d="M5 3l14 8-6.2 1.6L9.5 19z" fill="#fff" stroke="#031927" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    document.body.append(cursor);
    cursor.style.transitionDuration = '0ms';
    placeCursor(innerWidth * 0.55, innerHeight * 0.65);

    bar.addEventListener('click', (e) => {
      const b = e.target.closest('[data-db]');
      if (!b) return;
      if (b.dataset.db === 'stop') stop();
      if (b.dataset.db === 'skip') skipFlag = true;
      if (b.dataset.db === 'pause') {
        paused = !paused;
        b.setAttribute('aria-label', paused ? 'Pokračovat v ukázce' : 'Pozastavit ukázku');
        b.title = paused ? 'Pokračovat' : 'Pozastavit';
        b.innerHTML = paused
          ? '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M7 4l13 8-13 8z" fill="currentColor"/></svg>'
          : '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M8 5v14M16 5v14" stroke="currentColor" stroke-width="3" stroke-linecap="round" fill="none"/></svg>';
        bar.classList.toggle('is-paused', paused);
      }
    });
  }

  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); stop(); }
    else if (e.key === ' ' && e.target === document.body) { e.preventDefault(); $('[data-db="pause"]', bar)?.click(); }
  }

  function teardown() {
    document.removeEventListener('keydown', onKey, true);
    active = false;
    document.body.classList.remove('demo-on');
    bar?.remove(); cursor?.remove();
    bar = cursor = null;
    closeModals();
    clearDemoData();
    Roles.set(savedRole || 'client');
    applyRole();
    if (location.hash !== '#/') location.hash = '#/'; else route();
    window.scrollTo(0, 0);
  }

  function stop() { stopFlag = true; }

  async function start() {
    if (active) return;
    if (!state.data) { toast('Data se ještě načítají, zkuste to za chvilku.', 'error'); return; }
    active = true; paused = false; stopFlag = false; skipFlag = false;
    savedRole = Roles.get();
    closeModals();
    clearDemoData();
    document.body.classList.add('demo-on');
    document.addEventListener('keydown', onKey, true);
    buildUi();
    try {
      for (let i = 0; i < STEPS.length; i++) {
        skipFlag = false;
        showStep(i + 1, STEPS.length, STEPS[i].cap);
        try {
          await STEPS[i].run();
        } catch (e) {
          if (e === SKIP) { skipFlag = false; await closeChat().catch(() => {}); continue; }
          throw e;
        }
      }
    } catch (e) {
      if (e !== ABORT) console.warn('Ukázka skončila chybou:', e);
    } finally {
      teardown();
    }
  }

  const pill = document.getElementById('demo-start');
  if (pill) pill.addEventListener('click', start);

  return { start, stop, get active() { return active; } };
})();
